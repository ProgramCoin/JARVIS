# Thin client for the JARVIS hologram (text-to-3D) service.
#
# The actual generation runs on a Lightning AI endpoint (SDXL-Turbo ->
# Zero123++ -> InstantMesh, see ../lightning-hologram/). This container
# just forwards the prompt there and streams the GLB back, keeping the
# HTTP contract the backend depends on (core/holograms/service.py):
#
#   POST /generate {"prompt": "..."} -> binary GLB (model/gltf-binary)
#   GET  /health                     -> {"status": ..., ...}
#
# If the endpoint is unset, unreachable, slow, or errors, it falls back
# to a keyword-matched primitive mesh so /generate always returns a GLB.

import asyncio
import hashlib
import logging
import os
import re

import httpx
import numpy as np
import trimesh
from fastapi import FastAPI
from fastapi.responses import Response
from pydantic import BaseModel, Field


logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("hologram")


import generator

# Generous — a cold Lightning deployment takes ~60-120s to attach a GPU
# and load models before it even starts generating
REQUEST_TIMEOUT_SECONDS = float(os.getenv("HOLOGRAM_REQUEST_TIMEOUT", "540"))


class GenerateRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=500)


app = FastAPI(
    title="JARVIS Hologram Service (Lightning AI client)",
    description="Forwards to a Lightning endpoint; primitive-mesh fallback.",
)

# Generator connection settings, status and Studio start/stop
app.include_router(generator.router)


@app.get("/health")
async def health() -> dict[str, str]:
    return {
        "status": "ready",
        "endpoint": "configured" if generator.endpoint_url() else "unset",
    }


# --- remote generation (Lightning AI) --------------------------------

async def _lightning_glb(prompt: str) -> bytes | None:
    # Read per request — the URL/key can be changed from the Holograms
    # tab (see generator.py) without restarting this container
    url = generator.endpoint_url()
    key = generator.endpoint_key()

    if not url:
        return None

    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = f"Bearer {key}"

    try:
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT_SECONDS) as client:
            response = await client.post(
                url,
                headers=headers,
                json={"prompt": prompt},
            )
        response.raise_for_status()
        data = response.content

        if data[:4] != b"glTF":
            logger.warning(
                "Lightning response for %r was not a GLB (%d bytes, %s)",
                prompt,
                len(data),
                response.headers.get("content-type"),
            )
            return None

        return data

    except Exception as error:
        logger.warning("Lightning endpoint failed for %r: %s", prompt, error)
        return None


# --- fallback: keyword-matched primitive mesh ----------------------
# Kept deliberately dumb and dependency-free so it can never itself fail
# a request.

_STOPWORDS = {
    "a", "an", "the", "of", "with", "and", "or", "for", "to", "in", "on",
    "featuring", "that", "has", "have", "having", "its", "it", "is", "this",
    "single", "one", "some", "modern", "sleek", "compact", "small", "large",
    "big", "tiny", "detailed", "high", "low", "poly", "realistic", "simple",
    "stylized", "3d", "model", "object", "prototype", "render", "image",
}


def _keywords(prompt: str) -> list[str]:
    tokens = re.findall(r"[a-z0-9]+", prompt.lower())
    return [t for t in tokens if len(t) > 1 and t not in _STOPWORDS]


def _seed_from(prompt: str) -> int:
    return int.from_bytes(hashlib.sha1(prompt.encode("utf-8")).digest()[:4], "big")


def _car_mesh() -> trimesh.Trimesh:
    body = trimesh.creation.box(extents=(2.0, 0.5, 0.9))
    body.apply_translation((0.0, 0.25, 0.0))

    cabin = trimesh.creation.box(extents=(1.0, 0.45, 0.78))
    cabin.apply_translation((-0.1, 0.68, 0.0))

    parts = [body, cabin]
    for sx in (0.62, -0.62):
        for sz in (0.46, -0.46):
            wheel = trimesh.creation.cylinder(radius=0.25, height=0.18, sections=20)
            wheel.apply_translation((sx, 0.15, sz))
            parts.append(wheel)

    return trimesh.util.concatenate(parts)


def _drone_mesh() -> trimesh.Trimesh:
    hub = trimesh.creation.box(extents=(0.5, 0.18, 0.5))
    parts = [hub]

    flat = trimesh.transformations.rotation_matrix(np.pi / 2, (1.0, 0.0, 0.0))

    for angle in (np.pi / 4, 3 * np.pi / 4):
        arm = trimesh.creation.box(extents=(1.15, 0.06, 0.08))
        arm.apply_transform(
            trimesh.transformations.rotation_matrix(angle, (0.0, 1.0, 0.0))
        )
        parts.append(arm)

    for sx in (0.4, -0.4):
        for sz in (0.4, -0.4):
            rotor = trimesh.creation.cylinder(radius=0.24, height=0.04, sections=24)
            rotor.apply_transform(flat)
            rotor.apply_translation((sx, 0.06, sz))
            parts.append(rotor)

    return trimesh.util.concatenate(parts)


