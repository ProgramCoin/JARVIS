import type { ReactNode } from "react";

import { EnergyRing } from "./EnergyRing";
import { Glow } from "./Glow";
import { OrbitRing } from "./OrbitRing";
import { ParticleField } from "./ParticleField";
import { Sphere } from "./Sphere";

import "./reactor.css";


/* Visual states supported by the reactor */
export type ReactorState =
    | "idle"
    | "listening"
    | "thinking"
    | "executing"
    | "speaking"
    | "success"
    | "warning"
    | "error"
    | "offline";

interface ReactorProps {
    state?: ReactorState;
    label?: string;
    status?: string;
    footer?: ReactNode;
}


/* Main JARVIS reactor */
export function Reactor({
    state = "idle",
    label = "JARVIS",
    status = "Awaiting your command",
    footer,
}: ReactorProps) {
    return (
        <section
            className={`reactor-v2 reactor-v2--${state}`}
            data-reactor-state={state}
            aria-label={`JARVIS reactor status: ${status}`}
        >
            {/* Atmospheric glow behind the reactor */}
            <Glow />

            {/* Small particles surrounding the reactor */}
            <ParticleField />

            {/* Main visual assembly */}
            <div className="reactor-v2__assembly">
                {/* Outer tilted orbital path */}
                <OrbitRing />

                {/* Thin segmented energy ring */}
                <EnergyRing />

                {/* Central black glass sphere */}
                <Sphere label={label} />
            </div>

            {/* Current JARVIS status */}
            <div className="reactor-v2__status">
                <span className="reactor-v2__status-text">
                    {status}
                </span>

                <span
                    className="reactor-v2__status-indicator"
                    aria-hidden="true"
                />
            </div>

            {/* Optional clock or secondary content */}
            {footer && (
                <div className="reactor-v2__footer">
                    {footer}
                </div>
            )}
        </section>
    );
}