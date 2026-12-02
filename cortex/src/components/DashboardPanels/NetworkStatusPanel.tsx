import { MiniMap } from "../MiniMap/MiniMap";
import type { TelemetrySnapshot } from "../../types/core";

import "./dashboard-panels.css";
import { DecodeText } from "../Fx/DecodeText";


interface NetworkStatusPanelProps {
    telemetry: TelemetrySnapshot | null;
    onOpenMap: () => void;
}


function formatLatency(value: number | null | undefined): string {
    if (value === null || value === undefined) {
        return "--";
    }

    return `${Math.round(value)} ms`;
}


export function NetworkStatusPanel({ telemetry, onOpenMap }: NetworkStatusPanelProps) {
    const isConnected = telemetry?.internetAvailable ?? null;

    return (
        <section className="hud-panel dashboard-panel">
            <header className="hud-panel__header">
                <span className="hud-panel__eyebrow">Connectivity</span>
                <h2 className="hud-panel__title">
                    <DecodeText text="Network Status" delayMs={380} replayOnAssemble />
                </h2>
            </header>

            <div className="dashboard-panel__body">
                <div className="network-status__map">
                    <MiniMap onOpenMap={onOpenMap} />
                </div>

                <div className="network-status__strip">
                    <span
                        className={`network-status__dot network-status__dot--${isConnected === null ? "unknown" : isConnected ? "online" : "offline"}`}
                        aria-hidden="true"
                    />

                    <span className="network-status__label">
                        {isConnected === null ? "Unknown" : isConnected ? "Connected" : "Offline"}
                    </span>

                    <span className="network-status__latency">
                        {formatLatency(telemetry?.internetLatencyMs)}
                    </span>
                </div>

                {telemetry?.networkAdapterName && (
                    <span className="network-status__adapter">
                        {telemetry.networkAdapterName}
                    </span>
                )}
            </div>
        </section>
    );
}
