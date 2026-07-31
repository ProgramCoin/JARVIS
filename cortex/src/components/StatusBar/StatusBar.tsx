import type { CoreConnectionStatus, SystemStats } from "../../types/core";

type StatusMetricProps = {
    label: string;
    value: string;
    status?: CoreConnectionStatus;
};

function StatusMetric({
    label,
    value,
    status,
}: StatusMetricProps) {
    const classNames = ["status-metric__value"];

    if (status) {
        classNames.push(`status-metric__value--${status}`);
    }

    return (
        <div className="status-metric">
            <span className="status-metric__label">{label}</span>
            <span className={classNames.join(" ")}>{value}</span>
        </div>
    );
}

type StatusBarProps = {
    coreStatus: CoreConnectionStatus;
    coreVersion?: string;
    systemStats: SystemStats | null;
    isTelemetryOpen: boolean;
    onToggleTelemetry: () => void;
};

function getCoreLabel(status: CoreConnectionStatus): string {
    switch (status) {
        case "online":
            return "Online";

        case "offline":
            return "Offline";

        case "checking":
            return "Checking";
    }
}

function formatPercent(value: number | null | undefined): string {
    if (value === null || value === undefined) {
        return "--%";
    }

    return `${Math.round(value)}%`;
}

export default function StatusBar({
    coreStatus,
    systemStats,
    isTelemetryOpen,
    onToggleTelemetry,
}: StatusBarProps) {
    return (
        <header className="status-bar">
            <button
                type="button"
                className={[
                    "status-bar__metrics",
                    isTelemetryOpen ? "status-bar__metrics--open" : "",
                ]
                    .filter(Boolean)
                    .join(" ")}
                onClick={onToggleTelemetry}
                aria-pressed={isTelemetryOpen}
                aria-label={
                    isTelemetryOpen
                        ? "Close system telemetry"
                        : "Open system telemetry"
                }
            >
                <StatusMetric
                    label="CPU"
                    value={formatPercent(systemStats?.cpuPercent)}
                />

                <StatusMetric
                    label="GPU"
                    value={formatPercent(systemStats?.gpuPercent)}
                />

                <StatusMetric
                    label="Memory"
                    value={formatPercent(systemStats?.memoryPercent)}
                />

                <StatusMetric
                    label="Core"
                    value={getCoreLabel(coreStatus)}
                    status={coreStatus}
                />
            </button>
        </header>
    );
}
