// Shared building blocks for the environment *around* the hologram —
// the volumetric projector cone and the drifting dust motes. Kept in
// render/ alongside hologramMaterial.ts since, like it, this is
// Three.js-level look code (a shader, a generated sprite texture) with
// no React in it; the JSX that mounts these lives in
// components/HologramProjection.tsx.

import * as THREE from "three";


// JARVIS's cyan accent, matching the model shader and the CSS tokens
export const ACCENT_HEX = "#35e7ff";

// Dimmer cyan for the grid's minor cells
export const GRID_DIM_HEX = "#1b5f6d";

// The projection volume: the projector "lens" sits at FLOOR_Y (where the
// original ProjectorBase ring was), the model is centered on the origin
// and fitted to roughly [-1, 1], so CEIL_Y caps the light cone and the
// mote column just above it.
export const FLOOR_Y = -1;
export const CEIL_Y = 1;


// Read once per component (cheap) rather than subscribed to — the viewer
// is a transient screen, so a mid-session OS setting change re-applying
// only on remount is an acceptable trade for not wiring a listener into
// every effect.
export function prefersReducedMotion(): boolean {
    return (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
}


const CONE_VERTEX_SHADER = `
varying vec3 vWorldPosition;
varying vec2 vUv;

void main() {
    vUv = uv;

    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CONE_FRAGMENT_SHADER = `
uniform vec3 color;
uniform float time;
uniform float lensY;
uniform float topY;
uniform float opacity;

varying vec3 vWorldPosition;
varying vec2 vUv;

float hash11(float n) {
    return fract(sin(n) * 43758.5453123);
}

void main() {
    // Bright at the lens, gone by the time the beam clears the model
    float t = clamp((vWorldPosition.y - lensY) / max(topY - lensY, 0.0001), 0.0, 1.0);
    float vertical = pow(1.0 - t, 1.8);

    // Faint vertical light shafts running around the cone wall
    float streak = sin(vUv.x * 62.0 + time * 0.7) * 0.5 + 0.5;
    streak = pow(streak, 3.0);

    // Coarser flecks drifting up the beam
    float drift = hash11(floor(vUv.x * 42.0) + floor((vUv.y - time * 0.15) * 28.0));
    drift = smoothstep(0.55, 1.0, drift);

    // Dim — a faint hint of a projection volume, not a visible beam
    float alpha = vertical * (0.045 + streak * 0.04 + drift * 0.05) * opacity;

    gl_FragColor = vec4(color, alpha);
}
`;


// Additive, depth-write-off cone shell. `lensY`/`topY` are set to
// FLOOR_Y / CEIL_Y by default; the caller can widen them if the cone
// geometry is taller than the projection volume.
export function createProjectorConeMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        uniforms: {
            color: { value: new THREE.Color(ACCENT_HEX) },
            time: { value: 0 },
            lensY: { value: FLOOR_Y },
            topY: { value: CEIL_Y + 0.3 },
            opacity: { value: 1 },
        },
        vertexShader: CONE_VERTEX_SHADER,
        fragmentShader: CONE_FRAGMENT_SHADER,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
}


// Soft round sprite for the dust motes — a hard-edged GL point would
// read as confetti; a radial-gradient alpha makes each mote a fuzzy
// speck of light instead. Cheap 64px canvas, generated once.
export function createMoteTexture(): THREE.Texture {
    const size = 64;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;

    const context = canvas.getContext("2d");

    if (context) {
        const gradient = context.createRadialGradient(
            size / 2,
            size / 2,
            0,
            size / 2,
            size / 2,
            size / 2,
        );

        gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
        gradient.addColorStop(0.35, "rgba(180, 240, 255, 0.55)");
        gradient.addColorStop(1, "rgba(180, 240, 255, 0)");

        context.fillStyle = gradient;
        context.fillRect(0, 0, size, size);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;

    return texture;
}
