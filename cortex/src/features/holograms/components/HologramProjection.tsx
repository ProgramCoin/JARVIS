import { useEffect, useMemo, useRef } from "react";

import { useFrame } from "@react-three/fiber";
import { Grid } from "@react-three/drei";
import * as THREE from "three";

import {
    ACCENT_HEX,
    CEIL_Y,
    FLOOR_Y,
    GRID_DIM_HEX,
    createMoteTexture,
    createProjectorConeMaterial,
    prefersReducedMotion,
} from "../render/projectionEffects";


// The "projector" furniture around the model — everything that sells the
// image as a beam of light standing on a pad rather than a mesh floating
// in a void. Split out of HologramViewer so that file stays about
// loading and animating the generated model itself.


// Volumetric shaft of light rising from the projector lens. A single
// open cone shell, apex pointing down at the pad, shaded brightest at
// the base and fading out before it clears the model.
function ProjectorCone() {
    const material = useMemo(() => createProjectorConeMaterial(), []);
    const reducedMotion = useMemo(() => prefersReducedMotion(), []);

    useEffect(() => {
        return () => {
            material.dispose();
        };
    }, [material]);

    useFrame((_state, delta) => {
        if (!reducedMotion) {
            // eslint-disable-next-line react-hooks/immutability
            material.uniforms.time.value += delta;
        }
    });

    // Runs a touch past CEIL_Y so the cone mouth is already fully faded
    // by the time it reaches the top of the projection volume
    const height = CEIL_Y - FLOOR_Y + 0.4;

    return (
        <mesh rotation={[Math.PI, 0, 0]} position={[0, FLOOR_Y + height / 2, 0]}>
            <coneGeometry args={[1.15, height, 48, 1, true]} />
            <primitive object={material} attach="material" />
        </mesh>
    );
}


const MOTE_COUNT = 55;

// Deterministic pseudo-random in [0, 1) from an integer seed — keeps the
// mote field stable across renders without Math.random, which the
// react-hooks purity rule disallows during render (mirrors Waveform's
// deterministic-variation approach)
function seededUnit(seed: number): number {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
}

// Dust caught in the beam — points drifting slowly upward through the
// projection column, wrapping back to the floor at the top, with a
// small lateral sway so the column never looks like it's on rails.
function ParticleMotes() {
    const pointsRef = useRef<THREE.Points>(null);
    const reducedMotion = useMemo(() => prefersReducedMotion(), []);

    const { positions, baseX, baseZ, phase, speed } = useMemo(() => {
        const positions = new Float32Array(MOTE_COUNT * 3);
        const baseX = new Float32Array(MOTE_COUNT);
        const baseZ = new Float32Array(MOTE_COUNT);
        const phase = new Float32Array(MOTE_COUNT);
        const speed = new Float32Array(MOTE_COUNT);

        for (let i = 0; i < MOTE_COUNT; i += 1) {
            // sqrt keeps the disc of start points area-uniform rather
            // than bunched at the centre
            const radius = Math.sqrt(seededUnit(i * 5 + 0)) * 1.05;
            const angle = seededUnit(i * 5 + 1) * Math.PI * 2;
            const x = Math.cos(angle) * radius;
            const z = Math.sin(angle) * radius;

            positions[i * 3 + 0] = x;
            positions[i * 3 + 1] = THREE.MathUtils.lerp(
                FLOOR_Y,
                CEIL_Y,
                seededUnit(i * 5 + 2),
            );
            positions[i * 3 + 2] = z;

            baseX[i] = x;
            baseZ[i] = z;
            phase[i] = seededUnit(i * 5 + 3) * Math.PI * 2;
            speed[i] = 0.04 + seededUnit(i * 5 + 4) * 0.1;
        }

        return { positions, baseX, baseZ, phase, speed };
    }, []);

    const texture = useMemo(() => createMoteTexture(), []);

    useEffect(() => {
        return () => {
            texture.dispose();
        };
    }, [texture]);

    useFrame((_state, delta) => {
        const points = pointsRef.current;

        if (reducedMotion || !points) {
            return;
        }

        const attribute = points.geometry.getAttribute(
            "position",
        ) as THREE.BufferAttribute;
        const array = attribute.array as Float32Array;

        for (let i = 0; i < MOTE_COUNT; i += 1) {
            let y = array[i * 3 + 1] + speed[i] * delta;

            if (y > CEIL_Y) {
                y = FLOOR_Y;
            }

            // Sway is a function of height + per-mote phase, so it stays
            // bounded instead of accumulating into a random walk
            array[i * 3 + 0] = baseX[i] + Math.sin(y * 1.5 + phase[i]) * 0.04;
            array[i * 3 + 1] = y;
            array[i * 3 + 2] = baseZ[i] + Math.cos(y * 1.5 + phase[i]) * 0.04;
        }

        attribute.needsUpdate = true;
    });

    return (
        <points ref={pointsRef} frustumCulled={false}>
            <bufferGeometry>
                <bufferAttribute attach="attributes-position" args={[positions, 3]} />
            </bufferGeometry>
            <pointsMaterial
                map={texture}
                size={0.035}
                sizeAttenuation
                color={ACCENT_HEX}
                transparent
                opacity={0.4}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
            />
        </points>
    );
}


