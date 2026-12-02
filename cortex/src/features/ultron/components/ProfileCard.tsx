import { useState } from "react";
import type { MouseEvent } from "react";

import type { ProfileSummary } from "../types/ultron";


interface ProfileCardProps {
    profile: ProfileSummary;
    onSelect: () => void;
    onDelete: () => Promise<void>;
    onResume: () => Promise<void>;
    // Picked for a comparison
    isSelected?: boolean;
}


function formatDate(iso: string): string {
    const date = new Date(iso);

    if (Number.isNaN(date.getTime())) {
        return "Unknown";
    }

    return date.toLocaleDateString([], {
        month: "short",
        day: "numeric",
    });
}


// One expertise profile card in the library grid. A plain div (not a
// button) since it hosts its own nested delete button — a <button>
// cannot contain interactive content — with role/tabIndex/onKeyDown
// reproducing native button semantics for the card's own click target.
export function ProfileCard({
    profile,
    onSelect,
    onDelete,
    onResume,
    isSelected = false,
}: ProfileCardProps) {
    const [isDeleting, setIsDeleting] = useState(false);
    const [isResuming, setIsResuming] = useState(false);

    const isReady = profile.status === "ready";
    const canResume =
        (profile.status === "ready" || profile.status === "failed") &&
        profile.pendingSubtopicCount > 0;

    async function handleResumeClick(
        event: MouseEvent<HTMLButtonElement>,
    ): Promise<void> {
        event.stopPropagation();

        if (isResuming) {
            return;
        }

        setIsResuming(true);

        try {
            await onResume();
        } catch (error) {
            console.error("Unable to resume research:", error);
            window.alert("Unable to resume this profile. Please try again.");
            setIsResuming(false);
        }
    }

    function handleSelect(): void {
        if (isReady && !isDeleting) {
            onSelect();
        }
    }

    async function handleDeleteClick(
        event: MouseEvent<HTMLButtonElement>,
    ): Promise<void> {
        event.stopPropagation();

        if (isDeleting) {
            return;
        }

        const confirmed = window.confirm(
            `Delete "${profile.subject}"? This removes its research, sources, and curriculum permanently.`,
        );

        if (!confirmed) {
            return;
        }

        setIsDeleting(true);

        try {
            await onDelete();
        } catch (error) {
            console.error("Unable to delete expertise profile:", error);
            window.alert("Unable to delete this profile. Please try again.");
            setIsDeleting(false);
        }
    }

    return (
        <div
            className={[
                "ultron-card",
                `ultron-card--${profile.status}`,
                isDeleting ? "ultron-card--deleting" : "",
                isSelected ? "ultron-card--selected" : "",
            ].join(" ")}
            role="button"
            tabIndex={isReady ? 0 : -1}
            aria-disabled={!isReady}
            onClick={handleSelect}
            onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    handleSelect();
                }
            }}
        >
            <button
                type="button"
                className="ultron-card__delete"
                onClick={handleDeleteClick}
                disabled={isDeleting}
                aria-label={`Delete ${profile.subject}`}
                title="Delete this profile"
            >
                {isDeleting ? "…" : "×"}
            </button>

            <div className="ultron-card__header">
                <span
                    className={`ultron-card__status ultron-card__status--${profile.status} ultron-indicator ultron-indicator--${profile.status}`}
                >
                    {profile.status}
                </span>

                <span className="ultron-card__depth">{profile.depth}</span>
            </div>

            <h3 className="ultron-card__subject">{profile.subject}</h3>
            <p className="ultron-card__goal">{profile.goal}</p>

            {canResume && (
                <button
                    type="button"
                    className="ultron-card__resume"
                    onClick={handleResumeClick}
                    disabled={isResuming}
                >
                    {isResuming
                        ? "Resuming…"
                        : `Resume — ${profile.pendingSubtopicCount} subtopic${
                              profile.pendingSubtopicCount === 1 ? "" : "s"
                          } left`}
                </button>
            )}

            <div className="ultron-card__footer">
                <span>{profile.sourceCount} sources</span>
                <span>{formatDate(profile.createdAt)}</span>
            </div>
        </div>
    );
}
