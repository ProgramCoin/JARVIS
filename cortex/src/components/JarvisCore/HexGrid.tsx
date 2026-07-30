// Display a holographic hexagonal grid behind the reactor
export default function HexGrid() {
    return (
        <div className="hex-grid">
            <div className="hex-grid__pattern" />
            <div className="hex-grid__fade" />
        </div>
    );
}