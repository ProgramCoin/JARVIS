import { useState } from "react";

import { approvePlan, stopJob } from "../services/ultronApi";
import type { PlanSubtopic, SubtopicResult } from "../types/ultron";


interface PlanReviewProps {
    profileId: string;
    jobId: string;
    subtopics: SubtopicResult[];
}


type Draft = PlanSubtopic & { key: string };


let draftCounter = 0;

function newKey(): string {
    draftCounter += 1;
    return `new-${draftCounter}`;
}


// Shown when research pauses after planning: every planned subtopic is
// editable (title and search queries, one per line), can be reordered or
// removed, and new ones can be added. Approving continues the research
// with exactly this plan; discarding cancels it.
export function PlanReview({ profileId, jobId, subtopics }: PlanReviewProps) {
    const [drafts, setDrafts] = useState<Draft[]>(() =>
        subtopics.map((subtopic) => ({
            key: subtopic.id,
            id: subtopic.id,
            title: subtopic.title,
            searchQueries: subtopic.searchQueries,
        })),
    );
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function update(key: string, patch: Partial<Draft>): void {
        setDrafts((current) =>
            current.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)),
        );
    }

    function move(index: number, offset: number): void {
        setDrafts((current) => {
            const target = index + offset;

            if (target < 0 || target >= current.length) {
                return current;
            }

            const next = [...current];
            [next[index], next[target]] = [next[target], next[index]];
            return next;
        });
    }

    async function handleApprove(): Promise<void> {
        const plan = drafts
            .map((draft) => ({
                id: draft.id,
                title: draft.title.trim(),
                searchQueries: draft.searchQueries
                    .map((query) => query.trim())
                    .filter(Boolean)
                    .slice(0, 3),
            }))
            .filter((draft) => draft.title);

        if (plan.length === 0) {
            setError("Keep at least one subtopic.");
            return;
        }

        setIsSubmitting(true);
        setError(null);

        try {
            await approvePlan(
                profileId,
                plan.map((draft) => ({
                    ...draft,
                    searchQueries:
                        draft.searchQueries.length > 0 ? draft.searchQueries : [draft.title],
                })),
            );
        } catch (approveError) {
            setError(
                approveError instanceof Error
                    ? approveError.message
                    : "Unable to approve the plan.",
            );
            setIsSubmitting(false);
        }
    }

    async function handleDiscard(): Promise<void> {
        if (!window.confirm("Discard this plan? Nothing will be researched.")) {
            return;
        }

        setIsSubmitting(true);

        try {
            await stopJob(jobId);
        } catch (discardError) {
            console.error("Unable to discard plan:", discardError);
            setIsSubmitting(false);
        }
    }

    return (
        <section className="ultron-plan" aria-label="Review the research plan">
            <div className="ultron-progress__panel-heading">
                Review the plan — edit, reorder, remove or add subtopics
            </div>

            <ol className="ultron-plan__list">
                {drafts.map((draft, index) => (
                    <li key={draft.key} className="ultron-plan__item">
                        <span className="ultron-plan__number">
                            {(index + 1).toString().padStart(2, "0")}
                        </span>

                        <div className="ultron-plan__fields">
                            <input
                                type="text"
                                className="ultron-plan__title"
                                value={draft.title}
                                onChange={(event) =>
                                    update(draft.key, { title: event.target.value })
                                }
                                aria-label={`Subtopic ${index + 1} title`}
                                maxLength={200}
                                disabled={isSubmitting}
                            />

                            <textarea
                                className="ultron-plan__queries"
                                value={draft.searchQueries.join("\n")}
                                onChange={(event) =>
                                    update(draft.key, {
                                        searchQueries: event.target.value.split("\n"),
                                    })
                                }
                                aria-label={`Subtopic ${index + 1} search queries, one per line`}
                                placeholder="Search queries, one per line"
                                rows={2}
                                disabled={isSubmitting}
                            />
                        </div>

                        <div className="ultron-plan__actions">
                            <button
                                type="button"
                                onClick={() => move(index, -1)}
                                disabled={isSubmitting || index === 0}
                                aria-label="Move up"
                                title="Move up"
                            >
                                ↑
                            </button>
                            <button
                                type="button"
                                onClick={() => move(index, 1)}
                                disabled={isSubmitting || index === drafts.length - 1}
                                aria-label="Move down"
                                title="Move down"
                            >
                                ↓
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    setDrafts((current) =>
                                        current.filter((item) => item.key !== draft.key),
                                    )
                                }
                                disabled={isSubmitting}
                                aria-label="Remove"
                                title="Remove"
                            >
                                ×
                            </button>
                        </div>
                    </li>
                ))}
            </ol>

            <div className="ultron-plan__footer">
                <button
                    type="button"
                    className="ultron-plan__add"
                    onClick={() =>
                        setDrafts((current) => [
                            ...current,
                            { key: newKey(), title: "", searchQueries: [] },
                        ])
                    }
                    disabled={isSubmitting || drafts.length >= 15}
                >
                    + Add subtopic
                </button>

                {error && <span className="ultron-plan__error">{error}</span>}

                <button
                    type="button"
                    className="ultron-progress__back"
                    onClick={handleDiscard}
                    disabled={isSubmitting}
                >
                    Discard
                </button>

                <button
                    type="button"
                    className="ultron-plan__approve"
                    onClick={handleApprove}
                    disabled={isSubmitting}
                >
                    {isSubmitting ? "Starting…" : `Approve & research ${drafts.length}`}
                </button>
            </div>
        </section>
    );
}
