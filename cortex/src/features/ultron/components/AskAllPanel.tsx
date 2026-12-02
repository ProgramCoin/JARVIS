import { type FormEvent, type ReactNode, useState } from "react";

import { askAllResearch, type AskAllCitation } from "../services/ultronApi";

import { UltronEmblem } from "./UltronEmblem";


// [n] markers → small links to the cited page, labelled with the
// profile each excerpt came from
function renderAnswer(answer: string, citations: AskAllCitation[]): ReactNode[] {
    const byNumber = new Map(citations.map((citation) => [citation.number, citation]));

    return answer.split(/(\[\d+\])/).map((part, index) => {
        const match = /^\[(\d+)\]$/.exec(part);
        const citation = match ? byNumber.get(Number(match[1])) : undefined;

        if (!citation) {
            return part;
        }

        return (
            <a
                key={index}
                className="ultron-citation"
                href={citation.url}
                target="_blank"
                rel="noreferrer"
                title={`${citation.profileSubject} — ${citation.title}`}
            >
                {citation.number}
            </a>
        );
    });
}


// One question answered from every finished research profile at once,
// citing which profile and source each point came from
export function AskAllPanel() {
    const [question, setQuestion] = useState("");
    const [isAsking, setIsAsking] = useState(false);
    const [result, setResult] = useState<{ answer: string; citations: AskAllCitation[] } | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault();

        if (!question.trim() || isAsking) {
            return;
        }

        setIsAsking(true);
        setError(null);

        try {
            setResult(await askAllResearch(question.trim()));
        } catch (askError) {
            setError(askError instanceof Error ? askError.message : "Couldn't answer that.");
        } finally {
            setIsAsking(false);
        }
    }

    const profilesUsed = result
        ? [...new Set(result.citations.map((citation) => citation.profileSubject))]
        : [];

    return (
        <section className="ultron-askall" aria-label="Ask all research">
            <form className="ultron-qa__form" onSubmit={(event) => void handleSubmit(event)}>
                <input
                    type="text"
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    placeholder="Ask across all your research…"
                    disabled={isAsking}
                    maxLength={1000}
                />
                <button type="submit" disabled={isAsking || !question.trim()}>
                    {isAsking ? "Querying…" : "Ask all"}
                </button>
            </form>

            {isAsking && (
                <div className="ultron-qa__querying" role="status">
                    <UltronEmblem active size={30} />
                    <span>Searching every profile</span>
                    <span className="ultron-qa__scan" aria-hidden="true" />
                </div>
            )}

            {error && <p className="ultron-qa__error">{error}</p>}

            {result && !isAsking && (
                <div className="ultron-qa__answer">
                    {profilesUsed.length > 0 && (
                        <p className="ultron-askall__from">From: {profilesUsed.join(" · ")}</p>
                    )}
                    <p>{renderAnswer(result.answer, result.citations)}</p>
                </div>
            )}
        </section>
    );
}
