// Service panel components
import ServiceRow from "./ServiceRow";


// Display the current state of JARVIS subsystems
export default function ServicesPanel() {
    return (
        <section
            className="services-panel"
            aria-label="Active services"
        >
            <div className="services-panel__header">
                <span className="services-panel__eyebrow">
                    Cortex
                </span>

                <h2 className="services-panel__title">
                    Active Services
                </h2>
            </div>

            <div className="services-panel__services">
                <ServiceRow
                    label="Language Model"
                    status="online"
                />

                <ServiceRow
                    label="Voice Interface"
                    status="ready"
                />

                <ServiceRow
                    label="Network"
                    status="online"
                />

                <ServiceRow
                    label="Email"
                    status="standby"
                />

                <ServiceRow
                    label="Calendar"
                    status="standby"
                />
            </div>
        </section>
    );
}