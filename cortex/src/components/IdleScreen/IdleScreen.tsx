import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

import { IdleReactor } from "./IdleReactor";

import "./idle-screen.css";


interface IdleScreenProps {
    onWake: () => void;

    // True once Mission Control has taken over — the screen fades out
    // in place rather than unmounting, so re-entering idle later never
    // restarts its reactor or clock from scratch
    isDismissed: boolean;
}


// Time before the idle screen begins dissolving into Mission Control.
// Kept short so the fade-out (idle-screen.css's --dismissed transition)
// overlaps the tail of the energize animation instead of only starting
// once it fully finishes — one continuous motion rather than two steps.
const WAKE_DURATION_MS = 900;


// How long the core keeps its energized wake-state look before easing
// down to its calm resting glow once Stand By returns to idle — the
// same transition treatment as waking, played in reverse.
const SETTLE_DURATION_MS = 900;


/* Format the idle-screen clock */
function formatTime(date: Date): string {
    return new Intl.DateTimeFormat(
        undefined,
        {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
        },
    ).format(date);
}


/* Format the idle-screen date */
function formatDate(date: Date): string {
    return new Intl.DateTimeFormat(
        undefined,
        {
            weekday: "long",
            month: "short",
            day: "numeric",
        },
    )
        .format(date)
        .toUpperCase();
}


/* Standalone cinematic idle interface */
export function IdleScreen({
    onWake,
    isDismissed,
}: IdleScreenProps) {
    const [currentTime, setCurrentTime] =
        useState(() => new Date());

    const [isWaking, setIsWaking] =
        useState(false);

    const wakeTimerRef =
        useRef<number | null>(null);


    // True for a brief moment after returning to idle, so the core
    // keeps its energized look instead of instantly dropping to a dim
    // resting state the moment Stand By is pressed
    const [isSettling, setIsSettling] =
        useState(false);

    const settleTimerRef =
        useRef<number | null>(null);


    // Track the previous dismissal so returning to idle can reset the
    // reactor to a calm resting look. By the time isDismissed goes back
    // to false, the wake timer that set it has always already fired, so
    // there is nothing left to cancel — only isWaking needs resetting.
    // (Adjusting state during render, rather than in an effect, avoids
    // an extra cascading render.)
    const [wasDismissed, setWasDismissed] =
        useState(isDismissed);

    if (isDismissed !== wasDismissed) {
        setWasDismissed(isDismissed);

        if (!isDismissed) {
            setIsWaking(false);
            setIsSettling(true);
        }
    }


    // Ease the core back down to its calm resting glow after a moment,
    // rather than holding the energized look forever
    useEffect(() => {
        if (!isSettling) {
            return;
        }

        settleTimerRef.current =
            window.setTimeout(() => {
                setIsSettling(false);
            }, SETTLE_DURATION_MS);

        return () => {
            if (settleTimerRef.current !== null) {
                window.clearTimeout(
                    settleTimerRef.current,
                );
            }
        };
    }, [isSettling]);


    /* Keep the clock current */
    useEffect(() => {
        const clockInterval =
            window.setInterval(() => {
                setCurrentTime(new Date());
            }, 1000);


        return () => {
            window.clearInterval(
                clockInterval,
            );
        };
    }, []);


    /* Clear an unfinished wake timer on unmount */
    useEffect(() => {
        return () => {
            if (
                wakeTimerRef.current !== null
            ) {
                window.clearTimeout(
                    wakeTimerRef.current,
                );
            }
        };
    }, []);


    /* Increase reactor energy before opening Mission Control */
    const beginWake = useCallback((): void => {
        if (isWaking) {
            return;
        }

        setIsWaking(true);

        wakeTimerRef.current =
            window.setTimeout(() => {
                onWake();
            }, WAKE_DURATION_MS);
    }, [
        isWaking,
        onWake,
    ]);


    /* Wake through Space or Enter. Guarded on isDismissed because this
       component never unmounts (see the class comment on
       IdleScreenProps) — without that guard, this listener stays live
       for the rest of the app's life and calls preventDefault() on
       every single Enter/Space press anywhere, forever, which
       silently breaks Enter/Space-key activation of every button in
       Mission Control once you've woken up once. */
    useEffect(() => {
        if (isDismissed) {
            return;
        }

        function handleKeyDown(
            event: KeyboardEvent,
        ): void {
            const target =
                event.target as HTMLElement | null;

            const isTyping =
                target?.tagName === "INPUT" ||
                target?.tagName === "TEXTAREA" ||
                target?.isContentEditable;

            if (isTyping) {
                return;
            }

            if (
                event.code === "Space" ||
                event.key === "Enter"
            ) {
                event.preventDefault();
                beginWake();
            }
        }


        window.addEventListener(
            "keydown",
            handleKeyDown,
        );


        return () => {
            window.removeEventListener(
                "keydown",
                handleKeyDown,
            );
        };
    }, [
        beginWake,
        isDismissed,
    ]);


    return (
        <main
            className={[
                "idle-screen",
                isWaking
                    ? "idle-screen--waking"
                    : "",
                isDismissed
                    ? "idle-screen--dismissed"
                    : "",
            ]
                .filter(Boolean)
                .join(" ")}
            aria-label="JARVIS idle interface"
            aria-hidden={isDismissed}
        >
            {/* Central idle composition */}
            <section className="idle-screen__cluster">
                <IdleReactor
                    isWaking={isWaking}
                    isSettling={isSettling}
                    onActivate={beginWake}
                />


                <div className="idle-clock">
                    <time
                        className="idle-clock__time"
                        dateTime={
                            currentTime.toISOString()
                        }
                    >
                        {formatTime(currentTime)}
                    </time>

                    <span
                        className="idle-clock__divider"
                        aria-hidden="true"
                    />

                    <span className="idle-clock__date">
                        {formatDate(currentTime)}
                    </span>
                </div>
            </section>


            <p className="idle-screen__hint">
                {isWaking
                    ? "INITIALIZING CORTEX"
                    : "PRESS ENTER OR SELECT CORE"}
            </p>
        </main>
    );
}