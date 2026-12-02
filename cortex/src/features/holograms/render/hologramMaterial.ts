// The holographic material for a generated model.
//
// Goal: read as the real object standing in front of you, rendered on a
// transparent cyan display — not an energy projection. So it uses actual
// studio lighting (key + fill + spec) for form, a fresnel that makes
// faces see-through and the silhouette denser (like glass), and a
// facet/crease pass that pushes back against the smooth "blob" a density-
// field mesh comes out as. The only overtly holographic cues left are a
// very faint scanline, a barely-there flicker, and the boot-up sweep.

import * as THREE from "three";


const VERTEX_SHADER = `
varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
varying vec3 vObjectPosition;

void main() {
    vObjectPosition = position;

    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;

    // mat3(modelMatrix) is fine here — the model is only ever uniformly
    // scaled (fitToUnitBox). Zero if the mesh shipped without normals;
    // the fragment shader falls back on the geometric face normal.
    vWorldNormal = mat3(modelMatrix) * normal;

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const FRAGMENT_SHADER = `
uniform vec3 color;
uniform float time;
uniform float opacity;

// 0 -> 1 boot-up progress. Below 1, only the slice of the model beneath
// the rising sweep line is drawn.
uniform float materialize;

// World-space vertical extent of the fitted model, so the sweep is
// anchored to the model's real base/top.
uniform float yMin;
uniform float yMax;

varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
varying vec3 vObjectPosition;

void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPosition);

    float nLen = length(vWorldNormal);
    vec3 nrm = nLen > 1e-4 ? vWorldNormal / nLen : viewDir;

    // True geometric face normal from screen-space derivatives — mixing
    // the smooth normal heavily toward it turns a smooth density-field
    // mesh into readable hard facets.
    vec3 faceNrm = normalize(cross(dFdx(vWorldPosition), dFdy(vWorldPosition)));
    faceNrm *= sign(dot(faceNrm, nrm) + 1e-6);
    vec3 sN = normalize(mix(nrm, faceNrm, 0.82));

    // Crease: how fast the smooth normal turns across the screen — large
    // at corners / hard edges, ~0 on flat areas. Drawn as bright lines.
    float crease = pow(clamp(length(fwidth(nrm)) * 3.6, 0.0, 1.0), 0.6);

    // Glass: faces see-through, silhouette builds up
    float fresnel = pow(1.0 - abs(dot(viewDir, sN)), 2.6);
    // ...plus a crisp outline line right at the silhouette
    float rimLine = smoothstep(0.5, 0.78, fresnel);

    // --- studio lighting (fixed in world space, object turns under it) ---
    vec3 keyDir = normalize(vec3(0.55, 0.9, 0.65));
    vec3 fillDir = normalize(vec3(-0.6, 0.25, -0.7));
    vec3 backDir = normalize(vec3(-0.3, 0.5, 0.9));
    // Terminator kept soft-ish so more of the surface catches light
    float key = smoothstep(-0.35, 0.55, dot(sN, keyDir));
    float fill = dot(sN, fillDir) * 0.5 + 0.5;
    float back = pow(clamp(dot(sN, backDir), 0.0, 1.0), 2.0);
    float shade = key * 0.70 + fill * 0.30 + back * 0.35;

    // Pulsing under-light: the projector pad glowing up onto the object
    // while it levitates
    vec3 fromBelow = normalize(vec3(0.0, -1.0, 0.25));
    float underPulse = 0.6 + 0.4 * sin(time * 1.6);
    float under = clamp(dot(sN, fromBelow), 0.0, 1.0) * underPulse;

    vec3 halfVec = normalize(keyDir + viewDir);
    float spec = pow(clamp(dot(sN, halfVec), 0.0, 1.0), 40.0);
    vec3 backHalf = normalize(backDir + viewDir);
    spec += pow(clamp(dot(sN, backHalf), 0.0, 1.0), 60.0) * 0.6;

    // --- faint display cues -------------------------------------------
    float scanline = sin(vObjectPosition.y * 90.0 - time * 2.0) * 0.03 + 0.97;
    float flicker = 0.985 + 0.015 * sin(time * 12.0);

    // --- boot-up materialize sweep ---------------------------------
    float span = max(yMax - yMin, 0.0001);
    float heightT = clamp((vWorldPosition.y - yMin) / span, 0.0, 1.0);
    float done = step(1.0, materialize);
    float below = materialize * 1.08 - heightT;
    float reveal = max(smoothstep(-0.08, 0.05, below), done);
    float buildLine = smoothstep(0.04, 0.0, abs(below)) * (1.0 - done);

    // --- compose ---------------------------------------------------
    vec3 body = color * (0.55 + 0.85 * shade);                 // brighter base + key
    body += color * 0.18;                                      // soft ambient lift
    body += color * under * 1.0;                               // levitation underglow
    body += vec3(0.75, 0.96, 1.0) * spec * 1.9;                // glassy highlight
    body = mix(body, vec3(1.0), clamp(crease * 0.6 + rimLine * 0.45 + buildLine, 0.0, 1.0));

    float alpha = 0.24 + shade * 0.16 + fresnel * 0.42 + rimLine * 0.32
        + spec * 0.5 + crease * 0.38 + under * 0.1;
    alpha = alpha * opacity * scanline * flicker;
    alpha = alpha * reveal + buildLine * 0.7;

    gl_FragColor = vec4(body, clamp(alpha, 0.0, 1.0));
}
`;


// A fresh material per model — the `time` uniform is instance-owned.
// `yMin`/`yMax` default to the centered unit-box range and are
// overwritten with the fitted model's real bounds by the viewer.
export function createHologramMaterial(
    colorHex = "#35e7ff",
    opacity = 0.9,
): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        uniforms: {
            color: { value: new THREE.Color(colorHex) },
            time: { value: 0 },
            opacity: { value: opacity },
            materialize: { value: 0 },
            yMin: { value: -1 },
            yMax: { value: 1 },
        },
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.NormalBlending,
    });
}
