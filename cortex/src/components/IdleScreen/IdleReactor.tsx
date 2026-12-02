import { LiquidCore } from "../reactor/LiquidCore";


interface IdleReactorProps {
    isWaking: boolean;

    // True briefly after returning to idle, so the core keeps its
    // energized look instead of instantly dropping to calm
    isSettling: boolean;

    onActivate: () => void;
}


// Default JARVIS accent — the idle screen never shows any other state
const IDLE_ACCENT = "53, 231, 255";


/* Clickable wake control wrapping the shared liquid-plasma reactor */
export function IdleReactor({
    isWaking,
    isSettling,
    onActivate,
}: IdleReactorProps) {
    return (
        <button
            type="button"
            className={[
                "idle-reactor",
                isWaking
                    ? "idle-reactor--waking"
                    : "",
                isSettling
                    ? "idle-reactor--settling"
                    : "",
            ]
                .filter(Boolean)
                .join(" ")}
            onClick={onActivate}
            disabled={isWaking}
            aria-label={
                isWaking
                    ? "JARVIS is waking"
                    : "Wake JARVIS"
            }
        >
            <LiquidCore
                intensity={
                    isWaking || isSettling
                        ? "active"
                        : "calm"
                }
                accent={IDLE_ACCENT}
                showWave={false}
            />
        </button>
    );
}
