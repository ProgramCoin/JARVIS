// Configuration for particles drifting inside the reactor core
const plasmaParticles = [
    {
        x: 22,
        y: 34,
        size: 2,
        delay: -0.4,
        duration: 3.8,
    },
    {
        x: 68,
        y: 24,
        size: 1,
        delay: -1.2,
        duration: 4.6,
    },
    {
        x: 42,
        y: 72,
        size: 2,
        delay: -2.1,
        duration: 5.2,
    },
    {
        x: 76,
        y: 63,
        size: 1,
        delay: -0.8,
        duration: 4.1,
    },
    {
        x: 35,
        y: 48,
        size: 1,
        delay: -1.7,
        duration: 3.5,
    },
    {
        x: 56,
        y: 38,
        size: 2,
        delay: -2.6,
        duration: 4.9,
    },
    {
        x: 28,
        y: 66,
        size: 1,
        delay: -0.9,
        duration: 5.4,
    },
    {
        x: 62,
        y: 78,
        size: 1,
        delay: -1.4,
        duration: 4.3,
    },
    {
        x: 48,
        y: 18,
        size: 1,
        delay: -2.2,
        duration: 4.7,
    },
    {
        x: 81,
        y: 42,
        size: 2,
        delay: -1.1,
        duration: 5.1,
    },
    {
        x: 19,
        y: 56,
        size: 1,
        delay: -2.8,
        duration: 3.9,
    },
    {
        x: 51,
        y: 59,
        size: 1,
        delay: -0.6,
        duration: 4.5,
    },
] as const;


// Display drifting plasma particles inside the reactor core
export default function PlasmaField() {
    return (
        <div className="plasma-field">
            {plasmaParticles.map((particle, index) => (
                <span
                    key={`${particle.x}-${particle.y}-${index}`}
                    className="plasma-field__particle"
                    style={{
                        left: `${particle.x}%`,
                        top: `${particle.y}%`,
                        width: `${particle.size}px`,
                        height: `${particle.size}px`,
                        animationDelay:
                            `${particle.delay}s`,
                        animationDuration:
                            `${particle.duration}s`,
                    }}
                />
            ))}
        </div>
    );
}