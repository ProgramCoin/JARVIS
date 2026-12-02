import { useState } from "react";

import type { SourceMeta, SubtopicResult } from "../types/ultron";


interface SourceNetworkProps {
    subject: string;
    subtopics: SubtopicResult[];
    sources: SourceMeta[];
}


const WIDTH = 1000;
const HEIGHT = 720;
const CENTER_X = WIDTH / 2;
const CENTER_Y = HEIGHT / 2;
const SUBTOPIC_RADIUS = 175;
const SOURCE_RADIUS = 305;

// Angular room each subtopic's sources fan out across, as a share of the
// slice of the circle that subtopic owns
const FAN_SHARE = 0.8;


type Point = { x: number; y: number };

type PlacedSource = Point & { source: SourceMeta; parent: Point };


function polar(radius: number, angle: number): Point {
    return {
        x: CENTER_X + radius * Math.cos(angle),
        y: CENTER_Y + radius * Math.sin(angle),
    };
}


function truncate(text: string, max: number): string {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}


// The profile's research as a network: the subject at the centre,
// subtopics on an inner ring, and each source fanned out around the
// subtopic that gathered it. Hovering a node highlights its connections
// and shows its details; clicking a source opens the page.
export function SourceNetwork({ subject, subtopics, sources }: SourceNetworkProps) {
    const [hovered, setHovered] = useState<string | null>(null);

    if (sources.length === 0) {
        return <p className="ultron-sources__empty">No sources recorded.</p>;
    }

    // Sources with no subtopic (shouldn't normally happen) get a slot of
    // their own so they still appear
    const groups = subtopics
        .map((subtopic) => ({
            id: subtopic.id,
            title: subtopic.title,
            ordinal: subtopic.ordinal,
            sources: sources.filter((source) => source.subtopicId === subtopic.id),
        }))
        .filter((group) => group.sources.length > 0);

    const orphans = sources.filter(
        (source) => !groups.some((group) => group.id === source.subtopicId),
    );

    if (orphans.length > 0) {
        groups.push({ id: "__other", title: "Other", ordinal: groups.length, sources: orphans });
    }

    const slice = (Math.PI * 2) / groups.length;

    const placedGroups = groups.map((group, index) => {
        const angle = -Math.PI / 2 + index * slice;
        const point = polar(SUBTOPIC_RADIUS, angle);
        const fan = slice * FAN_SHARE;
        const count = group.sources.length;

        const placedSources: PlacedSource[] = group.sources.map((source, sourceIndex) => {
            const offset =
                count === 1 ? 0 : -fan / 2 + (fan * sourceIndex) / (count - 1);
            // Alternate two radii so dense fans don't overlap
            const radius = SOURCE_RADIUS + (sourceIndex % 2) * 38;

            return { ...polar(radius, angle + offset), source, parent: point };
        });

        return { ...group, point, angle, placedSources };
    });

    const hoveredGroup = placedGroups.find(
        (group) =>
            group.id === hovered ||
            group.placedSources.some((placed) => placed.source.id === hovered),
    );
    const hoveredSource = placedGroups
        .flatMap((group) => group.placedSources)
        .find((placed) => placed.source.id === hovered)?.source;

    return (
        <div className="ultron-network">
            <svg
                className={[
                    "ultron-network__svg",
                    // Too many subtopics for every label to fit on the
                    // inner ring — show each only while it's hovered
                    groups.length > 6 ? "ultron-network__svg--dense" : "",
                ].join(" ")}
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                role="img"
                aria-label={`Network of ${sources.length} sources across ${groups.length} subtopics`}
            >
                {/* spokes: subject → subtopics */}
                {placedGroups.map((group) => (
                    <line
                        key={`spoke-${group.id}`}
                        className={[
                            "ultron-network__link ultron-network__link--spoke",
                            hoveredGroup?.id === group.id ? "is-lit" : "",
                        ].join(" ")}
                        x1={CENTER_X}
                        y1={CENTER_Y}
                        x2={group.point.x}
                        y2={group.point.y}
                    />
                ))}

                {/* subtopic → source links */}
                {placedGroups.flatMap((group) =>
                    group.placedSources.map((placed) => (
                        <line
                            key={`link-${placed.source.id}`}
                            className={[
                                "ultron-network__link",
                                hoveredGroup?.id === group.id ? "is-lit" : "",
                            ].join(" ")}
                            x1={placed.parent.x}
                            y1={placed.parent.y}
                            x2={placed.x}
                            y2={placed.y}
                        />
                    )),
                )}

                {/* subject hub */}
                <g className="ultron-network__hub">
                    <circle cx={CENTER_X} cy={CENTER_Y} r={46} />
                    <text x={CENTER_X} y={CENTER_Y} dominantBaseline="middle" textAnchor="middle">
                        {truncate(subject, 16)}
                    </text>
                </g>

                {/* subtopic nodes */}
                {placedGroups.map((group) => {
                    const labelPoint = polar(SUBTOPIC_RADIUS - 44, group.angle);

                    return (
                        <g
                            key={group.id}
                            className={[
                                "ultron-network__subtopic",
                                hoveredGroup?.id === group.id ? "is-lit" : "",
                            ].join(" ")}
                            onPointerEnter={() => setHovered(group.id)}
                            onPointerLeave={() => setHovered(null)}
                        >
                            <circle cx={group.point.x} cy={group.point.y} r={17} />
                            <text
                                x={group.point.x}
                                y={group.point.y}
                                dominantBaseline="middle"
                                textAnchor="middle"
                            >
                                {(group.ordinal + 1).toString().padStart(2, "0")}
                            </text>
                            <text
                                className="ultron-network__subtopic-label"
                                x={labelPoint.x}
                                y={labelPoint.y}
                                dominantBaseline="middle"
                                textAnchor="middle"
                            >
                                {truncate(group.title, 22)}
                            </text>
                        </g>
                    );
                })}

                {/* source nodes */}
                {placedGroups.flatMap((group) =>
                    group.placedSources.map((placed) => (
                        <a
                            key={placed.source.id}
                            href={placed.source.url}
                            target="_blank"
                            rel="noreferrer"
                            className={[
                                "ultron-network__source",
                                hovered === placed.source.id ? "is-hovered" : "",
                                hoveredGroup?.id === group.id ? "is-lit" : "",
                            ].join(" ")}
                            onPointerEnter={() => setHovered(placed.source.id)}
                            onPointerLeave={() => setHovered(null)}
                            aria-label={`${placed.source.title} (${placed.source.domain})`}
                        >
                            <circle cx={placed.x} cy={placed.y} r={13} />
                            <text
                                x={placed.x}
                                y={placed.y}
                                dominantBaseline="middle"
                                textAnchor="middle"
                            >
                                {placed.source.number ?? "•"}
                            </text>
                        </a>
                    )),
                )}
            </svg>

            <div className="ultron-network__details" aria-live="polite">
                {hoveredSource ? (
                    <>
                        <span className="ultron-network__details-kicker">
                            Source {hoveredSource.number ?? ""} · {hoveredSource.domain}
                        </span>
                        <strong>{hoveredSource.title}</strong>
                        <span>Click to open the page</span>
                    </>
                ) : hoveredGroup ? (
                    <>
                        <span className="ultron-network__details-kicker">
                            Subtopic {(hoveredGroup.ordinal + 1).toString().padStart(2, "0")}
                        </span>
                        <strong>{hoveredGroup.title}</strong>
                        <span>{hoveredGroup.sources.length} sources</span>
                    </>
                ) : (
                    <span className="ultron-network__hint">
                        {sources.length} sources across {groups.length} subtopics
                        — hover a node for details
                    </span>
                )}
            </div>
        </div>
    );
}
