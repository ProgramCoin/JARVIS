// JARVIS application types
import type {
    ActivityItem,
} from "../../types/core";


// Props accepted by the activity timeline
type ActivityPanelProps = {
    activities: ActivityItem[];
};


// Format a stored timestamp for display
function formatTime(timestamp: string): string {
    return new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
    }).format(new Date(timestamp));
}


// Choose the correct symbol for an activity state
function getStatusSymbol(
    status: ActivityItem["status"],
): string {
    switch (status) {
        case "active":
            return "◌";

        case "complete":
            return "✓";

        case "error":
            return "!";
    }
}


// Display live activity reported by JARVIS Core
export default function ActivityPanel({
    activities,
}: ActivityPanelProps) {
    return (
        <section className="hud-panel activity-panel">
            <header className="hud-panel__header">
                <span className="hud-panel__eyebrow">
                    Core Telemetry
                </span>

                <h2 className="hud-panel__title">
                    Activity
                </h2>
            </header>

            <div className="activity-panel__timeline">
                {activities.length === 0 ? (
                    <p className="hud-panel__empty">
                        Core is standing by.
                    </p>
                ) : (
                    activities.map((activity) => (
                        <article
                            className={`activity-item activity-item--${activity.status}`}
                            key={activity.id}
                        >
                            <span className="activity-item__indicator">
                                {getStatusSymbol(activity.status)}
                            </span>

                            <div className="activity-item__content">
                                <p className="activity-item__label">
                                    {activity.label}
                                </p>

                                <time className="activity-item__time">
                                    {formatTime(activity.createdAt)}
                                </time>
                            </div>
                        </article>
                    ))
                )}
            </div>
        </section>
    );
}