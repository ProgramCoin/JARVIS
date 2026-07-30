/* Fixed particle positions keep rendering predictable */
const particles = [
    { x: 7, y: 34, size: 1.2, delay: -1.1, duration: 6.2 },
    { x: 13, y: 68, size: 1.8, delay: -3.4, duration: 7.4 },
    { x: 18, y: 18, size: 1.1, delay: -2.0, duration: 5.8 },
    { x: 23, y: 83, size: 1.4, delay: -4.8, duration: 8.0 },
    { x: 30, y: 11, size: 1.6, delay: -5.2, duration: 7.1 },
    { x: 34, y: 74, size: 1.1, delay: -1.8, duration: 5.5 },
    { x: 41, y: 22, size: 1.3, delay: -4.1, duration: 6.7 },
    { x: 47, y: 91, size: 1.7, delay: -3.0, duration: 8.2 },
    { x: 52, y: 7, size: 1.1, delay: -2.6, duration: 6.1 },
    { x: 59, y: 78, size: 1.4, delay: -5.7, duration: 7.8 },
    { x: 65, y: 18, size: 1.9, delay: -1.3, duration: 8.4 },
    { x: 71, y: 87, size: 1.1, delay: -4.5, duration: 5.9 },
    { x: 76, y: 31, size: 1.5, delay: -2.1, duration: 6.8 },
    { x: 82, y: 71, size: 1.2, delay: -5.0, duration: 7.2 },
    { x: 89, y: 23, size: 1.8, delay: -3.8, duration: 8.1 },
    { x: 94, y: 58, size: 1.2, delay: -1.6, duration: 6.4 },
    { x: 11, y: 51, size: 1.0, delay: -4.3, duration: 7.0 },
    { x: 27, y: 48, size: 1.3, delay: -2.8, duration: 6.3 },
    { x: 73, y: 51, size: 1.0, delay: -5.5, duration: 7.6 },
    { x: 86, y: 47, size: 1.4, delay: -3.2, duration: 6.6 },
];


/* Particle halo surrounding the reactor */
export function ParticleField() {
    return (
        <div
            className="reactor-v2__particles"
            aria-hidden="true"
        >
            {particles.map((particle, index) => (
                <span
                    className="reactor-v2__particle"
                    key={`${particle.x}-${particle.y}-${index}`}
                    style={{
                        left: `${particle.x}%`,
                        top: `${particle.y}%`,
                        width: `${particle.size}px`,
                        height: `${particle.size}px`,
                        animationDelay: `${particle.delay}s`,
                        animationDuration: `${particle.duration}s`,
                    }}
                />
            ))}
        </div>
    );
}