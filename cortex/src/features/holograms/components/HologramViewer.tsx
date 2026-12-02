import { Suspense, useEffect, useMemo, useRef } from "react";

import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";

import { HologramProjection } from "./HologramProjection";

import { createHologramMaterial } from "../render/hologramMaterial";
import { ACCENT_HEX, prefersReducedMotion } from "../render/projectionEffects";
import { getModelUrl } from "../services/hologramsApi";

import "../holograms.css";


interface HologramViewerProps {
    hologramId: string;
}


// How long the boot-up sweep takes to build the model from the floor up
const BOOT_DURATION_SECONDS = 1.7;


// Generated models arrive at whatever scale/origin TRELLIS.2 happened to
// output — centers the model on its own bounding box and scales it to a
// consistent size so every hologram displays the same regardless of the
// source mesh's raw dimensions. Returns the fitted model's world-space
// vertical extent so the shader's materialize sweep can anchor to the
// real base and top rather than an assumed [-1, 1].
function fitToUnitBox(
    object: THREE.Object3D,
    targetSize = 2,
): { yMin: number; yMax: number } {
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    const largestDimension = Math.max(size.x, size.y, size.z) || 1;
    const scale = targetSize / largestDimension;

    object.position.sub(center.multiplyScalar(scale));
    object.scale.setScalar(scale);
    object.updateMatrixWorld(true);

    const fittedBox = new THREE.Box3().setFromObject(object);

    return { yMin: fittedBox.min.y, yMax: fittedBox.max.y };
}


function HologramModel({ url }: { url: string }) {
    const { scene } = useGLTF(url);
    const groupRef = useRef<THREE.Group>(null);
    const materialsRef = useRef<THREE.ShaderMaterial[]>([]);

    // Seconds elapsed since the current model started materializing —
    // mutated only inside useFrame (see the note on it below), never
    // read during render
    const bootRef = useRef(0);

    const reducedMotion = useMemo(() => prefersReducedMotion(), []);

    // Re-derived only when the loaded scene itself changes — cloned so
    // repeated visits to the same hologram don't keep mutating drei's
    // cached GLTF scene in place. Pure with respect to React (no ref
    // writes, no external mutation — it only builds and configures its
    // own local object graph), so it stays safe to run during render;
    // the materials list is synced into the ref afterward, in the
    // effect below.
    const preparedScene = useMemo(() => {
        const cloned = scene.clone(true);
        const materials: THREE.ShaderMaterial[] = [];

        cloned.traverse((child) => {
            if (child instanceof THREE.Mesh) {
                // TripoSR meshes (and some other generators) ship
                // POSITION only — without normals the holographic shader
                // has nothing to compute its fresnel from. Derive them.
                if (!child.geometry.getAttribute("normal")) {
                    child.geometry.computeVertexNormals();
                }

                const material = createHologramMaterial();
                child.material = material;
                materials.push(material);
            }
        });

        const bounds = fitToUnitBox(cloned);

        for (const material of materials) {
            material.uniforms.yMin.value = bounds.yMin;
            material.uniforms.yMax.value = bounds.yMax;
        }

        return { scene: cloned, materials };
    }, [scene]);

    useEffect(() => {
        materialsRef.current = preparedScene.materials;

        // Replay the boot-up sweep whenever the model changes
        bootRef.current = 0;

        const { materials } = preparedScene;

        return () => {
            for (const material of materials) {
                material.dispose();
            }
        };
    }, [preparedScene]);

    // useFrame runs on every animation frame via react-three-fiber's own
    // render loop, deliberately outside React's render/effect scheduling
    // — mutating Three.js objects imperatively here (rather than through
    // React state) is the standard, intended r3f animation pattern, not
    // an accidental side effect. The compiler's static analysis doesn't
    // know that.
    useFrame((state, delta) => {
        const group = groupRef.current;

        // Slow turntable + a gentle vertical levitation — it hovers a
        // little above the projector pad rather than sitting on a stand,
        // but without the old lateral drift / wobble
        if (group && !reducedMotion) {
            const t = state.clock.elapsedTime;
            group.rotation.y += delta * 0.12;
            group.position.y = Math.sin(t * 0.9) * 0.045;
            group.rotation.x = Math.sin(t * 0.6) * 0.012;
        }

        let materialize = 1;

        if (!reducedMotion) {
            bootRef.current += delta;

            const progress = Math.min(bootRef.current / BOOT_DURATION_SECONDS, 1);
            // easeOutCubic — the sweep starts fast and settles as it tops out
            materialize = 1 - Math.pow(1 - progress, 3);
        }

        for (const material of materialsRef.current) {
            if (!reducedMotion) {
                // eslint-disable-next-line react-hooks/immutability
                material.uniforms.time.value += delta;
            }

            material.uniforms.materialize.value = materialize;
        }
    });

    return (
        <group ref={groupRef}>
            <primitive object={preparedScene.scene} />
        </group>
    );
}


// The @react-three/fiber canvas: loads the generated GLB, renders it
// with the holographic shader material, wraps it in the projector rig
// (light cone, dust motes, grid floor, scan pulse), and provides orbit
// (rotate/zoom/pan) camera controls
export function HologramViewer({ hologramId }: HologramViewerProps) {
    const url = getModelUrl(hologramId);

    return (
        <div className="holograms-viewer">
            <Canvas dpr={[1, 2]} camera={{ position: [2, 1.5, 2.5], fov: 45 }}>
                <ambientLight intensity={0.4} />
                <pointLight position={[3, 3, 3]} intensity={0.6} color={ACCENT_HEX} />

                <Suspense fallback={null}>
                    <HologramModel url={url} />
                </Suspense>

                <HologramProjection />

                <OrbitControls
                    enableDamping
                    dampingFactor={0.08}
                    minDistance={1}
                    maxDistance={8}
                    target={[0, 0, 0]}
                />
            </Canvas>
        </div>
    );
}
