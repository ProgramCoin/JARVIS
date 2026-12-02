import type { SourceMeta } from "../types/ultron";


// Lookup table from a source's citation number ([n]) to the source,
// for rendering citations with CitedText
export function indexSourcesByNumber(
    sources: SourceMeta[],
): Map<number, SourceMeta> {
    return new Map(
        sources
            .filter((source) => source.number !== null)
            .map((source) => [source.number as number, source]),
    );
}
