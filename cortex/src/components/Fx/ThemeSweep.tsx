import { useState } from "react";

import "./theme-sweep.css";


// A band of light that sweeps across the whole screen when switching
// between Jarvis and Ultron — silver/orange heading into Ultron, cyan
// heading back — so the theme change reads as a deliberate transition
// rather than an instant colour swap. Nothing renders on first load.
export function ThemeSweep({ isUltronActive }: { isUltronActive: boolean }) {
    const [tracked, setTracked] = useState(isUltronActive);
    const [sweep, setSweep] = useState<{ id: number; toUltron: boolean } | null>(
        null,
    );

    // Start a sweep when the mode flips — adjusted during render, so the
    // band appears in the same frame as the theme change it covers
    if (tracked !== isUltronActive) {
        setTracked(isUltronActive);
        setSweep({ id: (sweep?.id ?? 0) + 1, toUltron: isUltronActive });
    }

    if (!sweep) {
        return null;
    }

    return (
        <div
            key={sweep.id}
            className={[
                "theme-sweep",
                sweep.toUltron ? "theme-sweep--ultron" : "theme-sweep--jarvis",
            ].join(" ")}
            onAnimationEnd={() => setSweep(null)}
            aria-hidden="true"
        />
    );
}
