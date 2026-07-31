// React state and lifecycle utilities
import {
    useEffect,
    useState,
} from "react";


// Shared JARVIS telemetry types
import type {
    ContainerHealth,
    TelemetrySnapshot,
} from "../../types/core";


// Component styles
import "./telemetry-dashboard.css";


// Byte-size units used when formatting memory, disk, VRAM and network figures
const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];


// Format a raw byte count into a compact human-readable value
function formatBytes(
    value: number | null | undefined,
): string {
    if (value === null || value === undefined) {
        return "—";
    }

    let size = value;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
        size /= 1024;
        unitIndex += 1;
    }

    const decimals = unitIndex > 0 && size < 10 ? 1 : 0;

    return `${size.toFixed(decimals)} ${BYTE_UNITS[unitIndex]}`;
}


// Format a byte rate as a per-second transfer speed
function formatRate(
    value: number | null | undefined,
): string {
    return `${formatBytes(value)}/s`;
}


// Format a percentage reading, tolerating missing sensors
function formatPercent(
    value: number | null | undefined,
): string {
    if (value === null || value === undefined) {
        return "—";
    }

    return `${Math.round(value)}%`;
}


// Format a millisecond duration
function formatMs(
    value: number | null | undefined,
): string {
    if (value === null || value === undefined) {
        return "—";
    }

    return `${Math.round(value)} ms`;
}


// Format a latency trend as a signed percentage
function formatChange(
    value: number | null | undefined,
): string {
    if (value === null || value === undefined) {
        return "No trend yet";
    }

    const rounded = Math.round(value);

    return `${rounded > 0 ? "+" : ""}${rounded}%`;
}


// Format seconds of container uptime as a compact duration
function formatUptime(
    seconds: number | null | undefined,
): string {
    if (seconds === null || seconds === undefined) {
        return "—";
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


// Format an ISO timestamp as a local clock reading
function formatClock(
    timestamp: string | null | undefined,
): string {
    if (!timestamp) {
        return "—";
    }

    try {
        return new Date(timestamp).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });
    } catch {
        return "—";
    }
}


// Severity level driving a metric bar's fill color
function getMetricLevel(
    percent: number,
): "normal" | "warning" | "critical" {
    if (percent >= 90) {
        return "critical";
    }

    if (percent >= 70) {
        return "warning";
    }

    return "normal";
}


// One animated percentage readout with a filling bar
function MetricBar({
    label,
    value,
    detail,
}: {
    label: string;
    value: number | null;
    detail: string;
}) {
    const percent =
        value === null
            ? 0
            : Math.min(100, Math.max(0, value));

    const level = getMetricLevel(percent);

    return (
        <div className="telemetry-metric">
            <div className="telemetry-metric__header">
                <span className="telemetry-metric__label">{label}</span>
                <span className="telemetry-metric__value">
                    {formatPercent(value)}
                </span>
            </div>

            <div className="telemetry-metric__track">
                <div
                    className={`telemetry-metric__fill telemetry-metric__fill--${level}`}
                    style={{ width: `${percent}%` }}
                />
            </div>

            <span className="telemetry-metric__detail">{detail}</span>
        </div>
    );
}


// Health card for a single monitored Docker container
function ContainerCard({
    container,
}: {
    container: ContainerHealth;
}) {
    const isHealthy =
        container.found &&
        container.status === "running" &&
        (container.health === "healthy" || container.health === null);

    const stateLabel = !container.found
        ? "Not Found"
        : (container.health ?? container.status ?? "Unknown");

    return (
        <div
            className={[
                "telemetry-container",
                isHealthy
                    ? "telemetry-container--healthy"
                    : "telemetry-container--degraded",
            ].join(" ")}
        >
            <div className="telemetry-container__header">
                <span className="telemetry-container__name">
                    {container.name}
                </span>
                <span className="telemetry-container__state">
                    {stateLabel}
                </span>
            </div>

            <div className="telemetry-container__grid">
                <div className="telemetry-container__row">
                    <span className="telemetry-container__row-label">CPU</span>
                    <span className="telemetry-container__row-value">
                        {formatPercent(container.cpuPercent)}
                    </span>
                </div>

                <div className="telemetry-container__row">
                    <span className="telemetry-container__row-label">Memory</span>
                    <span className="telemetry-container__row-value">
                        {formatBytes(container.memoryUsedBytes)}
                    </span>
                </div>

                <div className="telemetry-container__row">
                    <span className="telemetry-container__row-label">Restarts</span>
                    <span className="telemetry-container__row-value">
                        {container.restartCount ?? "—"}
                    </span>
                </div>

                <div className="telemetry-container__row">
                    <span className="telemetry-container__row-label">Uptime</span>
                    <span className="telemetry-container__row-value">
                        {formatUptime(container.uptimeSeconds)}
                    </span>
                </div>
            </div>
        </div>
    );
}


