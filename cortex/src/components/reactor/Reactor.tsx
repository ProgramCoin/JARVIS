import type { ReactNode } from "react";

import { LiquidCore } from "./LiquidCore";

import type {
    LiquidCoreIntensity,
} from "./LiquidCore";

import type { ReactorState } from "./types";

import "./reactor.css";


interface ReactorProps {
    state?: ReactorState;
    status?: string;
    footer?: ReactNode;
}


// Accent color per reactor state — "R, G, B" triplets consumed by LiquidCore
const STATE_ACCENT: Record<ReactorState, string> = {
    idle: "53, 231, 255",
    listening: "53, 231, 255",
    thinking: "53, 231, 255",
    executing: "53, 231, 255",
    speaking: "53, 231, 255",
    success: "92, 255, 197",
    warning: "255, 188, 77",
    error: "255, 80, 94",
    offline: "118, 132, 138",
};


// How energized the reactor should look for each JARVIS state. "idle"
// (awaiting a command while awake) stays "active" so the resting core
// matches the same energized look shown mid-wake, instead of settling
// into a dimmer, thinner-ringed appearance once the transition ends.
const STATE_INTENSITY: Record<ReactorState, LiquidCoreIntensity> = {
    idle: "active",
    offline: "calm",
    success: "calm",
    warning: "calm",
    listening: "active",
    thinking: "active",
    executing: "active",
    speaking: "active",
    error: "urgent",
};


/* Main JARVIS reactor — the same liquid-plasma core shown on the idle
   screen, colored and energized to reflect the current JARVIS state */
export function Reactor({
    state = "idle",
    status = "Awaiting your command",
    footer,
}: ReactorProps) {
    return (
        <section
            className={`reactor-v2 reactor-v2--${state}`}
            data-reactor-state={state}
            aria-label={`JARVIS reactor status: ${status}`}
        >
            <div className="reactor-v2__liquid-wrap">
                <LiquidCore
                    intensity={STATE_INTENSITY[state]}
                    accent={STATE_ACCENT[state]}
                />
            </div>

            {/* Status and footer anchor to the core's bottom edge rather
                than centering as a group with it, so the core itself
                always sits at the same point on screen regardless of
                what's rendered beneath it (matches the idle screen) */}
            <div className="reactor-v2__below">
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
            </div>
        </section>
    );
}
