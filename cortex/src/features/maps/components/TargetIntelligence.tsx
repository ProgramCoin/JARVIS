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
    const locationQuery =
        selectedLocation?.displayName ??
        selectedLocation?.name ??
        null;

    const {
        intelligence,
        isLoading,
        error,
    } = useTargetIntelligence(
        locationQuery,
    );

    if (!selectedLocation) {
        return null;
    }

    return (
        <aside
            className={[
                "jarvis-map__intel",
                isVisible
                    ? "jarvis-map__intel--visible"
                    : "",
            ].join(" ")}
            aria-live="polite"
        >
            <div className="jarvis-map__intel-header">
                <span>Target intelligence</span>

                <span className="jarvis-map__intel-state">
                    Tracking
                </span>
            </div>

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

            <section className="jarvis-map__briefing">
                <div className="jarvis-map__section-heading">
                    <span>Intelligence summary</span>

                    {intelligence && (
                        <span>
                            {intelligence.reportCount}
                            {" "}
                            reports
                        </span>
                    )}
                </div>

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
                                    <span>Activity</span>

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
                                    <span>Confidence</span>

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
            </section>

            {intelligence?.status ===
                "ready" && (
                    <section className="jarvis-map__feed">
                        <div className="jarvis-map__section-heading">
                            <span>
                                Live intelligence feed
                            </span>

                            <span>
                                Updated{" "}
                                {
                                    formatIntelligenceTime(
                                        intelligence.updatedAt,
                                    )
                                }
                            </span>
                        </div>

                        <div className="jarvis-map__feed-list">
                            {
                                intelligence.reports.map(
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
                                )
                            }
                        </div>
                    </section>
                )}

            <div className="jarvis-map__intel-grid">
                <div className="jarvis-map__intel-row">
                    <span className="jarvis-map__intel-label">
                        Latitude
                    </span>

                    <span className="jarvis-map__intel-value">
                        {
                            selectedLocation.coordinates
                                .latitude.toFixed(5)
                        }
                    </span>
                </div>

                <div className="jarvis-map__intel-row">
                    <span className="jarvis-map__intel-label">
                        Longitude
                    </span>

                    <span className="jarvis-map__intel-value">
                        {
                            selectedLocation.coordinates
                                .longitude.toFixed(5)
                        }
                    </span>
                </div>

                <div className="jarvis-map__intel-row jarvis-map__intel-row--wide">
                    <span className="jarvis-map__intel-label">
                        Geospatial designation
                    </span>

                    <span
                        className="jarvis-map__intel-value"
                        title={
                            selectedLocation.displayName
                        }
                    >
                        {
                            selectedLocation.displayName
                        }
                    </span>
                </div>
            </div>
        </aside>
    );
}