import { useEffect, useRef, useState } from "react";

import { prefersReducedMotion } from "./motion";


const DURATION_MS = 600;


interface AnimatedNumberProps {
    value: number | null | undefined;

    // Turns the (tweening) number into display text, e.g. "37%"
    format: (value: number | null | undefined) => string;

    className?: string;
}


function easeOutCubic(t: number): number {
    return 1 - (1 - t) ** 3;
}


// A live value that counts smoothly to each new reading instead of
// jumping. Null/undefined (no reading yet) passes straight through to
// `format` so placeholders like "--%" still show.
export function AnimatedNumber({
    value,
    format,
    className,
}: AnimatedNumberProps) {
    const [shown, setShown] = useState<number | null | undefined>(value);
    const shownRef = useRef(shown);
    const frameRef = useRef<number | null>(null);

    useEffect(() => {
        const from = shownRef.current;

        const finish = (next: number | null | undefined) => {
            shownRef.current = next;
            setShown(next);
        };

        if (
            value === null ||
            value === undefined ||
            from === null ||
            from === undefined ||
            prefersReducedMotion()
        ) {
            frameRef.current = requestAnimationFrame(() => finish(value));
            return () => {
                if (frameRef.current !== null) {
                    cancelAnimationFrame(frameRef.current);
                }
            };
        }

        const target = value;
        const startedAt = performance.now();

        const step = (now: number) => {
            const t = Math.min(1, (now - startedAt) / DURATION_MS);

            finish(from + (target - from) * easeOutCubic(t));

            if (t < 1) {
                frameRef.current = requestAnimationFrame(step);
            }
        };

        frameRef.current = requestAnimationFrame(step);

        return () => {
            if (frameRef.current !== null) {
                cancelAnimationFrame(frameRef.current);
            }
        };
    }, [value]);

    return <span className={className}>{format(shown)}</span>;
}