_PRIMITIVE_BUILDERS = {
    "sphere": lambda: trimesh.creation.icosphere(subdivisions=3, radius=1.0),
    "box": lambda: trimesh.creation.box(extents=(1.4, 1.4, 1.4)),
    "torus": lambda: trimesh.creation.torus(major_radius=1.0, minor_radius=0.35),
    "capsule": lambda: trimesh.creation.capsule(height=1.2, radius=0.5),
    "cone": lambda: trimesh.creation.cone(radius=0.9, height=1.8, sections=40),
    "cylinder": lambda: trimesh.creation.cylinder(radius=0.6, height=1.6, sections=40),
    "tower": lambda: trimesh.creation.box(extents=(0.8, 2.4, 0.8)),
}

_FALLBACK_PRIMITIVES = ("sphere", "box", "torus", "capsule", "cone")

_NOUN_SHAPE = {
    "car": "car", "vehicle": "car", "automobile": "car", "sedan": "car",
    "truck": "car", "van": "car", "bus": "car", "jeep": "car", "wagon": "car",

    "drone": "drone", "quadcopter": "drone", "quadrotor": "drone",
    "copter": "drone", "multirotor": "drone", "uav": "drone",

    "ball": "sphere", "sphere": "sphere", "orb": "sphere", "globe": "sphere",
    "planet": "sphere", "moon": "sphere", "marble": "sphere", "bubble": "sphere",

    "ring": "torus", "torus": "torus", "donut": "torus", "doughnut": "torus",
    "tire": "torus", "tyre": "torus", "wheel": "torus", "hoop": "torus",

    "rocket": "capsule", "missile": "capsule", "capsule": "capsule",
    "pill": "capsule", "bullet": "capsule", "torpedo": "capsule",
    "submarine": "capsule", "blimp": "capsule", "zeppelin": "capsule",

    "cone": "cone", "funnel": "cone", "spike": "cone", "horn": "cone",
    "pyramid": "cone", "tepee": "cone",

    "bottle": "cylinder", "can": "cylinder", "cup": "cylinder", "mug": "cylinder",
    "barrel": "cylinder", "drum": "cylinder", "pillar": "cylinder",
    "column": "cylinder", "pipe": "cylinder", "tank": "cylinder",
    "battery": "cylinder", "canister": "cylinder",

    "building": "tower", "tower": "tower", "skyscraper": "tower", "house": "tower",
    "monument": "tower", "obelisk": "tower", "lighthouse": "tower",

    "box": "box", "crate": "box", "cube": "box", "container": "box", "chest": "box",
    "block": "box", "package": "box", "brick": "box", "cabinet": "box",
    "fridge": "box", "refrigerator": "box", "monitor": "box", "television": "box",
}


def _heuristic_glb(prompt: str) -> bytes:
    shape = None
    for keyword in _keywords(prompt):
        if keyword in _NOUN_SHAPE:
            shape = _NOUN_SHAPE[keyword]
            break

    if shape == "car":
        mesh = _car_mesh()
    elif shape == "drone":
        mesh = _drone_mesh()
    elif shape in _PRIMITIVE_BUILDERS:
        mesh = _PRIMITIVE_BUILDERS[shape]()
    else:
        digest = hashlib.sha1(prompt.encode("utf-8")).digest()
        key = _FALLBACK_PRIMITIVES[digest[0] % len(_FALLBACK_PRIMITIVES)]
        mesh = _PRIMITIVE_BUILDERS[key]()

    rng = np.random.default_rng(_seed_from(prompt))
    mesh.vertices = mesh.vertices + rng.normal(scale=0.015, size=mesh.vertices.shape)

    return trimesh.Scene(mesh).export(file_type="glb")


@app.post("/generate")
async def generate(request: GenerateRequest) -> Response:
    prompt = request.prompt

    glb_bytes = await _lightning_glb(prompt)
    source = "lightning"

    if glb_bytes is None:
        logger.info("Falling back to primitive mesh for %r", prompt)
        glb_bytes = await asyncio.to_thread(_heuristic_glb, prompt)
        source = "primitive-fallback"

    logger.info("Generated %r via %s (%d bytes)", prompt, source, len(glb_bytes))
    return Response(
        content=glb_bytes,
        media_type="model/gltf-binary",
        headers={"X-Hologram-Source": source},
    )
