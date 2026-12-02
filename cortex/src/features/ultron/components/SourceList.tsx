import { useEffect, useRef } from "react";

import type { SourceMeta } from "../types/ultron";


interface SourceListProps {
    sources: SourceMeta[];
    highlightedSourceId?: string | null;
}


function formatFetchedAt(iso: string): string {
    const date = new Date(iso);

    if (Number.isNaN(date.getTime())) {
        return "Unknown";
    }

    return date.toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}


// A profile's ingested sources — title, domain, fetch time and relevance,
// each linking out to the real page. Visual convention borrowed from
// TargetIntelligence.tsx's report list.
export function SourceList({
    sources,
    highlightedSourceId,
}: SourceListProps) {
    const highlightedRef = useRef<HTMLAnchorElement | null>(null);

    useEffect(() => {
        if (highlightedSourceId && highlightedRef.current) {
            highlightedRef.current.scrollIntoView({
                behavior: "smooth",
                block: "center",
            });
        }
    }, [highlightedSourceId]);

    if (sources.length === 0) {
        return <p className="ultron-sources__empty">No sources recorded.</p>;
    }

    return (
        <div className="ultron-sources">
            {sources.map((source) => (
                <a
                    key={source.id}
                    ref={
                        source.id === highlightedSourceId
                            ? highlightedRef
                            : undefined
                    }
                    className={[
                        "ultron-sources__item",
                        source.id === highlightedSourceId
                            ? "ultron-sources__item--highlighted"
                            : "",
                    ].join(" ")}
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                >
                    <div className="ultron-sources__meta">
                        <span>
                            {source.number !== null && (
                                <span className="ultron-sources__number">
                                    [{source.number}]
                                </span>
                            )}
                            {source.domain}
                        </span>
                        <span>{formatFetchedAt(source.fetchedAt)}</span>
                    </div>

                    <strong>
                        {source.isNew && (
                            <span className="ultron-sources__new">New</span>
                        )}
                        {source.title}
                    </strong>

                    {source.relevanceScore !== null && (
                        <div
                            className="ultron-sources__relevance"
                            title={`Relevance ${Math.round(source.relevanceScore * 100)}%`}
                        >
                            <span
                                style={{
                                    width: `${Math.round(source.relevanceScore * 100)}%`,
                                }}
                            />
                        </div>
                    )}
                </a>
            ))}
        </div>
    );
}
