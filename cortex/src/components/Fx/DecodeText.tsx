import { useEffect, useRef, useState } from "react";

import {
    ASSEMBLE_EVENT,
    prefersReducedMotion,
} from "./motion";


const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+/<>=";

// Total time for the whole string to resolve, and how often the
// unresolved characters reshuffle
const DURATION_MS = 650;
const FRAME_MS = 40;


interface DecodeTextProps {
    text: string;
    className?: string;

    // Delay before decoding starts — lets a panel's frame draw first
    delayMs?: number;

    // Replay whenever the dashboard re-assembles (see useAssembleCycle)
    replayOnAssemble?: boolean;
}


function scramble(text: string, resolvedCount: number): string {
    let output = "";

    for (let index = 0; index < text.length; index += 1) {
        const char = text[index];

        if (index < resolvedCount || char === " ") {
            output += char;
        } else {
            output += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
    }

    return output;
}


// Text that flickers through random characters for a moment before
// settling left to right — on mount, whenever the text changes, and
// (optionally) each time the dashboard re-assembles. Screen readers get
// the real text throughout via aria-label.
export function DecodeText({
    text,
    className,
    delayMs = 0,
    replayOnAssemble = false,
}: DecodeTextProps) {
    const [display, setDisplay] = useState(text);
    const [runId, setRunId] = useState(0);
    const timerRef = useRef<number | null>(null);

    useEffect(() => {
        if (!replayOnAssemble) {
            return;
        }

        const replay = () => setRunId((id) => id + 1);

        window.addEventListener(ASSEMBLE_EVENT, replay);
        return () => window.removeEventListener(ASSEMBLE_EVENT, replay);
    }, [replayOnAssemble]);

    useEffect(() => {
        if (prefersReducedMotion() || !text) {
            const settle = window.setTimeout(() => setDisplay(text), 0);
            return () => window.clearTimeout(settle);
        }

        let started = 0;

        const tick = () => {
            started ||= performance.now();

            const progress = Math.min(
                1,
                (performance.now() - started) / DURATION_MS,
            );

            setDisplay(scramble(text, Math.floor(progress * text.length)));

            if (progress < 1) {
                timerRef.current = window.setTimeout(tick, FRAME_MS);
            }
        };

        timerRef.current = window.setTimeout(tick, delayMs);

        return () => {
            if (timerRef.current !== null) {
                window.clearTimeout(timerRef.current);
            }
        };
    }, [text, delayMs, runId]);

    return (
        <span className={className} aria-label={text}>
            <span aria-hidden="true">{display}</span>
        </span>
    );
}
