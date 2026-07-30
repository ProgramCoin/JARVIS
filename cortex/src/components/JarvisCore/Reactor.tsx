// Reactor components
import EnergyParticle from "./EnergyParticle";
import OrbitRing from "./OrbitRing";
import PlasmaField from "./PlasmaField";
import PulseRing from "./PulseRing";
import ScanArc from "./ScanArc";
import HexGrid from "./HexGrid";


// JARVIS core state
import type {
    JarvisState,
} from "./JarvisCore";


// Props accepted by the reactor
type ReactorProps = {
    state: JarvisState;
};


// Particle configuration
const energyParticles = [
    { orbit: "outer", size: "large", delay: 0, speed: 6.8 },
    { orbit: "middle", size: "large", delay: -1.1, speed: 5.1 },
    { orbit: "inner", size: "large", delay: -0.6, speed: 3.5 },

    { orbit: "outer", size: "small", delay: -0.4, speed: 7.4 },
    { orbit: "outer", size: "small", delay: -1.3, speed: 6.1 },
    { orbit: "outer", size: "small", delay: -2.2, speed: 8.2 },

    { orbit: "middle", size: "small", delay: -0.8, speed: 4.6 },
    { orbit: "middle", size: "small", delay: -1.9, speed: 5.7 },
    { orbit: "middle", size: "small", delay: -3.1, speed: 4.2 },

    { orbit: "inner", size: "small", delay: -0.5, speed: 3.1 },
    { orbit: "inner", size: "small", delay: -1.7, speed: 3.8 },

    { orbit: "outer", size: "micro", delay: -0.2, speed: 7.1 },
    { orbit: "outer", size: "micro", delay: -0.7, speed: 8.7 },
    { orbit: "outer", size: "micro", delay: -1.2, speed: 6.6 },
    { orbit: "outer", size: "micro", delay: -1.8, speed: 9.2 },
    { orbit: "outer", size: "micro", delay: -2.5, speed: 7.8 },

    { orbit: "middle", size: "micro", delay: -0.3, speed: 5.4 },
    { orbit: "middle", size: "micro", delay: -1.0, speed: 4.9 },
    { orbit: "middle", size: "micro", delay: -1.8, speed: 6.2 },
    { orbit: "middle", size: "micro", delay: -2.7, speed: 5.8 },

    { orbit: "inner", size: "micro", delay: -0.4, speed: 3.3 },
    { orbit: "inner", size: "micro", delay: -1.1, speed: 4.1 },
    { orbit: "inner", size: "micro", delay: -2.0, speed: 3.6 },
] as const;


// Display the layered JARVIS energy reactor
export default function Reactor({
    state,
}: ReactorProps) {
    // Show orbital particles only during active processing states
    const showEnergyParticles =
        state === "thinking" ||
        state === "executing";

    return (
        <div
            className={`reactor reactor--${state}`}
            aria-hidden="true"
        >
            <HexGrid />
            <div className="reactor__ambient-glow" />

            <PulseRing
                className="reactor__pulse-ring"
            />

            <OrbitRing
                className="reactor__ring reactor__ring--outer"
                segments={12}
            />

            <OrbitRing
                className="reactor__ring reactor__ring--middle"
                segments={8}
            />

            <OrbitRing
                className="reactor__ring reactor__ring--inner"
                segments={6}
            />
            <ScanArc
                className="reactor__scan-arc"
            />


            {showEnergyParticles && (
                <div className="reactor__energy-particles">
                    {energyParticles.map((particle, index) => {
                        // Increase particle speed while executing
                        const particleSpeed =
                            state === "executing"
                                ? particle.speed * 0.55
                                : particle.speed;

                        return (
                            <EnergyParticle
                                key={
                                    `${particle.orbit}-${particle.size}-${index}`
                                }
                                orbit={particle.orbit}
                                size={particle.size}
                                delay={particle.delay}
                                speed={particleSpeed}
                            />
                        );
                    })}
                </div>
            )}

            <div className="reactor__core-shell">
                <PlasmaField />

                <div className="reactor__core">
                    <div className="reactor__core-light" />
                </div>
            </div>
        </div>
    );
}