// Fixed coordinate space each performance graph is drawn in — scaled to
// the card's actual size by the SVG's own viewBox/preserveAspectRatio
const GRAPH_WIDTH = 100;
const GRAPH_HEIGHT = 36;


// How many recent samples each performance graph keeps on screen —
// at the ~10s poll interval this covers about 5 minutes, similar in
// spirit to Task Manager's rolling Performance-tab graphs
const PERFORMANCE_HISTORY_LENGTH = 30;


// One resource's rolling sample history, tracked client-side since Core
// only ever reports the latest snapshot
type PerformanceSample = {
    cpuPercent: number;
    memoryPercent: number;
    diskPercent: number;
    gpuPercent: number | null;
    networkUploadBytesPerSec: number;
    networkDownloadBytesPerSec: number;
};


// Task-Manager-style live line graph for one resource's recent history
function PerformanceGraph({
    history,
    max,
    level,
}: {
    history: number[];
    max: number;
    level: "normal" | "warning" | "critical";
}) {
    // A single sample can't draw a line — repeat it so the graph still
    // reads as a flat trace at the current value instead of empty
    const values =
        history.length === 1
            ? [history[0], history[0]]
            : history;

    const points = values.map((value, index) => {
        const x =
            values.length > 1
                ? (index / (values.length - 1)) * GRAPH_WIDTH
                : GRAPH_WIDTH;

        const ratio =
            max > 0
                ? Math.min(1, Math.max(0, value / max))
                : 0;

        const y = GRAPH_HEIGHT - ratio * GRAPH_HEIGHT;

        return `${x.toFixed(2)},${y.toFixed(2)}`;
    });

    const linePoints = points.join(" ");

    const areaPoints =
        `0,${GRAPH_HEIGHT} ${linePoints} ${GRAPH_WIDTH},${GRAPH_HEIGHT}`;

    return (
        <svg
            className="performance-graph"
            viewBox={`0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`}
            preserveAspectRatio="none"
            aria-hidden="true"
        >
            <line
                className="performance-graph__gridline"
                x1="0"
                y1={GRAPH_HEIGHT * 0.25}
                x2={GRAPH_WIDTH}
                y2={GRAPH_HEIGHT * 0.25}
            />

            <line
                className="performance-graph__gridline"
                x1="0"
                y1={GRAPH_HEIGHT * 0.5}
                x2={GRAPH_WIDTH}
                y2={GRAPH_HEIGHT * 0.5}
            />

            <line
                className="performance-graph__gridline"
                x1="0"
                y1={GRAPH_HEIGHT * 0.75}
                x2={GRAPH_WIDTH}
                y2={GRAPH_HEIGHT * 0.75}
            />

            {points.length > 1 && (
                <>
                    <polygon
                        className={`performance-graph__area performance-graph__area--${level}`}
                        points={areaPoints}
                    />

                    <polyline
                        className={`performance-graph__line performance-graph__line--${level}`}
                        points={linePoints}
                    />
                </>
            )}
        </svg>
    );
}


// One Task-Manager-style resource row: label, current reading, live
// history graph and a supporting detail line
function PerformanceCard({
    label,
    displayValue,
    detail,
    history,
    max,
    level,
}: {
    label: string;
    displayValue: string;
    detail: string;
    history: number[];
    max: number;
    level: "normal" | "warning" | "critical";
}) {
    return (
        <div className="performance-card">
            <div className="performance-card__header">
                <span className="performance-card__label">{label}</span>
                <span className={`performance-card__value performance-card__value--${level}`}>
                    {displayValue}
                </span>
            </div>

            <PerformanceGraph
                history={history}
                max={max}
                level={level}
            />

            <span className="performance-card__detail">{detail}</span>
        </div>
    );
}


// Props accepted by the telemetry dashboard
type TelemetryDashboardProps = {
    telemetry: TelemetrySnapshot | null;
};


