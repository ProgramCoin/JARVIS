interface SphereProps {
    label?: string;
}


/* Central black glass reactor sphere */
export function Sphere({
    label = "JARVIS",
}: SphereProps) {
    return (
        <div
            className="reactor-v2__sphere"
            aria-hidden="true"
        >
            {/* Glass reflection */}
            <span className="reactor-v2__sphere-reflection" />

            {/* Inner illuminated rim */}
            <span className="reactor-v2__sphere-rim" />

            {/* Reactor name */}
            <span className="reactor-v2__sphere-label">
                {label}
            </span>

            {/* Small center light */}
            <span className="reactor-v2__sphere-center" />
        </div>
    );
}