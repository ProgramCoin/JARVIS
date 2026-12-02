import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";

import { prefersReducedMotion } from "../../../components/Fx/motion";
import { askQuestion } from "../services/ultronApi";
import type { AnswerResponse, Citation } from "../types/ultron";

import { UltronEmblem } from "./UltronEmblem";


interface QuestionAnswerProps {
    profileId: string;

    // How many sources the profile holds — shown while a question is
    // being answered
    sourceCount: number;

    onCitationClick: (sourceId: string) => void;

    // Reports when a question is in flight, so the page's emblem can
    // spin up while Ultron works on it
    onBusyChange?: (busy: boolean) => void;
}


// Typing speed for the answer reveal: fast enough that a long answer
// still finishes within a couple of seconds
const TYPE_FRAME_MS = 16;
const MAX_TYPE_DURATION_MS = 2200;


// Split answer text on [n] citation markers, rendering each as a
// clickable badge that indexes into the citations array positionally.
// A marker still being typed ("[1") stays plain text until complete.
function renderAnswer(
    answer: string,
    citations: Citation[],
    onCitationClick: (sourceId: string) => void,
): ReactNode[] {
    const parts: ReactNode[] = [];
    const pattern = /\[(\d+)\]/g;

    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let key = 0;

    while ((match = pattern.exec(answer)) !== null) {
        if (match.index > lastIndex) {
            parts.push(answer.slice(lastIndex, match.index));
        }

        const citation = citations[Number(match[1]) - 1];

        if (citation) {
            parts.push(
                <button
                    key={`citation-${key++}`}
                    type="button"
                    className="ultron-qa__citation-badge"
                    onClick={() => onCitationClick(citation.sourceId)}
                    title={citation.title}
                >
                    {match[1]}
                </button>,
            );
        } else {
            parts.push(match[0]);
        }

        lastIndex = pattern.lastIndex;
    }

    if (lastIndex < answer.length) {
        parts.push(answer.slice(lastIndex));
    }

    return parts;
}


// Question input + grounded answer with inline [n] citation badges. The
// answer types itself out and each citation badge glows in as it lands;
// while waiting, a readout shows Ultron querying the profile's sources.
export function QuestionAnswer({
    profileId,
    sourceCount,
    onCitationClick,
    onBusyChange,
}: QuestionAnswerProps) {
    const [question, setQuestion] = useState("");
    const [isAsking, setIsAsking] = useState(false);
    const [result, setResult] = useState<AnswerResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [revealed, setRevealed] = useState(0);

    useEffect(() => {
        onBusyChange?.(isAsking);
    }, [isAsking, onBusyChange]);

    // Leaving the tab mid-question shouldn't leave the emblem spinning
    useEffect(() => () => onBusyChange?.(false), [onBusyChange]);

    // Type the answer out
    useEffect(() => {
        if (!result) {
            return;
        }

        const total = result.answer.length;

        if (prefersReducedMotion() || total === 0) {
            const settle = window.setTimeout(() => setRevealed(total), 0);
            return () => window.clearTimeout(settle);
        }

        const frames = Math.max(1, MAX_TYPE_DURATION_MS / TYPE_FRAME_MS);
        const step = Math.max(2, Math.ceil(total / frames));
        let shown = 0;

        const interval = window.setInterval(() => {
            shown = Math.min(total, shown + step);
            setRevealed(shown);

            if (shown >= total) {
                window.clearInterval(interval);
            }
        }, TYPE_FRAME_MS);

        return () => window.clearInterval(interval);
    }, [result]);

    async function handleSubmit(
        event: FormEvent<HTMLFormElement>,
    ): Promise<void> {
        event.preventDefault();

        const trimmed = question.trim();

        if (!trimmed || isAsking) {
            return;
        }

        setIsAsking(true);
        setError(null);
        setResult(null);
        setRevealed(0);

        try {
            const response = await askQuestion(profileId, trimmed);
            setResult(response);
        } catch (err) {
            console.error("Unable to answer question:", err);

            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to answer that question.",
            );
        } finally {
            setIsAsking(false);
        }
    }

    const isTyping = result !== null && revealed < result.answer.length;

    return (
        <div className="ultron-qa">
            <form className="ultron-qa__form" onSubmit={handleSubmit}>
                <input
                    type="text"
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    placeholder="Ask a question about this subject..."
                    disabled={isAsking}
                />

                <button
                    type="submit"
                    disabled={isAsking || !question.trim()}
                >
                    {isAsking ? "Querying…" : "Ask"}
                </button>
            </form>

            {isAsking && (
                <div className="ultron-qa__querying" role="status">
                    <UltronEmblem active size={34} />

                    <span>
                        Querying {sourceCount} source{sourceCount === 1 ? "" : "s"}
                    </span>

                    <span className="ultron-qa__scan" aria-hidden="true" />
                </div>
            )}

            {error && <p className="ultron-qa__error">{error}</p>}

            {result && (
                <div className="ultron-qa__answer">
                    <p>
                        {renderAnswer(
                            result.answer.slice(0, revealed),
                            result.citations,
                            onCitationClick,
                        )}

                        {isTyping && (
                            <span className="ultron-qa__caret" aria-hidden="true" />
                        )}
                    </p>
                </div>
            )}
        </div>
    );
}
