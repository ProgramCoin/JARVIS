// Reactor components
import Reactor from "./Reactor";
import StatusDisplay from "./StatusDisplay";
import TelemetryPanel from "./TelemetryPanel";
import ServicesPanel from "./ServicesPanel";


// Component styles
import "./jarvis-core.css";


// Operational states supported by the JARVIS reactor
export type JarvisState =
    | "idle"
    | "listening"
    | "thinking"
    | "executing"
    | "speaking"
    | "error"
    | "offline";


// Props accepted by the JARVIS core
type JarvisCoreProps = {
    state?: JarvisState;
    message?: string;
};


// Display the central JARVIS reactor and operational state
export default function JarvisCore({
    state = "idle",
    message,
}: JarvisCoreProps) {
    return (
        <section
            className={`jarvis-core jarvis-core--${state}`}
            aria-label={`JARVIS core status: ${state}`}
        >
            <div className="jarvis-core__interface">
                <TelemetryPanel />

                <div className="jarvis-core__center">
                    <Reactor state={state} />

                    <StatusDisplay
                        state={state}
                        message={message}
                    />
                </div>

                <ServicesPanel />
            </div>
        </section>
    );
}