// The holo-deck floor: a fading cyan grid sitting at the base of the
// projection, minor cells dim and section lines in the accent colour.
function ScanGridFloor() {
    return (
        <Grid
            position={[0, FLOOR_Y, 0]}
            args={[8, 8]}
            cellSize={0.4}
            cellThickness={0.5}
            cellColor={GRID_DIM_HEX}
            sectionSize={1.6}
            sectionThickness={1}
            sectionColor={ACCENT_HEX}
            fadeDistance={8}
            fadeStrength={1.5}
            infiniteGrid
        />
    );
}


// The classic sci-fi "projector" cue — a softly pulsing ring right at
// the lens, in the same cyan accent as the model
function ProjectorRim() {
    const materialRef = useRef<THREE.MeshBasicMaterial>(null);
    const reducedMotion = useMemo(() => prefersReducedMotion(), []);

    useFrame(({ clock }) => {
        if (materialRef.current && !reducedMotion) {
            materialRef.current.opacity =
                0.35 + 0.15 * Math.sin(clock.elapsedTime * 2);
        }
    });

    return (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y, 0]}>
            <ringGeometry args={[0.95, 1.15, 64]} />
            <meshBasicMaterial
                ref={materialRef}
                color={ACCENT_HEX}
                transparent
                opacity={0.5}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
            />
        </mesh>
    );
}


// A soft pool of light on the projector pad, pulsing roughly in sync
// with the model shader's under-light — the "light" the model levitates
// over
function BaseGlow() {
    const materialRef = useRef<THREE.MeshBasicMaterial>(null);
    const texture = useMemo(() => createMoteTexture(), []);
    const reducedMotion = useMemo(() => prefersReducedMotion(), []);

    useEffect(() => () => texture.dispose(), [texture]);

    useFrame(({ clock }) => {
        if (materialRef.current && !reducedMotion) {
            materialRef.current.opacity =
                0.32 + 0.22 * Math.sin(clock.elapsedTime * 1.6);
        }
    });

    return (
        <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, FLOOR_Y + 0.002, 0]}
        >
            <planeGeometry args={[2.6, 2.6]} />
            <meshBasicMaterial
                ref={materialRef}
                map={texture}
                color={ACCENT_HEX}
                transparent
                opacity={0.4}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
            />
        </mesh>
    );
}


const SCAN_PERIOD_SECONDS = 3.4;

// A ring that expands out across the floor and fades, on a loop — the
// "active scan" read. Held invisible under reduced motion rather than
// frozen mid-expansion.
function ScanPulse() {
    const meshRef = useRef<THREE.Mesh>(null);
    const materialRef = useRef<THREE.MeshBasicMaterial>(null);
    const reducedMotion = useMemo(() => prefersReducedMotion(), []);

    useFrame(({ clock }) => {
        if (reducedMotion || !meshRef.current || !materialRef.current) {
            return;
        }

        const cycle =
            (clock.elapsedTime % SCAN_PERIOD_SECONDS) / SCAN_PERIOD_SECONDS;

        meshRef.current.scale.setScalar(0.3 + cycle * 2.1);
        materialRef.current.opacity = (1 - cycle) * 0.45;
    });

    return (
        <mesh
            ref={meshRef}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, FLOOR_Y + 0.004, 0]}
        >
            <ringGeometry args={[0.92, 1, 64]} />
            <meshBasicMaterial
                ref={materialRef}
                color={ACCENT_HEX}
                transparent
                opacity={0}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
            />
        </mesh>
    );
}


// Everything around the model, mounted as one group by HologramViewer
export function HologramProjection() {
    return (
        <group>
            <ProjectorCone />
            <ParticleMotes />
            <ScanGridFloor />
            <BaseGlow />
            <ProjectorRim />
            <ScanPulse />
        </group>
    );
}
