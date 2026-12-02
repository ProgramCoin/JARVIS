import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

import type {
    WheelEvent,
} from "react";


// Map feature types
import type {
    LocationResult,
} from "../types/maps";


// Intelligence hook
import {
    useTargetIntelligence,
} from "../hooks/useTargetIntelligence";


// Panel styles
import "./TargetIntelligence.css";
import { PLACES_EVENT } from "../hooks/useSavedPlacePins";
import { TargetExtras } from "./TargetExtras";


interface TargetIntelligenceProps {
    selectedLocation: LocationResult | null;
    isVisible: boolean;
}


// Format an ISO timestamp for the interface
function formatIntelligenceTime(
    timestamp: string,
): string {
    const parsedDate = new Date(
        timestamp,
    );

    if (
        Number.isNaN(
            parsedDate.getTime(),
        )
    ) {
        return "Unknown";
    }

    return parsedDate.toLocaleTimeString(
        [],
        {
            hour: "2-digit",
            minute: "2-digit",
        },
    );
}


// Display target details and live intelligence
export function TargetIntelligence({
    selectedLocation,
    isVisible,
}: TargetIntelligenceProps) {
    const [
        isSummaryCollapsed,
        setIsSummaryCollapsed,
    ] = useState(false);

    const [
        isPanelCollapsed,
        setIsPanelCollapsed,
    ] = useState(false);

    const feedRef =
        useRef<HTMLDivElement>(null);

    const wheelGestureLockedRef =
        useRef(false);

    const wheelGestureTimerRef =
        useRef<number | null>(
            null,
        );

    // The short place name (e.g. "Katy") is the primary search term, with
    // its state/region ("Texas") sent separately so the backend can AND
    // them together instead of requiring one fragile exact phrase — a
    // bare short name alone is often ambiguous with unrelated subjects
    // that share the same word (e.g. "Katy" the Houston suburb vs.
    // "Katy Perry").
    const locationName =
        selectedLocation?.name ??
        selectedLocation?.displayName ??
        null;

    const locationRegion =
        selectedLocation?.region ??
        null;

    const {
        intelligence,
        isLoading,
        error,
    } = useTargetIntelligence(
        locationName,
        locationRegion,
    );


    // Find the report currently closest to the top of the feed
    const getCurrentReportIndex =
        useCallback(
            (
                container: HTMLDivElement,
                reportElements: HTMLElement[],
            ): number => {
                const containerTop =
                    container.getBoundingClientRect().top;

                let closestIndex = 0;
                let closestDistance =
                    Number.POSITIVE_INFINITY;

                reportElements.forEach(
                    (
                        reportElement,
                        index,
                    ) => {
                        const reportTop =
                            reportElement.getBoundingClientRect().top;

                        const distance =
                            Math.abs(
                                reportTop -
                                containerTop,
                            );

                        if (
                            distance <
                            closestDistance
                        ) {
                            closestDistance =
                                distance;

                            closestIndex =
                                index;
                        }
                    },
                );

                return closestIndex;
            },
            [],
        );


    // Move exactly one report for each complete mouse-wheel gesture
    const handleFeedWheel =
        useCallback(
            (
                event: WheelEvent<HTMLDivElement>,
            ) => {
                event.preventDefault();

                const container =
                    feedRef.current;

                if (!container) {
                    return;
                }

                // Keep the gesture locked until wheel events stop arriving
                if (
                    wheelGestureTimerRef.current !==
                    null
                ) {
                    window.clearTimeout(
                        wheelGestureTimerRef.current,
                    );
                }

                wheelGestureTimerRef.current =
                    window.setTimeout(
                        () => {
                            wheelGestureLockedRef.current =
                                false;

                            wheelGestureTimerRef.current =
                                null;
                        },
                        280,
                    );

                // Ignore additional events produced by the same wheel gesture
                if (
                    wheelGestureLockedRef.current ||
                    Math.abs(
                        event.deltaY,
                    ) < 1
                ) {
                    return;
                }

                const reportElements =
                    Array.from(
                        container.querySelectorAll<HTMLElement>(
                            ".jarvis-map__report",
                        ),
                    );

                if (
                    reportElements.length === 0
                ) {
                    return;
                }

                wheelGestureLockedRef.current =
                    true;

                const currentIndex =
                    getCurrentReportIndex(
                        container,
                        reportElements,
                    );

                const direction =
                    event.deltaY > 0
                        ? 1
                        : -1;

                const targetIndex =
                    Math.min(
                        reportElements.length - 1,
                        Math.max(
                            0,
                            currentIndex +
                            direction,
                        ),
                    );

                const targetReport =
                    reportElements[targetIndex];

                const containerTop =
                    container.getBoundingClientRect().top;

                const targetTop =
                    targetReport.getBoundingClientRect().top;

                const targetScrollTop =
                    container.scrollTop +
                    targetTop -
                    containerTop;

                container.scrollTo({
                    top: targetScrollTop,
                    behavior: "smooth",
                });
            },
            [
                getCurrentReportIndex,
            ],
        );


    // Reset the intelligence feed when the selected target changes
    useEffect(
        () => {

            wheelGestureLockedRef.current =
                false;

            if (
                wheelGestureTimerRef.current !==
                null
            ) {
                window.clearTimeout(
                    wheelGestureTimerRef.current,
                );

                wheelGestureTimerRef.current =
                    null;
            }

            feedRef.current?.scrollTo({
                top: 0,
                behavior: "auto",
            });
        },
        [
            locationName,
            locationRegion,
        ],
    );


    // Clear the wheel timer when the component unmounts
    useEffect(
        () => {
            return () => {
                if (
                    wheelGestureTimerRef.current !==
                    null
                ) {
                    window.clearTimeout(
                        wheelGestureTimerRef.current,
                    );
                }
            };
        },
        [],
    );


    if (!selectedLocation) {
        return null;
    }

    const reports =
        intelligence?.reports ?? [];

    const reportCount =
        intelligence?.reportCount ?? 0;

    const hasReports =
        intelligence?.status === "ready" &&
        reports.length > 0;

    return (
        <aside
            className={[
                "jarvis-map__intel",
                isVisible
                    ? "jarvis-map__intel--visible"
                    : "",
                isPanelCollapsed
                    ? "jarvis-map__intel--collapsed"
                    : "",
            ].join(" ")}
            aria-live="polite"
        >
            {/* Fixed panel header — click to collapse/expand everything
                below it */}
            <div
                className="jarvis-map__intel-header"
                onClick={() =>
                    setIsPanelCollapsed(
                        currentValue =>
                            !currentValue,
                    )
                }
                role="button"
                tabIndex={0}
                aria-expanded={
                    !isPanelCollapsed
                }
                onKeyDown={event => {
                    if (
                        event.key === "Enter" ||
                        event.key === " "
                    ) {
                        event.preventDefault();

                        setIsPanelCollapsed(
                            currentValue =>
                                !currentValue,
                        );
                    }
                }}
            >
                <span>
                    <span className="jarvis-map__intel-chevron">
                        {
                            isPanelCollapsed
                                ? "▸"
                                : "▾"
                        }
                    </span>

                    Target intelligence
                </span>

                <span className="jarvis-map__intel-state">
                    Tracking
                </span>
            </div>

            {/* Collapsible panel body */}
            <div className="jarvis-map__intel-body">

            {/* Selected target identity */}
            <div className="jarvis-map__target-identity">
                <h2 className="jarvis-map__intel-name">
                    {selectedLocation.name}
                </h2>

                {selectedLocation.localName &&
                    selectedLocation.localName !==
                    selectedLocation.name && (
                        <p className="jarvis-map__intel-local">
                            {selectedLocation.localName}
                        </p>
                    )}

                <div className="jarvis-map__target-coordinates">
                    <div>
                        <span>Latitude</span>

                        <strong>
                            {
                                selectedLocation.coordinates
                                    .latitude.toFixed(5)
                            }
                        </strong>
                    </div>

                    <div>
                        <span>Longitude</span>

                        <strong>
                            {
                                selectedLocation.coordinates
                                    .longitude.toFixed(5)
                            }
                        </strong>
                    </div>
                </div>

                <div className="jarvis-map__target-designation">
                    <span>
                        Geospatial designation
                    </span>

                    <strong
                        title={
                            selectedLocation.displayName
                        }
                    >
                        {
                            selectedLocation.displayName
                        }
                    </strong>
                </div>
            </div>

            {/* Weather, distance from home, save place */}
            <TargetExtras
                location={selectedLocation}
                onPlacesChanged={() => window.dispatchEvent(new Event(PLACES_EVENT))}
            />

            {/* Collapsible intelligence summary */}
            <section
                className={[
                    "jarvis-map__briefing",
                    isSummaryCollapsed
                        ? "jarvis-map__briefing--collapsed"
                        : "",
                ].join(" ")}
                onClick={() =>
                    setIsSummaryCollapsed(
                        currentValue =>
                            !currentValue,
                    )
                }
                role="button"
                tabIndex={0}
                onKeyDown={event => {
                    if (
                        event.key === "Enter" ||
                        event.key === " "
                    ) {
                        event.preventDefault();

                        setIsSummaryCollapsed(
                            currentValue =>
                                !currentValue,
                        );
                    }
                }}
            >
                <button
                    type="button"
                    className="jarvis-map__briefing-toggle"
                    aria-expanded={
                        !isSummaryCollapsed
                    }
                >
                    <span className="jarvis-map__briefing-toggle-title">
                        <span className="jarvis-map__briefing-chevron">
                            {
                                isSummaryCollapsed
                                    ? "▸"
                                    : "▾"
                            }
                        </span>

                        Intelligence summary
                    </span>

                    <span className="jarvis-map__briefing-toggle-status">
                        {
                            intelligence?.status === "ready"
                                ? `${intelligence.summary.activityLevel} • ${intelligence.summary.confidence}% • ${reportCount} reports`
                                : `${reportCount} reports`
                        }
                    </span>
                </button>

                <div className="jarvis-map__briefing-content">
                    {isLoading && (
                        <div className="jarvis-map__intel-message">
                            <span className="jarvis-map__loading-dot" />

                            Gathering regional intelligence
                        </div>
                    )}

                    {error && (
                        <div className="jarvis-map__intel-message jarvis-map__intel-message--error">
                            {error}
                        </div>
                    )}

                    {!isLoading &&
                        !error &&
                        intelligence?.status ===
                        "empty" && (
                            <div className="jarvis-map__intel-message">
                                No current reports detected.
                                Monitoring remains active.
                            </div>
                        )}

                    {!isLoading &&
                        !error &&
                        intelligence?.status ===
                        "ready" && (
                            <>
                                <p className="jarvis-map__brief">
                                    {
                                        intelligence.summary
                                            .brief
                                    }
                                </p>

                                <div className="jarvis-map__summary-metrics">
                                    <div>
                                        <span>
                                            Activity
                                        </span>

                                        <strong
                                            className={
                                                `jarvis-map__activity jarvis-map__activity--${intelligence.summary.activityLevel}`
                                            }
                                        >
                                            {
                                                intelligence.summary
                                                    .activityLevel
                                            }
                                        </strong>
                                    </div>

                                    <div>
                                        <span>
                                            Confidence
                                        </span>

                                        <strong>
                                            {
                                                intelligence.summary
                                                    .confidence
                                            }
                                            %
                                        </strong>
                                    </div>
                                </div>

                                <div className="jarvis-map__categories">
                                    {
                                        intelligence.summary.categories.map(
                                            (
                                                category,
                                            ) => (
                                                <span
                                                    key={
                                                        category
                                                    }
                                                >
                                                    {
                                                        category
                                                    }
                                                </span>
                                            ),
                                        )
                                    }
                                </div>
                            </>
                        )}
                </div>
            </section>

            {/* Persistent intelligence-feed region */}
            <section className="jarvis-map__feed">
                <div className="jarvis-map__section-heading">
                    <span>
                        Live intelligence feed
                    </span>

                    <span>
                        {intelligence
                            ? `Updated ${formatIntelligenceTime(
                                intelligence.updatedAt,
                            )}`
                            : "Monitoring"}
                    </span>
                </div>

                <div
                    ref={feedRef}
                    className="jarvis-map__feed-list"
                    onWheel={handleFeedWheel}
                >
                    {isLoading && (
                        <div className="jarvis-map__feed-state">
                            <span className="jarvis-map__loading-dot" />

                            Scanning regional sources
                        </div>
                    )}

                    {error && (
                        <div className="jarvis-map__feed-state jarvis-map__feed-state--error">
                            Intelligence feed unavailable.
                        </div>
                    )}

                    {!isLoading &&
                        !error &&
                        !hasReports && (
                            <div className="jarvis-map__feed-state">
                                <span className="jarvis-map__feed-state-title">
                                    No active reports
                                </span>

                                <span>
                                    Regional source monitoring remains
                                    active for this target.
                                </span>
                            </div>
                        )}

                    {!isLoading &&
                        !error &&
                        hasReports &&
                        reports.map(
                            (
                                report,
                            ) => (
                                <a
                                    key={
                                        report.url
                                    }
                                    className={
                                        `jarvis-map__report jarvis-map__report--${report.severity}`
                                    }
                                    href={
                                        report.url
                                    }
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    <div className="jarvis-map__report-meta">
                                        <span className="jarvis-map__severity">
                                            {
                                                report.severity
                                            }
                                        </span>

                                        <span>
                                            {
                                                report.source
                                            }
                                        </span>
                                    </div>

                                    <strong>
                                        {
                                            report.title
                                        }
                                    </strong>

                                    <div className="jarvis-map__report-categories">
                                        {
                                            report.categories.join(
                                                " · ",
                                            )
                                        }
                                    </div>
                                </a>
                            ),
                        )}
                </div>
            </section>

            </div>
        </aside>
    );
}