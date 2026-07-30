// Props accepted by the pulse ring
type PulseRingProps = {
    className?: string;
};


// Display an expanding energy pulse around the reactor
export default function PulseRing({
    className = "",
}: PulseRingProps) {
    return (
        <div className={`pulse-ring ${className}`}>
            <span className="pulse-ring__wave pulse-ring__wave--one" />
            <span className="pulse-ring__wave pulse-ring__wave--two" />
        </div>
    );
}