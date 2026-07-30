import type {
    ReactNode,
} from "react";

import "./mission-control.css";


export type MissionControlMode =
    | "idle"
    | "feature";


type MissionControlProps = {
    mode: MissionControlMode;
    feature?: ReactNode;
    reactor: ReactNode;
    overlays?: ReactNode;
    controls?: ReactNode;
};


/* Main JARVIS visual operating environment */
export function MissionControl({
    mode,
    feature,
    reactor,
    overlays,
    controls,
}: MissionControlProps) {
    const isFeatureActive =
        mode === "feature";

    return (
        <section
            className={[
                "mission-control",
                isFeatureActive
                    ? "mission-control--feature-active"
                    : "mission-control--idle",
            ].join(" ")}
            data-mode={mode}
        >
            {/* Holographic projection atmosphere */}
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
                <div className="mission-control__reactor">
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