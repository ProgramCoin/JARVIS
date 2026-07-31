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
};


// Main JARVIS visual operating environment
export function MissionControl({
    mode,
    feature,
    reactor,
    overlays,
    controls,
    compactReactor = false,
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
            ]
                .filter(Boolean)
                .join(" ")}
            data-mode={mode}
        >
            {/* Ambient interface lighting */}
            <div
                className="mission-control__atmosphere"
                aria-hidden="true"
            >
                <span className="mission-control__ambient-glow" />
                <span className="mission-control__ambient-ring" />
            </div>

            {/* Holographic feature projection */}
            <div
                className="mission-control__projection"
                aria-hidden="true"
            >
                <span className="mission-control__projection-grid" />
                <span className="mission-control__projection-glow" />
                <span className="mission-control__projection-scan" />
            </div>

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