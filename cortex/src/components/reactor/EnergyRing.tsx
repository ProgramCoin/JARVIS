/* Primary segmented energy ring */
export function EnergyRing() {
    return (
        <div
            className="reactor-v2__energy-ring"
            aria-hidden="true"
        >
            <span className="reactor-v2__energy-ring-track" />
            <span className="reactor-v2__energy-ring-segments" />
            <span className="reactor-v2__energy-ring-highlight" />
        </div>
    );
}