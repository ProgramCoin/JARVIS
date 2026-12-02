import type {
    CSSProperties,
} from "react";

import "./liquid-core.css";


// How energized the reactor should appear
export type LiquidCoreIntensity =
    | "calm"
    | "active"
    | "urgent";


interface LiquidCoreProps {
    intensity: LiquidCoreIntensity;

    // "R, G, B" triplet, e.g. "53, 231, 255"
    accent: string;

    // True while JARVIS is generating or speaking a response — drives
    // the sound-wave bars from a slow idle breath into an active
    // equalizer
    responding?: boolean;

    // Whether to draw the sound-wave bars under the wordmark at all.
    // The idle screen's core omits them (nothing is listening yet).
    showWave?: boolean;
}


// Dark chamber at the center, carrying the "JARVIS" wordmark
const HUB_RADIUS = 82;

// Sound-wave equalizer bars, sitting just under the wordmark inside the
// hub. Nine bars, each a rect scaled about its own centre in CSS.
const WAVE_BARS = 9;
const WAVE_BAR_WIDTH = 4;
const WAVE_BAR_HEIGHT = 30;
const WAVE_BAR_GAP = 8;
const WAVE_CENTER_Y = 191;


// The JARVIS reactor core — a dark chamber carrying the JARVIS wordmark,
// with a row of sound-wave bars beneath it that breathe slowly at rest
// and animate into an equalizer while JARVIS is responding.
export function LiquidCore({
    intensity,
    accent,
    responding = false,
    showWave = true,
}: LiquidCoreProps) {
    const rootStyle = {
        "--reactor-accent": accent,
    } as CSSProperties;

    const waveWidth = (WAVE_BARS - 1) * WAVE_BAR_GAP;
    const firstBarX = 150 - waveWidth / 2 - WAVE_BAR_WIDTH / 2;

    return (
        <div
            className={[
                "liquid-core",
                `liquid-core--${intensity}`,
                responding ? "liquid-core--responding" : "",
            ]
                .filter(Boolean)
                .join(" ")}
            style={rootStyle}
        >
            <svg
                className="liquid-core__halo"
                viewBox="0 0 300 300"
                aria-hidden="true"
            >
                <circle
                    className="liquid-core__hub"
                    cx="150"
                    cy="150"
                    r={HUB_RADIUS}
                />

                <text
                    className="liquid-core__wordmark"
                    x="150"
                    y="150"
                    textAnchor="middle"
                    dominantBaseline="middle"
                >
                    JARVIS
                </text>

                {showWave && (
                    <g className="liquid-core__wave">
                        {Array.from({ length: WAVE_BARS }, (_unused, index) => (
                            <rect
                                key={index}
                                className="liquid-core__wave-bar"
                                x={firstBarX + index * WAVE_BAR_GAP}
                                y={WAVE_CENTER_Y - WAVE_BAR_HEIGHT / 2}
                                width={WAVE_BAR_WIDTH}
                                height={WAVE_BAR_HEIGHT}
                                rx={WAVE_BAR_WIDTH / 2}
                            />
                        ))}
                    </g>
                )}
            </svg>
        </div>
    );
}
