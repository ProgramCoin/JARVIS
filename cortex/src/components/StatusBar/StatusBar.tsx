import type { CoreConnectionStatus } from "../../types/core";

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

export default function StatusBar({
    coreStatus,
    coreVersion,
}: StatusBarProps) {
    return (
        <header className="status-bar">
            <div className="status-bar__identity">
                <span
                    className="status-bar__mark"
                    aria-hidden="true"
                />

                <div>
                    <h1 className="status-bar__title">JARVIS</h1>

                    {coreVersion && (
                        <span className="status-bar__version">
                            CORE {coreVersion}
                        </span>
                    )}
                </div>
            </div>

            <div className="status-bar__metrics">
                <StatusMetric label="CPU" value="--%" />
                <StatusMetric label="GPU" value="--%" />
                <StatusMetric label="Memory" value="--%" />

                <StatusMetric
                    label="Core"
                    value={getCoreLabel(coreStatus)}
                    status={coreStatus}
                />
            </div>
        </header>
    );
}