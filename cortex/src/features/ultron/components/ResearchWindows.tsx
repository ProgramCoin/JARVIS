import {
    type PointerEvent as ReactPointerEvent,
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

import type { SourceMeta, SubtopicResult } from "../types/ultron";

import { DecodeText } from "../../../components/Fx/DecodeText";
import { usePersistentState } from "../../../hooks/usePersistentState";
import { indexSourcesByNumber } from "../utils/sourceIndex";
import { CitedText } from "./CitedText";


interface ResearchWindowsProps {
    // Window layout is remembered per profile
    profileId: string;
    subtopics: SubtopicResult[];
    sources: SourceMeta[];
}


// Per-window state. x/y stay unset until the window is dragged, so an
// untouched window keeps following the default layout as the desk resizes.
type WindowState = {
    open: boolean;
    z: number;
    x?: number;
    y?: number;
};

type DragState = {
    id: string;
    pointerId: number;
    offsetX: number;
    offsetY: number;
};


const WINDOW_WIDTH = 380;
const WINDOW_HEIGHT = 380;
const DESK_PADDING = 12;

// Default layout: a staggered grid where neighbouring windows overlap a
// little, so the desk reads as a spread of separate windows rather than
// a rigid table
const ROW_STRIDE = 170;
const COLUMN_DROP = 30;
const MIN_COLUMN_STRIDE_RATIO = 0.72;

const STATUS_MESSAGES: Record<string, string> = {
    pending: "Not researched yet — resume the research to fill this in.",
    searching: "Researching…",
    summarizing: "Researching…",
    failed: "No usable sources were found for this subtopic.",
};


function windowWidth(deskWidth: number): number {
    return Math.max(240, Math.min(WINDOW_WIDTH, deskWidth - DESK_PADDING * 2));
}


function defaultPosition(
    index: number,
    count: number,
    deskWidth: number,
): { x: number; y: number } {
    const width = windowWidth(deskWidth);
    const usable = Math.max(0, deskWidth - DESK_PADDING * 2 - width);

    const columns = Math.max(
        1,
        Math.min(
            count,
            Math.floor(usable / (width * MIN_COLUMN_STRIDE_RATIO)) + 1,
        ),
    );

    const column = index % columns;
    const row = Math.floor(index / columns);
    const stride = columns > 1 ? usable / (columns - 1) : 0;

    return {
        x: DESK_PADDING + column * stride,
        y: DESK_PADDING + row * ROW_STRIDE + (column % 2) * COLUMN_DROP,
    };
}


function splitParagraphs(text: string): string[] {
    return text
        .split(/\n\s*\n/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean);
}


function padOrdinal(ordinal: number): string {
    return (ordinal + 1).toString().padStart(2, "0");
}


// A profile's research shown as floating windows on a desk — one window
// per subtopic, each with its cited write-up and the sources it drew on.
// Windows can be dragged by their title bar, brought to the front by
// clicking, and closed; the tray above the desk reopens them.
export function ResearchWindows({ profileId, subtopics, sources }: ResearchWindowsProps) {
    const deskRef = useRef<HTMLDivElement | null>(null);
    const observerRef = useRef<ResizeObserver | null>(null);
    const dragRef = useRef<DragState | null>(null);

    const [deskWidth, setDeskWidth] = useState(0);
    // Positions, open/closed and stacking survive reloads
    const [windows, setWindows] = usePersistentState<Record<string, WindowState>>(
        `ultron.windows.${profileId}`,
        {},
    );
    const [topZ, setTopZ] = useState(() =>
        Math.max(
            subtopics.length + 1,
            ...Object.values(windows).map((state) => state.z),
        ),
    );

    // Windows showing the write-up from before the latest refresh
    const [showingPrevious, setShowingPrevious] = useState<Record<string, boolean>>({});

    // Track the desk's width whenever the desk element exists — a
    // callback ref rather than a mount effect, since the desk isn't
    // rendered while there are no subtopics
    const attachDesk = useCallback((node: HTMLDivElement | null) => {
        observerRef.current?.disconnect();
        observerRef.current = null;
        deskRef.current = node;

        if (!node) {
            return;
        }

        const observer = new ResizeObserver(([entry]) => {
            setDeskWidth(entry.contentRect.width);
        });

        observer.observe(node);
        observerRef.current = observer;
    }, []);

    useEffect(() => () => observerRef.current?.disconnect(), []);

    if (subtopics.length === 0) {
        return (
            <p className="ultron-windows__empty">
                No subtopics have been researched yet.
            </p>
        );
    }

    const sourcesById = new Map(sources.map((source) => [source.id, source]));
    const sourcesByNumber = indexSourcesByNumber(sources);
    const width = windowWidth(deskWidth);

    // Default state for a window that has never been touched: open, and
    // stacked in planning order
    function stateOf(id: string, index: number): WindowState {
        return windows[id] ?? { open: true, z: index + 1 };
    }

    function positionOf(id: string, index: number): { x: number; y: number } {
        const state = stateOf(id, index);
        const fallback = defaultPosition(index, subtopics.length, deskWidth);

        return {
            x: state.x ?? fallback.x,
            y: state.y ?? fallback.y,
        };
    }

    function update(id: string, index: number, patch: Partial<WindowState>) {
        setWindows((current) => ({
            ...current,
            [id]: { ...(current[id] ?? { open: true, z: index + 1 }), ...patch },
        }));
    }

    function bringToFront(id: string, index: number): void {
        const nextZ = topZ + 1;

        setTopZ(nextZ);
        update(id, index, { open: true, z: nextZ });
    }

    function arrange(): void {
        setWindows({});
        setTopZ(subtopics.length + 1);
    }

    function handleDragStart(
        event: ReactPointerEvent<HTMLElement>,
        id: string,
        index: number,
    ): void {
        if (event.button !== 0) {
            return;
        }

        const { x, y } = positionOf(id, index);
        const desk = deskRef.current?.getBoundingClientRect();

        if (!desk) {
            return;
        }

        dragRef.current = {
            id,
            pointerId: event.pointerId,
            offsetX: event.clientX - desk.left - x,
            offsetY: event.clientY - desk.top - y,
        };

        event.currentTarget.setPointerCapture(event.pointerId);
        bringToFront(id, index);
    }

    function handleDragMove(
        event: ReactPointerEvent<HTMLElement>,
        index: number,
    ): void {
        const drag = dragRef.current;
        const desk = deskRef.current?.getBoundingClientRect();

        if (!drag || drag.pointerId !== event.pointerId || !desk) {
            return;
        }

        const x = event.clientX - desk.left - drag.offsetX;
        const y = event.clientY - desk.top - drag.offsetY;

        update(drag.id, index, {
            x: Math.min(Math.max(0, x), Math.max(0, deskWidth - width)),
            y: Math.max(0, y),
        });
    }

    function handleDragEnd(event: ReactPointerEvent<HTMLElement>): void {
        if (dragRef.current?.pointerId === event.pointerId) {
            dragRef.current = null;
        }
    }

    // Tall enough for every window's default spot and any dragged one
    const deskHeight = subtopics.reduce((tallest, subtopic, index) => {
        const { y } = positionOf(subtopic.id, index);

        return Math.max(tallest, y + WINDOW_HEIGHT + DESK_PADDING);
    }, 0);

    return (
        <div className="ultron-windows">
            <div className="ultron-windows__tray" role="toolbar" aria-label="Subtopic windows">
                {subtopics.map((subtopic, index) => {
                    const isOpen = stateOf(subtopic.id, index).open;

                    return (
                        <button
                            key={subtopic.id}
                            type="button"
                            className={[
                                "ultron-windows__tray-item",
                                isOpen ? "ultron-windows__tray-item--open" : "",
                            ].join(" ")}
                            onClick={() => bringToFront(subtopic.id, index)}
                            title={isOpen ? "Bring to front" : "Open"}
                        >
                            <span>{padOrdinal(subtopic.ordinal)}</span>
                            {subtopic.title}
                        </button>
                    );
                })}

                <button
                    type="button"
                    className="ultron-windows__arrange"
                    onClick={arrange}
                    disabled={Object.keys(windows).length === 0}
                    title="Reopen every window in its original spot"
                >
                    Arrange all
                </button>
            </div>

            <div
                ref={attachDesk}
                className="ultron-windows__desk"
                style={{ height: deskHeight }}
            >
                {deskWidth > 0 &&
                    subtopics.map((subtopic, index) => {
                        const state = stateOf(subtopic.id, index);

                        if (!state.open) {
                            return null;
                        }

                        const { x, y } = positionOf(subtopic.id, index);
                        const wasUpdated = Boolean(
                            subtopic.refreshedAt && subtopic.previousFinding,
                        );
                        const showPrevious =
                            wasUpdated && showingPrevious[subtopic.id] === true;
                        const shownFinding = showPrevious
                            ? subtopic.previousFinding
                            : subtopic.finding;
                        const paragraphs = shownFinding
                            ? splitParagraphs(shownFinding)
                            : [];
                        const windowSources = subtopic.sourceIds
                            .map((id) => sourcesById.get(id))
                            .filter(
                                (source): source is SourceMeta => Boolean(source),
                            );
                        const isTop = state.z === topZ;

                        return (
                            <section
                                key={subtopic.id}
                                className={[
                                    "ultron-window",
                                    isTop ? "ultron-window--front" : "",
                                ].join(" ")}
                                style={{
                                    left: x,
                                    top: y,
                                    width,
                                    zIndex: state.z,
                                    animationDelay: `${index * 70}ms`,
                                }}
                                onPointerDown={() => {
                                    if (!isTop) {
                                        bringToFront(subtopic.id, index);
                                    }
                                }}
                                aria-label={subtopic.title}
                            >
                                <header
                                    className="ultron-window__bar"
                                    onPointerDown={(event) =>
                                        handleDragStart(event, subtopic.id, index)
                                    }
                                    onPointerMove={(event) =>
                                        handleDragMove(event, index)
                                    }
                                    onPointerUp={handleDragEnd}
                                    onPointerCancel={handleDragEnd}
                                >
                                    <span className="ultron-window__ordinal">
                                        {padOrdinal(subtopic.ordinal)}
                                    </span>

                                    {wasUpdated && (
                                        <button
                                            type="button"
                                            className="ultron-window__updated"
                                            onPointerDown={(event) =>
                                                event.stopPropagation()
                                            }
                                            onClick={() =>
                                                setShowingPrevious((current) => ({
                                                    ...current,
                                                    [subtopic.id]: !current[subtopic.id],
                                                }))
                                            }
                                            title={
                                                showPrevious
                                                    ? "Showing the earlier version — click for the latest"
                                                    : "Updated by a refresh — click to see the earlier version"
                                            }
                                        >
                                            {showPrevious ? "Earlier" : "Updated"}
                                        </button>
                                    )}

                                    <h3 className="ultron-window__title">
                                        <DecodeText
                                            text={subtopic.title}
                                            delayMs={index * 70 + 200}
                                        />
                                    </h3>

                                    <button
                                        type="button"
                                        className="ultron-window__close"
                                        aria-label={`Close ${subtopic.title}`}
                                        onPointerDown={(event) =>
                                            event.stopPropagation()
                                        }
                                        onClick={() =>
                                            update(subtopic.id, index, {
                                                open: false,
                                            })
                                        }
                                    >
                                        ×
                                    </button>
                                </header>

                                <div className="ultron-window__body">
                                    {paragraphs.length > 0 ? (
                                        paragraphs.map((paragraph, paragraphIndex) => (
                                            <p key={paragraphIndex}>
                                                <CitedText
                                                    text={paragraph}
                                                    sourcesByNumber={sourcesByNumber}
                                                />
                                            </p>
                                        ))
                                    ) : (
                                        <p className="ultron-window__placeholder">
                                            {STATUS_MESSAGES[subtopic.status] ??
                                                "No write-up was produced for this subtopic."}
                                        </p>
                                    )}
                                </div>

                                {windowSources.length > 0 && (
                                    <footer className="ultron-window__sources">
                                        {windowSources.map((source) => (
                                            <a
                                                key={source.id}
                                                className={[
                                                    "ultron-window__source",
                                                    source.isNew
                                                        ? "ultron-window__source--new"
                                                        : "",
                                                ].join(" ")}
                                                href={source.url}
                                                target="_blank"
                                                rel="noreferrer"
                                                title={source.title}
                                            >
                                                {source.number !== null && (
                                                    <span>{source.number}</span>
                                                )}
                                                {source.domain}
                                            </a>
                                        ))}
                                    </footer>
                                )}
                            </section>
                        );
                    })}
            </div>
        </div>
    );
}
