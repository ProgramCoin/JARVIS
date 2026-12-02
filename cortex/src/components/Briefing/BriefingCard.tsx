import type { Briefing } from "../../services/personalApi";
import { DecodeText } from "../Fx/DecodeText";

import "./briefing.css";


// The morning briefing as a card at the top of the screen, alongside
// JARVIS reading it aloud: weather, what finished overnight, today's
// reminders and a few headlines. Dismissed with the close button.
export function BriefingCard({
    briefing,
    isLoading,
    onClose,
}: {
    briefing: Briefing | null;
    isLoading: boolean;
    onClose: () => void;
}) {
    if (!briefing && !isLoading) {
        return null;
    }

    return (
        <section className="briefing-card hud-panel" aria-label="Briefing" aria-live="polite">
            <header className="hud-panel__header briefing-card__header">
                <div>
                    <span className="hud-panel__eyebrow">
                        {new Date().toLocaleDateString([], {
                            weekday: "long",
                            month: "long",
                            day: "numeric",
                        })}
                    </span>
                    <h2 className="hud-panel__title">
                        <DecodeText text="Briefing" />
                    </h2>
                </div>

                <button
                    type="button"
                    className="briefing-card__close"
                    onClick={onClose}
                    aria-label="Close briefing"
                >
                    ×
                </button>
            </header>

            {isLoading || !briefing ? (
                <p className="briefing-card__loading">Gathering your briefing…</p>
            ) : (
                <div className="briefing-card__body">
                    {briefing.weather && (
                        <div className="briefing-card__weather">
                            <strong>
                                {Math.round(briefing.weather.temperature_f ?? 0)}°F
                            </strong>
                            <span>
                                {briefing.weather.condition} · H{" "}
                                {Math.round(briefing.weather.high_f_today ?? 0)}° L{" "}
                                {Math.round(briefing.weather.low_f_today ?? 0)}° ·{" "}
                                {briefing.weather.location}
                            </span>
                        </div>
                    )}

                    {briefing.overnight.length > 0 && (
                        <div className="briefing-card__section">
                            <span className="hud-panel__eyebrow">Overnight</span>
                            <ul>
                                {briefing.overnight.map((item) => (
                                    <li key={item}>{item}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {briefing.reminders.length > 0 && (
                        <div className="briefing-card__section">
                            <span className="hud-panel__eyebrow">Today</span>
                            <ul>
                                {briefing.reminders.map((item) => (
                                    <li key={item}>{item}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {briefing.headlines.length > 0 && (
                        <div className="briefing-card__section">
                            <span className="hud-panel__eyebrow">
                                Headlines{briefing.location ? ` · ${briefing.location}` : ""}
                            </span>
                            <ul>
                                {briefing.headlines.map((headline) => (
                                    <li key={headline.title}>
                                        {headline.url ? (
                                            <a href={headline.url} target="_blank" rel="noreferrer">
                                                {headline.title}
                                            </a>
                                        ) : (
                                            headline.title
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {!briefing.weather &&
                        briefing.overnight.length === 0 &&
                        briefing.reminders.length === 0 &&
                        briefing.headlines.length === 0 && (
                            <p className="briefing-card__loading">
                                Nothing to report yet. Save a place as Home on the map
                                for weather and local headlines.
                            </p>
                        )}
                </div>
            )}
        </section>
    );
}
