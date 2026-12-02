import type { CSSProperties } from "react";

import "./waveform.css";

interface WaveformProps {
    bars?: number;
    active?: boolean;
}


// Purely decorative static bar-equalizer — no backing audio/signal data
// exists anywhere in this app; used as HUD flavor for System Status and
// the Chat panel's "voice analysis" strip, matching the reference design.
export function Waveform({ bars = 24, active = true }: WaveformProps) {
    return (
        <div
            className={`waveform ${active ? "waveform--active" : "waveform--idle"}`}
            aria-hidden="true"
        >
            {Array.from({ length: bars }, (_, index) => (
                <span
                    key={index}
                    className="waveform__bar"
                    style={{
                        // Deterministic per-bar height variation (no Math.random,
                        // so server/client and re-renders stay stable)
                        "--waveform-bar-scale": 0.3 + ((index * 37) % 70) / 100,
                    } as CSSProperties}
                />
            ))}
        </div>
    );
}