// Full animated system-health dashboard rendered inside Mission Control
export function TelemetryDashboard({
    telemetry,
}: TelemetryDashboardProps) {
    // Build a rolling client-side history out of each incoming snapshot,
    // since Core only ever reports the current instant
    const [history, setHistory] = useState<PerformanceSample[]>([]);

    useEffect(() => {
        if (!telemetry) {
            return;
        }

        setHistory((currentHistory) => {
            const nextHistory = [
                ...currentHistory,
                {
                    cpuPercent: telemetry.cpuPercent,
                    memoryPercent: telemetry.memoryPercent,
                    diskPercent: telemetry.diskPercent,
                    gpuPercent: telemetry.gpuPercent,
                    networkUploadBytesPerSec: telemetry.networkUploadBytesPerSec,
                    networkDownloadBytesPerSec: telemetry.networkDownloadBytesPerSec,
                },
            ];

            return nextHistory.length > PERFORMANCE_HISTORY_LENGTH
                ? nextHistory.slice(nextHistory.length - PERFORMANCE_HISTORY_LENGTH)
                : nextHistory;
        });
    }, [telemetry]);

    if (!telemetry) {
        return (
            <div className="telemetry-dashboard telemetry-dashboard--loading">
                <span className="telemetry-dashboard__loading-dot" aria-hidden="true" />
                <span className="telemetry-dashboard__loading-text">
                    Gathering system telemetry.
                </span>
            </div>
        );
    }

    const memoryDetail =
        `${formatBytes(telemetry.memoryUsedBytes)} of ${formatBytes(telemetry.memoryTotalBytes)}`;

    const diskDetail =
        `${formatBytes(telemetry.diskUsedBytes)} of ${formatBytes(telemetry.diskTotalBytes)}`;

    const gpuTemperatureDetail =
        telemetry.gpuTemperatureCelsius !== null
            ? `${Math.round(telemetry.gpuTemperatureCelsius)}°C`
            : "Temperature unavailable";

    const gpuVramPercent =
        telemetry.gpuMemoryUsedBytes !== null &&
            telemetry.gpuMemoryTotalBytes
            ? (telemetry.gpuMemoryUsedBytes / telemetry.gpuMemoryTotalBytes) * 100
            : null;

    const gpuVramDetail =
        telemetry.gpuMemoryUsedBytes !== null &&
            telemetry.gpuMemoryTotalBytes !== null
            ? `${formatBytes(telemetry.gpuMemoryUsedBytes)} of ${formatBytes(telemetry.gpuMemoryTotalBytes)} VRAM`
            : "VRAM unavailable";

    const latencyTrendClass =
        telemetry.llmLatency.changePercent === null
            ? ""
            : telemetry.llmLatency.changePercent > 0
                ? "telemetry-readout-row__value--warning"
                : "telemetry-readout-row__value--success";

    const cpuHistory = history.map((sample) => sample.cpuPercent);
    const memoryHistory = history.map((sample) => sample.memoryPercent);
    const diskHistory = history.map((sample) => sample.diskPercent);
    const gpuHistory = history.map((sample) => sample.gpuPercent ?? 0);

    const networkTotalHistory = history.map(
        (sample) =>
            sample.networkUploadBytesPerSec + sample.networkDownloadBytesPerSec,
    );

    // Keep a sensible floor so idle traffic still reads as a visible
    // trace near the bottom of the graph instead of a flat max-scale line
    const networkMax = Math.max(51_200, ...networkTotalHistory);

    const gpuLevel =
        telemetry.gpuPercent === null
            ? "normal"
            : getMetricLevel(telemetry.gpuPercent);

    return (
        <div className="telemetry-dashboard">
            <div className="telemetry-dashboard__header">
                <span className="telemetry-dashboard__title">
                    System Telemetry
                </span>

                <span className="telemetry-dashboard__updated">
                    <span
                        className="telemetry-dashboard__live-dot"
                        aria-hidden="true"
                    />
                    Updated {formatClock(telemetry.updatedAt)}
                </span>
            </div>

            <div className="telemetry-dashboard__grid">
                <section className="telemetry-panel">
                    <header className="telemetry-panel__header">
                        <span>Host Resources</span>
                    </header>

                    <div className="telemetry-panel__body">
                        <MetricBar
                            label="CPU"
                            value={telemetry.cpuPercent}
                            detail="Processor load"
                        />

                        <MetricBar
                            label="Memory"
                            value={telemetry.memoryPercent}
                            detail={memoryDetail}
                        />

                        <MetricBar
                            label="Disk"
                            value={telemetry.diskPercent}
                            detail={diskDetail}
                        />
                    </div>
                </section>

                <section className="telemetry-panel">
                    <header className="telemetry-panel__header">
                        <span>GPU</span>
                    </header>

                    <div className="telemetry-panel__body">
                        <MetricBar
                            label="Utilization"
                            value={telemetry.gpuPercent}
                            detail={gpuTemperatureDetail}
                        />

                        <MetricBar
                            label="VRAM"
                            value={gpuVramPercent}
                            detail={gpuVramDetail}
                        />
                    </div>
                </section>

                <section className="telemetry-panel">
                    <header className="telemetry-panel__header">
                        <span>Network</span>

                        <span
                            className={`telemetry-panel__status telemetry-panel__status--${telemetry.internetAvailable ? "online" : "offline"
                                }`}
                        >
                            {telemetry.internetAvailable === null
                                ? "Unknown"
                                : telemetry.internetAvailable
                                    ? "Online"
                                    : "Offline"}
                        </span>
                    </header>

                    <div className="telemetry-panel__body">
                        <div className="telemetry-readout-row">
                            <span className="telemetry-readout-row__label">Upload</span>
                            <span className="telemetry-readout-row__value">
                                {formatRate(telemetry.networkUploadBytesPerSec)}
                            </span>
                        </div>

                        <div className="telemetry-readout-row">
                            <span className="telemetry-readout-row__label">Download</span>
                            <span className="telemetry-readout-row__value">
                                {formatRate(telemetry.networkDownloadBytesPerSec)}
                            </span>
                        </div>

                        <div className="telemetry-readout-row">
                            <span className="telemetry-readout-row__label">Latency</span>
                            <span className="telemetry-readout-row__value">
                                {formatMs(telemetry.internetLatencyMs)}
                            </span>
                        </div>
                    </div>
                </section>

                <section className="telemetry-panel">
                    <header className="telemetry-panel__header">
                        <span>Response Latency</span>
                    </header>

                    <div className="telemetry-panel__body">
                        <div className="telemetry-readout-row">
                            <span className="telemetry-readout-row__label">Last</span>
                            <span className="telemetry-readout-row__value">
                                {formatMs(telemetry.llmLatency.lastMs)}
                            </span>
                        </div>

                        <div className="telemetry-readout-row">
                            <span className="telemetry-readout-row__label">Average</span>
                            <span className="telemetry-readout-row__value">
                                {formatMs(telemetry.llmLatency.averageMs)}
                            </span>
                        </div>

                        <div className="telemetry-readout-row">
                            <span className="telemetry-readout-row__label">Trend</span>
                            <span
                                className={`telemetry-readout-row__value ${latencyTrendClass}`}
                            >
                                {formatChange(telemetry.llmLatency.changePercent)}
                            </span>
                        </div>
                    </div>
                </section>

                <section className="telemetry-panel telemetry-panel--containers">
                    <header className="telemetry-panel__header">
                        <span>Containers</span>
                    </header>

                    <div className="telemetry-panel__body telemetry-panel__body--containers">
                        {telemetry.containers.map((container) => (
                            <ContainerCard
                                key={container.name}
                                container={container}
                            />
                        ))}
                    </div>
                </section>

                <section className="telemetry-panel telemetry-panel--performance">
                    <header className="telemetry-panel__header">
                        <span>Performance</span>
                    </header>

                    <div className="telemetry-panel__body telemetry-panel__body--performance">
                        <PerformanceCard
                            label="CPU"
                            displayValue={formatPercent(telemetry.cpuPercent)}
                            detail="Processor utilization"
                            history={cpuHistory}
                            max={100}
                            level={getMetricLevel(telemetry.cpuPercent)}
                        />

                        <PerformanceCard
                            label="Memory"
                            displayValue={formatPercent(telemetry.memoryPercent)}
                            detail={memoryDetail}
                            history={memoryHistory}
                            max={100}
                            level={getMetricLevel(telemetry.memoryPercent)}
                        />

                        <PerformanceCard
                            label="Disk"
                            displayValue={formatPercent(telemetry.diskPercent)}
                            detail={diskDetail}
                            history={diskHistory}
                            max={100}
                            level={getMetricLevel(telemetry.diskPercent)}
                        />

                        <PerformanceCard
                            label="GPU"
                            displayValue={formatPercent(telemetry.gpuPercent)}
                            detail={gpuTemperatureDetail}
                            history={gpuHistory}
                            max={100}
                            level={gpuLevel}
                        />

                        <PerformanceCard
                            label="Network"
                            displayValue={formatRate(
                                telemetry.networkUploadBytesPerSec +
                                telemetry.networkDownloadBytesPerSec,
                            )}
                            detail={`↓ ${formatRate(telemetry.networkDownloadBytesPerSec)}   ↑ ${formatRate(telemetry.networkUploadBytesPerSec)}`}
                            history={networkTotalHistory}
                            max={networkMax}
                            level="normal"
                        />
                    </div>
                </section>
            </div>
        </div>
    );
}
