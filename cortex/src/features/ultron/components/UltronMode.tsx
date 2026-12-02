import { useCallback, useEffect, useState } from "react";

import { CompareView } from "./CompareView";
import { ProfileDetail } from "./ProfileDetail";
import { ProfileForm } from "./ProfileForm";
import { ProfileLibrary } from "./ProfileLibrary";
import { ResearchProgress } from "./ResearchProgress";

import { useProfileLibrary } from "../hooks/useProfileLibrary";
import {
    deleteProfile,
    getProfile,
    refreshProfile,
    resumeProfile,
} from "../services/ultronApi";

import type { ProfileDetail as ProfileDetailType } from "../types/ultron";

import "../ultron.css";
import "../ultron-fx.css";
import "../ultron-features.css";


type UltronView =
    | { kind: "library" }
    | { kind: "form" }
    | { kind: "progress"; jobId: string; profileId: string }
    | { kind: "detail"; profileId: string }
    | { kind: "compare"; profileA: string; profileB: string };


// Reusable JARVIS deep-research interface layer — entry point mounted by
// Home.tsx, mirrors MapMode.tsx's role for the maps feature. `focus`
// (from the task tray) jumps straight to a profile: its live progress
// view if it's researching, its detail page otherwise.
export function UltronMode({
    focus = null,
}: {
    focus?: { profileId: string; nonce: number } | null;
}) {
    const [view, setView] = useState<UltronView>({ kind: "library" });
    const library = useProfileLibrary();

    useEffect(() => {
        if (!focus) {
            return;
        }

        const controller = new AbortController();

        getProfile(focus.profileId, controller.signal)
            .then((profile) => {
                if (controller.signal.aborted) {
                    return;
                }

                setView(
                    profile.status === "researching" && profile.jobId
                        ? { kind: "progress", jobId: profile.jobId, profileId: profile.id }
                        : { kind: "detail", profileId: profile.id },
                );
            })
            .catch(() => {
                // Profile gone or Core unreachable — stay where we are
            });

        return () => controller.abort();
    }, [focus]);

    const handleProfileCreated = useCallback(
        (profile: ProfileDetailType): void => {
            setView({
                kind: "progress",
                jobId: profile.jobId,
                profileId: profile.id,
            });
        },
        [],
    );

    const handleResearchComplete = useCallback(
        (profileId: string): void => {
            library.refresh();
            setView({ kind: "detail", profileId });
        },
        [library],
    );

    function handleSelectProfile(profileId: string): void {
        setView({ kind: "detail", profileId });
    }

    async function handleDeleteProfile(profileId: string): Promise<void> {
        await deleteProfile(profileId);
        library.refresh();
    }

    // Continue a stopped/partial profile — kicks off a new job and drops
    // back into the live progress view
    async function handleResumeProfile(profileId: string): Promise<void> {
        const profile = await resumeProfile(profileId);

        setView({
            kind: "progress",
            jobId: profile.jobId,
            profileId: profile.id,
        });
    }

    // Re-search a finished profile for new sources, watching it live
    async function handleRefreshProfile(profileId: string): Promise<void> {
        const profile = await refreshProfile(profileId);

        setView({
            kind: "progress",
            jobId: profile.jobId,
            profileId: profile.id,
        });
    }

    function handleBackToLibrary(): void {
        library.refresh();
        setView({ kind: "library" });
    }

    return (
        <div className="ultron-mode">
            {view.kind === "library" && (
                <ProfileLibrary
                    profiles={library.profiles}
                    isLoading={library.isLoading}
                    error={library.error}
                    onSelectProfile={handleSelectProfile}
                    onCompare={(profileA, profileB) =>
                        setView({ kind: "compare", profileA, profileB })
                    }
                    onNewProfile={() => setView({ kind: "form" })}
                    onDeleteProfile={handleDeleteProfile}
                    onResumeProfile={handleResumeProfile}
                />
            )}

            {view.kind === "form" && (
                <ProfileForm
                    onCreated={handleProfileCreated}
                    onCancel={handleBackToLibrary}
                />
            )}

            {view.kind === "progress" && (
                <ResearchProgress
                    jobId={view.jobId}
                    profileId={view.profileId}
                    onComplete={handleResearchComplete}
                    onBack={handleBackToLibrary}
                />
            )}

            {view.kind === "compare" && (
                <CompareView
                    profileA={view.profileA}
                    profileB={view.profileB}
                    onBack={handleBackToLibrary}
                />
            )}

            {view.kind === "detail" && (
                <ProfileDetail
                    profileId={view.profileId}
                    onBack={handleBackToLibrary}
                    onResume={handleResumeProfile}
                    onRefresh={handleRefreshProfile}
                />
            )}
        </div>
    );
}
