// JARVIS core state
import type {
    JarvisState,
} from "./JarvisCore";


// Props accepted by the reactor status display
type StatusDisplayProps = {
    state: JarvisState;
    message?: string;
};


// Human-readable labels for each operational state
const stateLabels: Record<JarvisState, string> = {
    idle: "Core Online",
    listening: "Listening",
    thinking: "Processing",
    executing: "Executing",
    speaking: "Responding",
    error: "System Alert",
    offline: "Core Offline",
};


// Display the current operational state beneath the reactor
export default function StatusDisplay({
    state,
    message,
}: StatusDisplayProps) {
    return (
        <div className="core-status">
            <span
                className="core-status__indicator"
                aria-hidden="true"
            />

            <span className="core-status__label">
                {stateLabels[state]}
            </span>

            <span className="core-status__state">
                {message || state.toUpperCase()}
            </span>
        </div>
    );
}