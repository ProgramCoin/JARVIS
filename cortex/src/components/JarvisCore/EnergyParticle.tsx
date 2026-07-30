// Props accepted by an orbiting energy particle
type EnergyParticleProps = {
    orbit: "outer" | "middle" | "inner";
    delay?: number;
    size?: "large" | "small" | "micro";
    speed?: number;
};


// Display a glowing particle moving around a reactor orbit
export default function EnergyParticle({
    orbit,
    delay = 0,
    size = "large",
    speed,
}: EnergyParticleProps) {
    return (
        <div
            className={`
                energy-particle
                energy-particle--${orbit}
                energy-particle--${size}
            `}
            style={{
                animationDelay: `${delay}s`,
                animationDuration: speed
                    ? `${speed}s`
                    : undefined,
            }}
        >
            <span className="energy-particle__light" />
        </div>
    );
}