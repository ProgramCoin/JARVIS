import { type CSSProperties, useEffect, useRef } from "react";

import { prefersReducedMotion } from "./motion";

import "./ambient.css";


// Overall state of the scene: normal, something needs attention (core
// offline, CPU pegged — shown as a faster pulse), or Ultron's page
export type AmbientMood = "calm" | "alert" | "ultron";


// The Jarvis backdrop stays blue in every state — "alert" only changes
// the glow's pulse speed (ambient.css), not its colour
const MOOD_RGB: Record<AmbientMood, string> = {
    calm: "53, 231, 255",
    alert: "53, 231, 255",
    ultron: "255, 140, 9",
};

const PARTICLE_COUNT = 70;
const FRAME_INTERVAL_MS = 1000 / 30;

// How far (px) the deepest background layer drifts with the mouse; the
// panels and core use smaller multiples of the same --parallax-x/y
const PARALLAX_SMOOTHING = 0.08;


type Particle = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    radius: number;
    phase: number;
    depth: number;
};


function createParticles(width: number, height: number): Particle[] {
    return Array.from({ length: PARTICLE_COUNT }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.12,
        vy: -0.04 - Math.random() * 0.1,
        radius: 0.6 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        depth: 0.4 + Math.random() * 0.6,
    }));
}


// Publishes the mouse position as --parallax-x / --parallax-y (each -1..1,
// eased) on <html>, so any layer can drift with it in pure CSS
function useParallax(enabled: boolean): void {
    useEffect(() => {
        const root = document.documentElement;

        if (!enabled || prefersReducedMotion()) {
            root.style.setProperty("--parallax-x", "0");
            root.style.setProperty("--parallax-y", "0");
            return;
        }

        let targetX = 0;
        let targetY = 0;
        let currentX = 0;
        let currentY = 0;
        let frame: number | null = null;

        const animate = () => {
            currentX += (targetX - currentX) * PARALLAX_SMOOTHING;
            currentY += (targetY - currentY) * PARALLAX_SMOOTHING;

            root.style.setProperty("--parallax-x", currentX.toFixed(4));
            root.style.setProperty("--parallax-y", currentY.toFixed(4));

            const settled =
                Math.abs(targetX - currentX) < 0.001 &&
                Math.abs(targetY - currentY) < 0.001;

            frame = settled ? null : requestAnimationFrame(animate);
        };

        const handleMove = (event: PointerEvent) => {
            targetX = (event.clientX / window.innerWidth) * 2 - 1;
            targetY = (event.clientY / window.innerHeight) * 2 - 1;

            frame ??= requestAnimationFrame(animate);
        };

        window.addEventListener("pointermove", handleMove, { passive: true });

        return () => {
            window.removeEventListener("pointermove", handleMove);

            if (frame !== null) {
                cancelAnimationFrame(frame);
            }
        };
    }, [enabled]);
}


// The living backdrop behind the whole shell: a slow drifting particle
// field on a canvas, a faint perspective grid, a scanline texture and a
// central glow — all tinted by `mood`, and drifting slightly with the
// mouse for depth. Purely decorative and pointer-transparent.
export function AmbientBackground({
    mood,
    active,
}: {
    mood: AmbientMood;

    // False while hidden behind the idle screen — stops the canvas loop
    active: boolean;
}) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const rgbRef = useRef(MOOD_RGB[mood]);

    useParallax(active);

    useEffect(() => {
        rgbRef.current = MOOD_RGB[mood];
    }, [mood]);

    useEffect(() => {
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");

        if (!canvas || !context || !active) {
            return;
        }

        let width = 0;
        let height = 0;
        let particles: Particle[] = [];
        let frame: number | null = null;
        let lastDraw = 0;

        const resize = () => {
            const ratio = Math.min(window.devicePixelRatio || 1, 2);

            width = canvas.clientWidth;
            height = canvas.clientHeight;
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
            particles = createParticles(width, height);
        };

        const draw = (now: number) => {
            context.clearRect(0, 0, width, height);

            const rgb = rgbRef.current;

            for (const particle of particles) {
                particle.x += particle.vx * particle.depth;
                particle.y += particle.vy * particle.depth;

                if (particle.y < -4) {
                    particle.y = height + 4;
                    particle.x = Math.random() * width;
                }

                if (particle.x < -4) particle.x = width + 4;
                if (particle.x > width + 4) particle.x = -4;

                const twinkle =
                    0.35 + 0.35 * Math.sin(now / 1400 + particle.phase);

                context.beginPath();
                context.arc(
                    particle.x,
                    particle.y,
                    particle.radius * particle.depth,
                    0,
                    Math.PI * 2,
                );
                context.fillStyle = `rgba(${rgb}, ${(twinkle * particle.depth).toFixed(3)})`;
                context.fill();
            }
        };

        const loop = (now: number) => {
            frame = requestAnimationFrame(loop);

            if (document.hidden || now - lastDraw < FRAME_INTERVAL_MS) {
                return;
            }

            lastDraw = now;
            draw(now);
        };

        resize();
        window.addEventListener("resize", resize);

        if (prefersReducedMotion()) {
            draw(0);
        } else {
            frame = requestAnimationFrame(loop);
        }

        return () => {
            window.removeEventListener("resize", resize);

            if (frame !== null) {
                cancelAnimationFrame(frame);
            }
        };
    }, [active]);

    return (
        <div
            className="ambient"
            data-mood={mood}
            style={{ "--ambient-rgb": MOOD_RGB[mood] } as CSSProperties}
            aria-hidden="true"
        >
            <div className="ambient__glow" />
            <div className="ambient__grid" />
            <canvas ref={canvasRef} className="ambient__particles" />
            <div className="ambient__scanlines" />
        </div>
    );
}
