import { useEffect, useState } from "react";

import {
    getCurriculum,
    getProfile,
    listSources,
    listSubtopics,
} from "../services/ultronApi";
import type {
    CurriculumResponse,
    ProfileDetail,
    SourceMeta,
    SubtopicResult,
} from "../types/ultron";


interface ProfileDetailState {
    profile: ProfileDetail | null;
    sources: SourceMeta[];
    subtopics: SubtopicResult[];
    curriculum: CurriculumResponse | null;
    isLoading: boolean;
    error: string | null;
}

const INITIAL_STATE: ProfileDetailState = {
    profile: null,
    sources: [],
    subtopics: [],
    curriculum: null,
    isLoading: false,
    error: null,
};


// Load a profile's detail (profile + subtopics + sources + curriculum,
// if any) and
// refetch whenever the selected profile changes
// `version` reloads the same profile when bumped (e.g. after adding a
// document)
export function useProfileDetail(profileId: string | null, version = 0) {
    const [state, setState] = useState<ProfileDetailState>(INITIAL_STATE);

    // Reset when the target profile changes — adjusted during render
    // rather than in an effect, mirroring useResearchJob's pattern
    const [trackedProfileId, setTrackedProfileId] = useState(profileId);

    if (profileId !== trackedProfileId) {
        setTrackedProfileId(profileId);

        setState(
            profileId
                ? { ...INITIAL_STATE, isLoading: true }
                : INITIAL_STATE,
        );
    }

    useEffect(() => {
        if (!profileId) {
            return;
        }

        const activeProfileId = profileId;
        const controller = new AbortController();

        async function load(): Promise<void> {
            try {
                const profile = await getProfile(
                    activeProfileId,
                    controller.signal,
                );

                const [sources, subtopics, curriculum] = await Promise.all([
                    listSources(activeProfileId, controller.signal),
                    listSubtopics(activeProfileId, controller.signal),
                    profile.hasCurriculum
                        ? getCurriculum(activeProfileId, controller.signal).catch(
                            () => null,
                        )
                        : Promise.resolve(null),
                ]);

                if (controller.signal.aborted) {
                    return;
                }

                setState({
                    profile,
                    sources,
                    subtopics,
                    curriculum,
                    isLoading: false,
                    error: null,
                });
            } catch (err) {
                if (controller.signal.aborted) {
                    return;
                }

                console.error("Unable to load expertise profile detail:", err);

                setState({
                    profile: null,
                    sources: [],
                    subtopics: [],
                    curriculum: null,
                    isLoading: false,
                    error: "Unable to load this profile.",
                });
            }
        }

        void load();

        return () => {
            controller.abort();
        };
    }, [profileId, version]);

    return state;
}
