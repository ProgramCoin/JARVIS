/* Slow orbital ring surrounding the core */
export function OrbitRing() {
    return (
        <div
            className="reactor-v2__orbit"
            aria-hidden="true"
        >
            {/* Thin elliptical orbit path */}
            <span className="reactor-v2__orbit-path" />

            {/* Orbiting energy point */}
            <span className="reactor-v2__orbit-runner">
                <span className="reactor-v2__orbit-point" />
            </span>
        </div>
    );
}