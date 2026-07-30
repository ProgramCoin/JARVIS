// Props accepted by each telemetry row
type TelemetryRowProps = {
    label: string;
    value: string;
    progress?: number;
};


// Display one system metric inside the telemetry panel
export default function TelemetryRow({
    label,
    value,
    progress,
}: TelemetryRowProps) {
    return (
        <div className="telemetry-row">
            <div className="telemetry-row__header">
                <span className="telemetry-row__label">
                    {label}
                </span>

                <span className="telemetry-row__value">
                    {value}
                </span>
            </div>

            {progress !== undefined && (
                <div className="telemetry-row__track">
                    <div
                        className="telemetry-row__fill"
                        style={{
                            width:
                                `${Math.min(
                                    Math.max(progress, 0),
                                    100,
                                )}%`,
                        }}
                    />
                </div>
            )}
        </div>
    );
}