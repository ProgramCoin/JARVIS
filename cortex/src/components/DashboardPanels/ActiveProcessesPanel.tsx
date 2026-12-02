import type { ContainerHealth, TelemetrySnapshot } from "../../types/core";

import "./dashboard-panels.css";
import { DecodeText } from "../Fx/DecodeText";


interface ActiveProcessesPanelProps {
    telemetry: TelemetrySnapshot | null;
    onOpenUltron: () => void;
}


function formatPercent(value: number | null | undefined): string {
    if (value === null || value === undefined) {
        return "--%";
    }

    return `${Math.round(value)}%`;
}


// Human-readable label for each monitored container — falls back to
// the raw container name for anything not explicitly named here
const CONTAINER_LABELS: Record<string, string> = {
    jarvis: "Core Service",
    "jarvis-llm": "Language Model",
};


function ProcessRow({ container }: { container: ContainerHealth }) {
    const isHealthy =
        container.found &&
        container.status === "running" &&
        (container.health === "healthy" || container.health === null);

    return (
        <div className="process-row">
            <span
                className={`process-row__dot process-row__dot--${isHealthy ? "healthy" : "degraded"}`}
                aria-hidden="true"
            />

            <span className="process-row__label">
                {CONTAINER_LABELS[container.name] ?? container.name}
            </span>

            <span className="process-row__leader" aria-hidden="true" />

            <span className="process-row__value">
                {formatPercent(container.cpuPercent)}
            </span>
        </div>
    );
}


export function ActiveProcessesPanel({ telemetry, onOpenUltron }: ActiveProcessesPanelProps) {
    return (
        <section className="hud-panel dashboard-panel">
            <header className="hud-panel__header">
                <span className="hud-panel__eyebrow">Runtime</span>
                <h2 className="hud-panel__title">
                    <DecodeText text="Active Processes" delayMs={380} replayOnAssemble />
                </h2>
            </header>

            <div className="dashboard-panel__body">
                {telemetry?.containers.map((container) => (
                    <ProcessRow key={container.name} container={container} />
                ))}

                <button
                    type="button"
                    className="process-row process-row--clickable"
                    onClick={onOpenUltron}
                >
                    <span className="process-row__dot process-row__dot--idle" aria-hidden="true" />
                    <span className="process-row__label">Ultron</span>
                    <span className="process-row__leader" aria-hidden="true" />
                    <span className="process-row__value">Open</span>
                </button>
            </div>
        </section>
    );
}
