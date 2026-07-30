// Supported service conditions
export type ServiceStatus =
    | "online"
    | "ready"
    | "standby"
    | "offline"
    | "error";


// Props accepted by each service row
type ServiceRowProps = {
    label: string;
    status: ServiceStatus;
};


// Display one JARVIS service and its current condition
export default function ServiceRow({
    label,
    status,
}: ServiceRowProps) {
    return (
        <div className="service-row">
            <div className="service-row__identity">
                <span
                    className={`
                        service-row__indicator
                        service-row__indicator--${status}
                    `}
                />

                <span className="service-row__label">
                    {label}
                </span>
            </div>

            <span
                className={`
                    service-row__status
                    service-row__status--${status}
                `}
            >
                {status}
            </span>
        </div>
    );
}