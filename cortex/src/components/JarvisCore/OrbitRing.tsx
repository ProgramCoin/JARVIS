// Props accepted by each orbit ring
type OrbitRingProps = {
    className?: string;
    segments: number;
};


// Display a circular reactor ring with evenly spaced energy markers
export default function OrbitRing({
    className = "",
    segments,
}: OrbitRingProps) {
    return (
        <div className={`orbit-ring ${className}`}>
            {Array.from({
                length: segments,
            }).map((_, index) => (
                <span
                    key={index}
                    className="orbit-ring__segment-wrapper"
                    style={{
                        transform:
                            `rotate(${(360 / segments) * index}deg)`,
                    }}
                >
                    <span className="orbit-ring__segment" />
                </span>
            ))}
        </div>
    );
}