import {
    useMemo,
} from "react";

import type {
    CSSProperties,
} from "react";

import "./liquid-core.css";


// How energized the reactor's motion and glow should appear
export type LiquidCoreIntensity =
    | "calm"
    | "active"
    | "urgent";


interface LiquidCoreProps {
    intensity: LiquidCoreIntensity;

    // "R, G, B" triplet, e.g. "53, 231, 255"
    accent: string;
}


interface ReactorParticle {
    id: number;
    angle: number;
    radius: number;
    size: number;
    opacity: number;
    duration: number;
    delay: number;
}


// Raise this to add more particles inside the core
const PARTICLE_COUNT = 42;


// Create stable particle positions for one mounted reactor
function createParticles(): ReactorParticle[] {
    return Array.from(
        {
            length: PARTICLE_COUNT,
        },
        (_, index) => ({
            id: index,

            angle:
                Math.random() * 360,

            radius:
                18 +
                Math.random() * 42,

            size:
                0.8 +
                Math.random() * 2.2,

            opacity:
                0.22 +
                Math.random() * 0.62,

            duration:
                20 +
                Math.random() * 26,

            delay:
                Math.random() * -30,
        }),
    );
}


// Shared liquid-plasma reactor visual used by both the idle screen and
// Mission Control, so JARVIS presents the same core everywhere
export function LiquidCore({
    intensity,
    accent,
}: LiquidCoreProps) {
    const particles = useMemo(
        () => createParticles(),
        [],
    );

    const rootStyle = {
        "--reactor-accent": accent,
    } as CSSProperties;

    return (
        <div
            className={[
                "liquid-core",
                `liquid-core--${intensity}`,
            ].join(" ")}
            style={rootStyle}
        >
            {/* Wide, low-intensity atmospheric bloom */}
            <span
                className="liquid-core__ambient-glow"
                aria-hidden="true"
            />

            {/* Core disc — flat, no internal glow */}
            <svg
                className="liquid-core__halo"
                viewBox="0 0 300 300"
                aria-hidden="true"
            >
                <circle
                    className="liquid-core__glass-field"
                    cx="150"
                    cy="150"
                    r="84"
                    fill="rgba(0, 3, 6, 0.97)"
                />
            </svg>


            {/* Reactor particle chamber */}
            <span
                className="liquid-core__particle-field"
                aria-hidden="true"
            >
                {particles.map((particle) => {
                    const particleStyle = {
                        "--particle-angle":
                            `${particle.angle}deg`,

                        "--particle-radius":
                            `${particle.radius}px`,

                        "--particle-size":
                            `${particle.size}px`,

                        "--particle-opacity":
                            particle.opacity,

                        "--particle-duration":
                            `${particle.duration}s`,

                        "--particle-delay":
                            `${particle.delay}s`,
                    } as CSSProperties;


                    return (
                        <span
                            key={particle.id}
                            className="liquid-core__particle-orbit"
                            style={particleStyle}
                        >
                            <span className="liquid-core__particle" />
                        </span>
                    );
                })}
            </span>


            {/* Reactor identity */}
            <span className="liquid-core__label">
                JARVIS
            </span>
        </div>
    );
}
