// React types
import type {
    ReactNode,
} from "react";


// Component styles
import "./mission-control.css";


// Visual modes supported by Mission Control
export type MissionControlMode =
    | "awake"
    | "feature";


// Props accepted by Mission Control
type MissionControlProps = {
    mode: MissionControlMode;
    feature?: ReactNode;
    reactor: ReactNode;
    overlays?: ReactNode;
    controls?: ReactNode;

    // Docks the reactor into a smaller, higher position so it clears
    // full-width panel content (e.g. the telemetry dashboard's
    // Containers/Recent Activity panels) instead of overlapping it
    compactReactor?: boolean;

    // Moves the reactor below the feature content instead of docking it
    // aside — for features whose content spans the full width AND needs
    // the full height (e.g. Ultron's library/detail views), where an
    // aside-docked reactor would still overlap the right edge
    reactorBelow?: boolean;

    // True while Ultron is the active feature. mission-control.css
    // normally leaves .mission-control transparent so the feature
    // surface's small inset margin blends into the dark shell behind
    // it — Ultron's own page is silver, not dark, so that same margin
    // would otherwise show up as a visible dark frame around it.
    isUltronActive?: boolean;
};


// Main JARVIS visual operating environment
export function MissionControl({
    mode,
    feature,
    reactor,
    overlays,
    controls,
    compactReactor = false,
    reactorBelow = false,
    isUltronActive = false,
}: MissionControlProps) {
    const isFeatureActive =
        mode === "feature";


    return (
        <section
            className={[
                "mission-control",
                `mission-control--${mode}`,
                isFeatureActive
                    ? "mission-control--feature-active"
                    : "",
                isFeatureActive && compactReactor
                    ? "mission-control--reactor-compact"
                    : "",
                isFeatureActive && reactorBelow
                    ? "mission-control--reactor-below"
                    : "",
            ]
                .filter(Boolean)
                .join(" ")}
            data-mode={mode}
            data-ultron-active={isUltronActive}
        >
            {/* Background feature layer */}
            <div
                className="mission-control__feature"
                aria-hidden={!isFeatureActive}
            >
                <div className="mission-control__feature-surface">
                    {feature}
                </div>
            </div>

            {/* Persistent reactor layer */}
            <div className="mission-control__reactor-layer">
                <div
                    className="mission-control__reactor"
                    aria-label="JARVIS reactor"
                >
                    {reactor}
                </div>
            </div>

            {/* Contextual overlays */}
            {overlays && (
                <div className="mission-control__overlay-layer">
                    {overlays}
                </div>
            )}

            {/* Temporary interface controls */}
            {controls && (
                <div className="mission-control__controls">
                    {controls}
                </div>
            )}
        </section>
    );
}