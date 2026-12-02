import { useState } from "react";
import type { FormEvent } from "react";

import { usePersistentState } from "../../../hooks/usePersistentState";
import { clarifyResearch, createProfile } from "../services/ultronApi";
import type { ClarifyQuestion, Depth, ProfileDetail } from "../types/ultron";


interface ProfileFormProps {
    onCreated: (profile: ProfileDetail) => void;
    onCancel: () => void;
}


const DEPTH_OPTIONS: { value: Depth; label: string; description: string }[] = [
    { value: "overview", label: "Overview", description: "3 subtopics — a quick grounding" },
    { value: "standard", label: "Standard", description: "6 subtopics, 2 searches each, plus a gap-filling pass — solid working knowledge" },
    { value: "deep", label: "Deep", description: "10 subtopics, 2 searches each, two gap-filling searches and a fact-check — thorough expertise (slow)" },
];


// Form to start a new expertise profile: subject, goal, depth. Optionally
// asks 2-3 clarifying questions first (level, purpose, focus), whose
// answers steer the research, and can pause after planning so the plan
// can be reviewed. Research runs until it finishes or you stop it.
export function ProfileForm({ onCreated, onCancel }: ProfileFormProps) {
    const [subject, setSubject] = useState("");
    const [goal, setGoal] = useState("");
    const [depth, setDepth] = useState<Depth>("standard");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [askFirst, setAskFirst] = usePersistentState("ultron.askFirst", true);
    const [reviewPlan, setReviewPlan] = usePersistentState("ultron.reviewPlan", true);

    // The clarifying step: null until fetched
    const [questions, setQuestions] = useState<ClarifyQuestion[] | null>(null);
    const [answers, setAnswers] = useState<Record<number, string>>({});

    async function handleSubmit(
        event: FormEvent<HTMLFormElement>,
    ): Promise<void> {
        event.preventDefault();

        const trimmedSubject = subject.trim();
        const trimmedGoal = goal.trim();

        if (!trimmedSubject || !trimmedGoal || isSubmitting) {
            return;
        }

        setIsSubmitting(true);
        setError(null);

        // First press with "ask me first" on: fetch the questions and
        // show them; the next press starts the research
        if (askFirst && questions === null) {
            try {
                const asked = await clarifyResearch(trimmedSubject, trimmedGoal);
                setQuestions(asked);
                setIsSubmitting(false);

                if (asked.length > 0) {
                    return;
                }
            } catch (clarifyError) {
                // Not essential — carry on without the questions
                console.error("Unable to prepare clarifying questions:", clarifyError);
                setQuestions([]);
            }
        }

        const context = (questions ?? [])
            .map((item, index) =>
                answers[index]?.trim()
                    ? `${item.question} ${answers[index].trim()}`
                    : "",
            )
            .filter(Boolean)
            .join("; ");

        try {
            const profile = await createProfile({
                subject: trimmedSubject,
                goal: trimmedGoal,
                depth,
                context: context || undefined,
                reviewPlan,
            });

            onCreated(profile);
        } catch (err) {
            console.error("Unable to create expertise profile:", err);

            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to start research.",
            );

            setIsSubmitting(false);
        }
    }

    return (
        <div className="ultron-form">
            <div className="ultron-form__header">
                <h2>New expertise profile</h2>

                <button
                    type="button"
                    className="ultron-form__cancel"
                    onClick={onCancel}
                >
                    Cancel
                </button>
            </div>

            <form className="ultron-form__body" onSubmit={handleSubmit}>
                <label className="ultron-form__field">
                    <span>Subject</span>
                    <input
                        type="text"
                        value={subject}
                        onChange={(event) => setSubject(event.target.value)}
                        placeholder="e.g. Nuclear physics"
                        maxLength={200}
                        disabled={isSubmitting}
                        autoFocus
                    />
                </label>

                <label className="ultron-form__field">
                    <span>Goal</span>
                    <input
                        type="text"
                        value={goal}
                        onChange={(event) => setGoal(event.target.value)}
                        placeholder="e.g. Build a working understanding for casual conversation"
                        maxLength={500}
                        disabled={isSubmitting}
                    />
                </label>

                <div className="ultron-form__field">
                    <span>Depth</span>

                    <div className="ultron-form__options">
                        {DEPTH_OPTIONS.map((option) => (
                            <button
                                type="button"
                                key={option.value}
                                className={[
                                    "ultron-form__option",
                                    depth === option.value
                                        ? "ultron-form__option--active"
                                        : "",
                                ].join(" ")}
                                onClick={() => setDepth(option.value)}
                                disabled={isSubmitting}
                            >
                                <strong>{option.label}</strong>
                                <span>{option.description}</span>
                            </button>
                        ))}
                    </div>

                    <p className="ultron-form__hint">
                        Research runs until it finishes — you can stop it any
                        time and resume later.
                    </p>
                </div>

                <div className="ultron-form__toggles">
                    <label className="ultron-form__toggle">
                        <input
                            type="checkbox"
                            checked={askFirst}
                            onChange={(event) => {
                                setAskFirst(event.target.checked);
                                setQuestions(null);
                            }}
                            disabled={isSubmitting}
                        />
                        Ask me a few questions first
                    </label>

                    <label className="ultron-form__toggle">
                        <input
                            type="checkbox"
                            checked={reviewPlan}
                            onChange={(event) => setReviewPlan(event.target.checked)}
                            disabled={isSubmitting}
                        />
                        Let me review the plan before researching
                    </label>
                </div>

                {questions && questions.length > 0 && (
                    <div className="ultron-clarify">
                        <p className="ultron-clarify__intro">
                            A few quick questions to focus the research — skip any you like.
                        </p>

                        {questions.map((item, index) => (
                            <div key={index} className="ultron-clarify__question">
                                <span>{item.question}</span>

                                <div className="ultron-clarify__options">
                                    {item.options.map((option) => (
                                        <button
                                            key={option}
                                            type="button"
                                            className={[
                                                "ultron-clarify__option",
                                                answers[index] === option
                                                    ? "ultron-clarify__option--active"
                                                    : "",
                                            ].join(" ")}
                                            onClick={() =>
                                                setAnswers((current) => ({
                                                    ...current,
                                                    [index]:
                                                        current[index] === option ? "" : option,
                                                }))
                                            }
                                        >
                                            {option}
                                        </button>
                                    ))}
                                </div>

                                <input
                                    type="text"
                                    className="ultron-clarify__other"
                                    placeholder="Or type your own answer"
                                    value={
                                        item.options.includes(answers[index] ?? "")
                                            ? ""
                                            : answers[index] ?? ""
                                    }
                                    onChange={(event) =>
                                        setAnswers((current) => ({
                                            ...current,
                                            [index]: event.target.value,
                                        }))
                                    }
                                    maxLength={200}
                                />
                            </div>
                        ))}
                    </div>
                )}

                {error && <p className="ultron-form__error">{error}</p>}

                <button
                    type="submit"
                    className="ultron-form__submit"
                    disabled={
                        isSubmitting || !subject.trim() || !goal.trim()
                    }
                >
                    {isSubmitting
                        ? askFirst && questions === null
                            ? "Preparing questions…"
                            : "Starting research…"
                        : askFirst && questions === null
                            ? "Continue"
                            : "Begin research"}
                </button>
            </form>
        </div>
    );
}
