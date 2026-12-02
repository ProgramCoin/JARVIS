import { DecodeText } from "../../../components/Fx/DecodeText";

import { useState } from "react";

import { AskAllPanel } from "./AskAllPanel";
import { ProfileCard } from "./ProfileCard";
import { UltronEmblem } from "./UltronEmblem";

import type { ProfileSummary } from "../types/ultron";


interface ProfileLibraryProps {
    profiles: ProfileSummary[];
    isLoading: boolean;
    error: string | null;
    onSelectProfile: (profileId: string) => void;
    onNewProfile: () => void;
    // Open a side-by-side comparison of two profiles
    onCompare: (profileA: string, profileB: string) => void;
    onDeleteProfile: (profileId: string) => Promise<void>;
    onResumeProfile: (profileId: string) => Promise<void>;
}


// Grid of completed (and in-progress) expertise profiles
export function ProfileLibrary({
    profiles,
    isLoading,
    error,
    onSelectProfile,
    onCompare,
    onNewProfile,
    onDeleteProfile,
    onResumeProfile,
}: ProfileLibraryProps) {
    const [isComparing, setIsComparing] = useState(false);
    const [compareIds, setCompareIds] = useState<string[]>([]);

    return (
        <div className="ultron-library">
            <div className="ultron-library__header">
                <div className="ultron-library__identity">
                    <UltronEmblem
                        active={profiles.some(
                            (profile) => profile.status === "researching",
                        )}
                    />

                    <div>
                        <h2>
                            <DecodeText text="Ultron" />
                        </h2>
                        <p>
                            <DecodeText
                                text="// Deep research · expertise profiles"
                                delayMs={250}
                            />
                        </p>
                    </div>
                </div>

                <div className="ultron-library__actions">
                    {profiles.filter((profile) => profile.status === "ready").length >= 2 && (
                        <button
                            type="button"
                            className="ultron-library__new"
                            onClick={() => {
                                setIsComparing((current) => !current);
                                setCompareIds([]);
                            }}
                            aria-pressed={isComparing}
                        >
                            {isComparing ? "Cancel compare" : "Compare"}
                        </button>
                    )}

                    <button
                        type="button"
                        className="ultron-library__new"
                        onClick={onNewProfile}
                    >
                        New research
                    </button>
                </div>
            </div>

            {isComparing ? (
                <p className="ultron-library__compare-hint">
                    Pick two finished profiles to compare ({compareIds.length}/2)
                </p>
            ) : (
                profiles.some((profile) => profile.status === "ready") && <AskAllPanel />
            )}

            {isLoading && (
                <p className="ultron-library__message">
                    Loading profiles...
                </p>
            )}

            {error && (
                <p className="ultron-library__message ultron-library__message--error">
                    {error}
                </p>
            )}

            {!isLoading && !error && profiles.length === 0 && (
                <div className="ultron-library__empty">
                    <p>No expertise profiles yet.</p>
                    <p>Start a research job on any subject to build one.</p>
                </div>
            )}

            {!isLoading && profiles.length > 0 && (
                <div className="ultron-library__grid">
                    {profiles.map((profile) => (
                        <ProfileCard
                            key={profile.id}
                            profile={profile}
                            isSelected={compareIds.includes(profile.id)}
                            onSelect={() => {
                                if (!isComparing) {
                                    onSelectProfile(profile.id);
                                    return;
                                }

                                const next = compareIds.includes(profile.id)
                                    ? compareIds.filter((id) => id !== profile.id)
                                    : [...compareIds, profile.id];

                                if (next.length === 2) {
                                    setIsComparing(false);
                                    setCompareIds([]);
                                    onCompare(next[0], next[1]);
                                } else {
                                    setCompareIds(next);
                                }
                            }}
                            onDelete={() => onDeleteProfile(profile.id)}
                            onResume={() => onResumeProfile(profile.id)}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
