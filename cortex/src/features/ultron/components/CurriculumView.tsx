import { useState } from "react";

import { usePersistentState } from "../../../hooks/usePersistentState";
import type { CurriculumResponse, QuizItem, SourceMeta } from "../types/ultron";

import { indexSourcesByNumber } from "../utils/sourceIndex";
import { CitedText } from "./CitedText";


// Per-profile learning progress, remembered in this browser: finished
// modules, and how each quiz question went ("got" / "missed")
type LearningProgress = {
    done: number[];
    quiz: Record<string, "got" | "missed">;
};

const EMPTY_PROGRESS: LearningProgress = { done: [], quiz: {} };


// One module's check-your-understanding questions: reveal the answer,
// then mark whether you got it
function ModuleQuiz({
    moduleIndex,
    quiz,
    progress,
    onGrade,
    sourcesByNumber,
}: {
    moduleIndex: number;
    quiz: QuizItem[];
    progress: LearningProgress;
    onGrade: (key: string, grade: "got" | "missed") => void;
    sourcesByNumber: Map<number, SourceMeta>;
}) {
    const [revealed, setRevealed] = useState<Record<number, boolean>>({});

    return (
        <div className="ultron-quiz">
            <span className="ultron-quiz__heading">Check your understanding</span>

            {quiz.map((item, index) => {
                const key = `${moduleIndex}.${index}`;
                const grade = progress.quiz[key];

                return (
                    <div key={key} className="ultron-quiz__item">
                        <p className="ultron-quiz__question">
                            {index + 1}. {item.question}
                        </p>

                        {revealed[index] || grade ? (
                            <>
                                <p className="ultron-quiz__answer">
                                    <CitedText text={item.answer} sourcesByNumber={sourcesByNumber} />
                                </p>

                                <div className="ultron-quiz__grade">
                                    <button
                                        type="button"
                                        className={grade === "got" ? "is-active" : ""}
                                        onClick={() => onGrade(key, "got")}
                                    >
                                        Got it
                                    </button>
                                    <button
                                        type="button"
                                        className={grade === "missed" ? "is-active is-missed" : ""}
                                        onClick={() => onGrade(key, "missed")}
                                    >
                                        Missed it
                                    </button>
                                </div>
                            </>
                        ) : (
                            <button
                                type="button"
                                className="ultron-quiz__reveal"
                                onClick={() =>
                                    setRevealed((current) => ({ ...current, [index]: true }))
                                }
                            >
                                Show answer
                            </button>
                        )}
                    </div>
                );
            })}
        </div>
    );
}


interface CurriculumViewProps {
    // Learning progress is remembered per profile
    profileId: string;
    curriculum: CurriculumResponse | null;
    sources: SourceMeta[];
}


