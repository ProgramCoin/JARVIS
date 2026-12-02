import type { SystemStats, TelemetrySnapshot } from "../../types/core";

import { Waveform } from "./Waveform";

import "./dashboard-panels.css";
import type { ReactNode } from "react";
import { DecodeText } from "../Fx/DecodeText";
import { AnimatedNumber } from "../Fx/AnimatedNumber";


interface SystemStatusPanelProps {
    systemStats: SystemStats | null;
    telemetry: TelemetrySnapshot | null;

    // Opens the full System Telemetry Dashboard — this panel is a
    // condensed preview of the same data
    onOpenTelemetry: () => void;
}


function formatPercent(value: number | null | undefined): string {
    if (value === null || value === undefined) {
        return "--%";
    }

    return `${Math.round(value)}%`;
}


function formatTemperature(value: number | null | undefined): string {
    if (value === null || value === undefined) {
        return "--";
    }

    return `${Math.round(value)}°C`;
}


// Mirrors TelemetryDashboard.tsx's own formatUptime for a consistent
// duration style across both panels
function formatUptime(seconds: number | null | undefined): string {
    if (seconds === null || seconds === undefined) {
        return "--";
    }

    const totalMinutes = Math.floor(seconds / 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }

    if (totalMinutes > 0) {
        return `${totalMinutes}m`;
    }

    return `${Math.floor(seconds)}s`;
}


function StatRow({ label, value, percent }: { label: string; value: ReactNode; percent?: number | null }) {
    return (
        <div className="stat-row">
            <span className="stat-row__label">{label}</span>

            <span className="stat-row__track">
                <span
                    className="stat-row__fill"
                    style={{ width: `${Math.min(100, Math.max(0, percent ?? 0))}%` }}
                />
            </span>

            <span className="stat-row__value">{value}</span>
        </div>
    );
}


export function SystemStatusPanel({ systemStats, telemetry, onOpenTelemetry }: SystemStatusPanelProps) {
    const jarvisUptimeSeconds = telemetry?.containers.find(
        (container) => container.name === "jarvis",
    )?.uptimeSeconds;

    return (
        <button
            type="button"
            className="hud-panel dashboard-panel hud-panel--clickable"
            onClick={onOpenTelemetry}
            aria-label="Open System Telemetry"
        >
            <header className="hud-panel__header">
                <span className="hud-panel__eyebrow">Diagnostics</span>
                <span className="hud-panel__title">
                    <DecodeText text="System Status" delayMs={380} replayOnAssemble />
                </span>
            </header>

            <div className="dashboard-panel__body">
                <Waveform />

                <StatRow label="CPU" value={<AnimatedNumber value={systemStats?.cpuPercent} format={formatPercent} />} percent={systemStats?.cpuPercent} />
                <StatRow label="RAM" value={<AnimatedNumber value={systemStats?.memoryPercent} format={formatPercent} />} percent={systemStats?.memoryPercent} />
                <StatRow label="GPU 0" value={<AnimatedNumber value={systemStats?.gpu0Percent} format={formatPercent} />} percent={systemStats?.gpu0Percent} />
                <StatRow label="GPU 1" value={<AnimatedNumber value={systemStats?.gpuPercent} format={formatPercent} />} percent={systemStats?.gpuPercent} />
                <StatRow label="GPU Temp" value={<AnimatedNumber value={telemetry?.gpuTemperatureCelsius} format={formatTemperature} />} />
                <StatRow label="JARVIS Uptime" value={formatUptime(jarvisUptimeSeconds)} />
            </div>
        </button>
    );
}
