// Telemetry components
import TelemetryRow from "./TelemetryRow";


// Display system performance information
export default function TelemetryPanel() {
    return (
        <section
            className="telemetry-panel"
            aria-label="System telemetry"
        >
            <div className="telemetry-panel__header">
                <span className="telemetry-panel__eyebrow">
                    JARVIS
                </span>

                <h2 className="telemetry-panel__title">
                    System Telemetry
                </h2>
            </div>

            <div className="telemetry-panel__metrics">
                <TelemetryRow
                    label="CPU"
                    value="18%"
                    progress={18}
                />

                <TelemetryRow
                    label="Memory"
                    value="42%"
                    progress={42}
                />

                <TelemetryRow
                    label="GPU"
                    value="11%"
                    progress={11}
                />

                <TelemetryRow
                    label="Latency"
                    value="24 ms"
                />
            </div>
        </section>
    );
}