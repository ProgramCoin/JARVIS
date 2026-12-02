import type { SourceMeta } from "../types/ultron";


const CITATION_PATTERN = /(\[\d+\])/;


// Text with its [n] source citations rendered as small numbered links to
// the cited page. Numbers that don't match a source stay plain text.
export function CitedText({
    text,
    sourcesByNumber,
}: {
    text: string;
    sourcesByNumber: Map<number, SourceMeta>;
}) {
    return (
        <>
            {text.split(CITATION_PATTERN).map((part, index) => {
                const match = /^\[(\d+)\]$/.exec(part);
                const source = match
                    ? sourcesByNumber.get(Number(match[1]))
                    : undefined;

                if (!source) {
                    return part;
                }

                return (
                    <a
                        key={index}
                        className="ultron-citation"
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        title={`${source.title} — ${source.domain}`}
                    >
                        {source.number}
                    </a>
                );
            })}
        </>
    );
}

