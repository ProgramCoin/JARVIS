// React component types
import type {
    ReactNode,
} from "react";


// Component styles
import "./cortex-workspace.css";
import ReactorMotion from "./ReactorMotion";


// Supported Cortex workspace layouts
export type CortexWorkspaceMode =
    | "idle"
    | "feature";


// Props accepted by the Cortex workspace
type CortexWorkspaceProps = {
    mode: CortexWorkspaceMode;
    feature: ReactNode;
    reactor: ReactNode;
    overlayLayer?: ReactNode;
    controls?: ReactNode;
};


// Manage the main feature, reactor, and overlay regions
export default function CortexWorkspace({
    mode,
    feature,
    reactor,
    overlayLayer,
    controls,
}: CortexWorkspaceProps) {
    const isFeatureActive =
        mode === "feature";

    return (
        <div
            className={[
                "cortex-workspace",
                isFeatureActive
                    ? "cortex-workspace--feature-active"
                    : "",
            ]
                .filter(Boolean)
                .join(" ")}
        >
            {/* Expandable application feature region */}
            <section
                className="cortex-workspace__feature-region"
                aria-hidden={!isFeatureActive}
            >
                {feature}
            </section>

            {/* Persistent JARVIS reactor region */}
            <section className="cortex-workspace__reactor-region">
                <div className="cortex-workspace__reactor">
                    <ReactorMotion docked={isFeatureActive}>
                        {reactor}
                    </ReactorMotion>
                </div>
            </section>

            {/* Contextual interface overlays */}
            {overlayLayer && (
                <div className="cortex-workspace__overlay-layer">
                    {overlayLayer}
                </div>
            )}

            {/* Temporary workspace controls */}
            {controls && (
                <div className="cortex-workspace__controls">
                    {controls}
                </div>
            )}
        </div>
    );
}