// The generated curriculum as a connected sequence of module cards —
// each a numbered node on a learning-path rail, expandable to its
// objective, summary, key points and backing sources.
export function CurriculumView({ profileId, curriculum, sources }: CurriculumViewProps) {
    const [expandedIndex, setExpandedIndex] = useState<number | null>(0);
    const [progress, setProgress] = usePersistentState<LearningProgress>(
        `ultron.progress.${profileId}`,
        EMPTY_PROGRESS,
    );

    function toggleDone(index: number): void {
        setProgress((current) => ({
            ...current,
            done: current.done.includes(index)
                ? current.done.filter((item) => item !== index)
                : [...current.done, index],
        }));
    }

    function grade(key: string, value: "got" | "missed"): void {
        setProgress((current) => ({
            ...current,
            quiz: { ...current.quiz, [key]: value },
        }));
    }

    if (!curriculum || curriculum.modules.length === 0) {
        return (
            <p className="ultron-curriculum__empty">
                No curriculum available yet.
            </p>
        );
    }

    const sourcesById = new Map(sources.map((source) => [source.id, source]));
    const sourcesByNumber = indexSourcesByNumber(sources);
    const moduleCount = curriculum.modules.length;
    const doneCount = progress.done.filter((index) => index < moduleCount).length;
    const grades = Object.values(progress.quiz);
    const gotCount = grades.filter((value) => value === "got").length;
    const nextIndex = curriculum.modules.findIndex(
        (_module, index) => !progress.done.includes(index),
    );

    return (
        <div className="ultron-curriculum">
            <div className="ultron-curriculum__progress">
                <span>
                    {doneCount} of {moduleCount} module{moduleCount === 1 ? "" : "s"} complete
                    {grades.length > 0 && ` · quiz ${gotCount}/${grades.length}`}
                </span>

                <span className="ultron-curriculum__progress-bar" aria-hidden="true">
                    <span style={{ width: `${(doneCount / Math.max(1, moduleCount)) * 100}%` }} />
                </span>
            </div>

            <ol className="ultron-curriculum__list">
                {curriculum.modules.map((module, index) => {
                    const isExpanded = expandedIndex === index;
                    const isLast = index === moduleCount - 1;

                    const moduleSources = module.sourceIds
                        .map((id) => sourcesById.get(id))
                        .filter(
                            (source): source is SourceMeta => Boolean(source),
                        );

                    return (
                        <li
                            key={index}
                            className={[
                                "ultron-curriculum__module",
                                isExpanded
                                    ? "ultron-curriculum__module--expanded"
                                    : "",
                                isLast
                                    ? "ultron-curriculum__module--last"
                                    : "",
                            ]
                                .filter(Boolean)
                                .join(" ")}
                        >
                            <div
                                className="ultron-curriculum__rail"
                                aria-hidden="true"
                            >
                                <span
                                    className={[
                                        "ultron-curriculum__node",
                                        progress.done.includes(index)
                                            ? "ultron-curriculum__node--done"
                                            : "",
                                    ].join(" ")}
                                >
                                    {progress.done.includes(index) ? "✓" : index + 1}
                                </span>
                            </div>

                            <div className="ultron-curriculum__card">
                                <button
                                    type="button"
                                    className="ultron-curriculum__toggle"
                                    onClick={() =>
                                        setExpandedIndex(
                                            isExpanded ? null : index,
                                        )
                                    }
                                    aria-expanded={isExpanded}
                                >
                                    <span className="ultron-curriculum__eyebrow">
                                        Module{" "}
                                        {String(index + 1).padStart(2, "0")}
                                    </span>

                                    <span className="ultron-curriculum__title">
                                        {module.title}
                                    </span>

                                    {!isExpanded && module.objective && (
                                        <span className="ultron-curriculum__preview">
                                            {module.objective}
                                        </span>
                                    )}

                                    <span className="ultron-curriculum__meta">
                                        {module.keyPoints.length > 0 && (
                                            <span>
                                                {module.keyPoints.length} key
                                                point
                                                {module.keyPoints.length === 1
                                                    ? ""
                                                    : "s"}
                                            </span>
                                        )}

                                        {moduleSources.length > 0 && (
                                            <span>
                                                {moduleSources.length} source
                                                {moduleSources.length === 1
                                                    ? ""
                                                    : "s"}
                                            </span>
                                        )}

                                        <span
                                            className="ultron-curriculum__chevron"
                                            data-open={isExpanded}
                                            aria-hidden="true"
                                        >
                                            ▾
                                        </span>
                                    </span>
                                </button>

                                {index === nextIndex && !isExpanded && (
                                    <span className="ultron-curriculum__next">Up next</span>
                                )}

                                {isExpanded && (
                                    <div className="ultron-curriculum__body">
                                        {module.objective && (
                                            <p className="ultron-curriculum__objective">
                                                <span>Objective</span>
                                                {module.objective}
                                            </p>
                                        )}

                                        <p className="ultron-curriculum__summary">
                                            <CitedText
                                                text={module.summary}
                                                sourcesByNumber={sourcesByNumber}
                                            />
                                        </p>

                                        {module.keyPoints.length > 0 && (
                                            <ul className="ultron-curriculum__key-points">
                                                {module.keyPoints.map(
                                                    (point, pointIndex) => (
                                                        <li key={pointIndex}>
                                                            <CitedText
                                                                text={point}
                                                                sourcesByNumber={sourcesByNumber}
                                                            />
                                                        </li>
                                                    ),
                                                )}
                                            </ul>
                                        )}

                                        {moduleSources.length > 0 && (
                                            <div className="ultron-curriculum__sources">
                                                {moduleSources.map((source) => (
                                                    <a
                                                        key={source.id}
                                                        className="ultron-curriculum__source"
                                                        href={source.url}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                    >
                                                        <span
                                                            className="ultron-curriculum__source-dot"
                                                            aria-hidden="true"
                                                        />
                                                        {source.number !== null && (
                                                            <span className="ultron-curriculum__source-number">
                                                                {source.number}
                                                            </span>
                                                        )}
                                                        {source.domain}
                                                    </a>
                                                ))}
                                            </div>
                                        )}

                                        {module.quiz.length > 0 && (
                                            <ModuleQuiz
                                                moduleIndex={index}
                                                quiz={module.quiz}
                                                progress={progress}
                                                onGrade={grade}
                                                sourcesByNumber={sourcesByNumber}
                                            />
                                        )}

                                        <button
                                            type="button"
                                            className={[
                                                "ultron-curriculum__done",
                                                progress.done.includes(index) ? "is-done" : "",
                                            ].join(" ")}
                                            onClick={() => toggleDone(index)}
                                        >
                                            {progress.done.includes(index)
                                                ? "✓ Completed"
                                                : "Mark module complete"}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ol>

            {curriculum.glossary.length > 0 && (
                <section className="ultron-glossary" aria-label="Glossary">
                    <h3>Glossary</h3>

                    <dl>
                        {curriculum.glossary.map((entry) => (
                            <div key={entry.term} className="ultron-glossary__entry">
                                <dt>{entry.term}</dt>
                                <dd>{entry.definition}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
            )}
        </div>
    );
}
