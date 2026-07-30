// Props accepted by the scan arc
type ScanArcProps = {
    className?: string;
};


// Display a rotating scanning arc over the reactor
export default function ScanArc({
    className = "",
}: ScanArcProps) {
    return (
        <div className={`scan-arc ${className}`}>
            <div className="scan-arc__beam" />
        </div>
    );
}