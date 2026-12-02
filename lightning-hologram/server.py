# LitServe endpoint for JARVIS hologram generation, deployed on Lightning AI.
#
# Pipeline (16 GB T4):
#   1. SDXL base    prompt  -> a 1024px product shot, 30 steps (GPU, then parked on CPU)
#   2. rembg        image   -> foreground cut out, downsampled to 512 (CPU)
#   3. TripoSR      image   -> reconstructed mesh at res 384  (GPU, resident)
#   -> GLB bytes
#
# Contract (what jarvis-3d calls):
#   POST /predict  {"prompt": "..."}  -> binary GLB (model/gltf-binary)
#   GET  /health   (LitServe built-in)
#
# ── Deploy notes ────────────────────────────────────────────────────────
# TripoSR is not a pip package. Clone it next to this file:
#     git clone https://github.com/VAST-AI-Research/TripoSR
# then install its requirements (torchmcubes compiles a CUDA extension;
# if that fails, install it with --no-build-isolation — see README.md).
# First request downloads SDXL base (~7 GB fp16) + TripoSR (~1.7 GB) + the
# rembg model — point HF_HOME at a persistent volume so it's a one-time cost.

import gc
import io
import logging
import os
import sys

# Reduce allocator fragmentation — helps the marching-cubes spike fit
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

import numpy as np
import torch
import litserve as ls
from fastapi import Response
from PIL import Image

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("hologram-endpoint")


TRIPOSR_DIR = os.getenv(
    "TRIPOSR_DIR", os.path.join(os.path.dirname(__file__), "TripoSR")
)
if TRIPOSR_DIR not in sys.path:
    sys.path.insert(0, TRIPOSR_DIR)

# Quality over speed: full SDXL base (real classifier-free guidance, so
# NEGATIVE_PROMPT actually applies — Turbo runs at guidance 0, which
# ignores it) rendered at its native 1024px, then downsampled to the
# 512px TripoSR expects. ~30-50 s on a T4 vs ~2 s for Turbo.
# Set SDXL_MODEL=stabilityai/sdxl-turbo to get the old fast path back
# (steps/guidance/size then default to 4 / 0.0 / 512).
SDXL_MODEL = os.getenv("SDXL_MODEL", "stabilityai/stable-diffusion-xl-base-1.0")
_IS_TURBO = "turbo" in SDXL_MODEL.lower()
SDXL_STEPS = int(os.getenv("SDXL_STEPS", "4" if _IS_TURBO else "30"))
SDXL_GUIDANCE = float(os.getenv("SDXL_GUIDANCE", "0.0" if _IS_TURBO else "6.5"))
SDXL_SIZE = int(os.getenv("SDXL_SIZE", "512" if _IS_TURBO else "1024"))

# TripoSR's image encoder works at 512px
TRIPOSR_INPUT_SIZE = 512

# torchmcubes' CUDA marching cubes allocates ~grid^3 — 512 needs ~18 GB
# (won't fit a T4), 384 ~7.6 GB, 320 ~4.4 GB, 256 is TripoSR's default.
# 384 is the sharpest that fits beside the resident TripoSR weights; if
# it still runs out of memory, extraction retries at each lower step.
TRIPOSR_RESOLUTION = int(os.getenv("TRIPOSR_RESOLUTION", "384"))
TRIPOSR_FALLBACK_RESOLUTIONS = (320, 256)
TRIPOSR_CHUNK_SIZE = int(os.getenv("TRIPOSR_CHUNK_SIZE", "8192"))

# Drop disconnected debris smaller than this fraction of the biggest
# component's face count (TripoSR often reconstructs a shadow / desk as a
# floating slab). 0 keeps everything.
MIN_COMPONENT_FRAC = float(os.getenv("MIN_COMPONENT_FRAC", "0.15"))

IMAGE_PROMPT = (
    "{prompt}, a single centered object, floating, no shadow, no base, "
    "no stand, isolated on a plain white background, studio product "
    "photograph, hard edges, sharp focus, high detail"
)
NEGATIVE_PROMPT = (
    "multiple objects, scene, ground, floor, shadow, pedestal, base, "
    "background clutter, text, watermark, frame, blurry, "
    "low quality"
)


def _ensure_marching_cubes() -> None:
    """Make `import torchmcubes` work for TripoSR, compiled or not.

    torchmcubes is a CUDA extension that has to be compiled against the
    exact CUDA version PyTorch was built with. When the Studio's nvcc
    doesn't match (e.g. nvcc 13 vs a CUDA 12 torch), it either fails to
    build or fails to load (libcudart.so.13 missing). In that case,
    register a drop-in replacement backed by scikit-image's CPU marching
    cubes: no compiling, no GPU memory spike, a few seconds slower.
    """
    try:
        import torchmcubes  # noqa: F401

        logger.info("Using compiled torchmcubes (GPU marching cubes)")
        return
    except (ImportError, OSError) as error:
        logger.warning(
            "torchmcubes unavailable (%s); using scikit-image CPU marching cubes",
            error,
        )

    import types

    from skimage import measure

    def marching_cubes(volume: torch.Tensor, threshold: float):
        grid = volume.detach().float().cpu().numpy()
        verts, faces, _normals, _values = measure.marching_cubes(grid, level=threshold)
        # torchmcubes reports vertices in reversed axis order (TripoSR
        # flips them back with [..., [2, 1, 0]]), so match that here
        verts = np.ascontiguousarray(verts[:, ::-1])
        return (
            torch.from_numpy(verts).to(volume.device),
            torch.from_numpy(faces.astype(np.int64)).to(volume.device),
        )

    shim = types.ModuleType("torchmcubes")
    shim.marching_cubes = marching_cubes
    sys.modules["torchmcubes"] = shim


class HologramAPI(ls.LitAPI):
    def setup(self, device: str) -> None:
        self.device = device

        from diffusers import AutoPipelineForText2Image
        import rembg

        _ensure_marching_cubes()
        from tsr.system import TSR

        logger.info("Loading %s ...", SDXL_MODEL)
        self.sdxl = AutoPipelineForText2Image.from_pretrained(
            SDXL_MODEL, torch_dtype=torch.float16, variant="fp16"
        )
        self.sdxl.set_progress_bar_config(disable=True)
        self.sdxl.enable_attention_slicing()
        self.sdxl.to("cpu")

        self.rembg_session = rembg.new_session("u2net")

        logger.info("Loading TripoSR ...")
        self.tsr = TSR.from_pretrained(
            "stabilityai/TripoSR", config_name="config.yaml", weight_name="model.ckpt"
        )
        self.tsr.renderer.set_chunk_size(TRIPOSR_CHUNK_SIZE)
        self.tsr.to(device)

        logger.info("Hologram endpoint ready on %s.", device)

    def decode_request(self, request: dict) -> str:
        prompt = (request or {}).get("prompt", "").strip()
        if not prompt:
            raise ValueError("`prompt` is required")
        return prompt[:500]

    @torch.no_grad()
    def predict(self, prompt: str) -> bytes:
        from tsr.utils import remove_background, resize_foreground

        # 1. prompt -> reference image
        self.sdxl.to(self.device)
        try:
            image = self.sdxl(
                prompt=IMAGE_PROMPT.format(prompt=prompt),
                negative_prompt=NEGATIVE_PROMPT,
                num_inference_steps=SDXL_STEPS,
                guidance_scale=SDXL_GUIDANCE,
                width=SDXL_SIZE,
                height=SDXL_SIZE,
            ).images[0]
        finally:
            self.sdxl.to("cpu")
            gc.collect()
            torch.cuda.empty_cache()

        # 2. cut out the foreground, flatten alpha onto neutral grey
        image = remove_background(image.convert("RGBA"), self.rembg_session)
        image = resize_foreground(image, 0.85)
        arr = np.asarray(image, dtype=np.float32) / 255.0
        if arr.shape[-1] == 4:
            arr = arr[..., :3] * arr[..., 3:4] + 0.5 * (1.0 - arr[..., 3:4])
        image = Image.fromarray((arr * 255.0).clip(0, 255).astype(np.uint8))

        # Supersample: a 1024px render downsampled to 512 is sharper than
        # rendering at 512 directly
        if image.size != (TRIPOSR_INPUT_SIZE, TRIPOSR_INPUT_SIZE):
            image = image.resize(
                (TRIPOSR_INPUT_SIZE, TRIPOSR_INPUT_SIZE), Image.LANCZOS
            )

        # 3. reconstruct the mesh
        scene_codes = self.tsr([image], device=self.device)
        mesh = self._extract_mesh(scene_codes)

        # 3b. drop floating debris (the reconstructed shadow / desk slab)
        if MIN_COMPONENT_FRAC > 0:
            parts = mesh.split(only_watertight=False)
            if len(parts) > 1:
                biggest = max(len(p.faces) for p in parts)
                kept = [p for p in parts if len(p.faces) >= MIN_COMPONENT_FRAC * biggest]
                if kept:
                    import trimesh as _tm

                    mesh = kept[0] if len(kept) == 1 else _tm.util.concatenate(kept)

        # 4. orient to glTF (Y up) and force normals into the export
        import trimesh

        mesh.apply_transform(
            trimesh.transformations.rotation_matrix(-np.pi / 2.0, (1.0, 0.0, 0.0))
        )
        mesh.apply_transform(
            trimesh.transformations.rotation_matrix(np.pi / 2.0, (0.0, 1.0, 0.0))
        )
        # The CPU marching-cubes fallback can produce inside-out winding;
        # a closed mesh with negative volume means the faces point inward
        if mesh.is_watertight and mesh.volume < 0:
            mesh.invert()
        _ = mesh.vertex_normals

        buf = io.BytesIO()
        mesh.export(buf, file_type="glb")
        torch.cuda.empty_cache()
        return buf.getvalue()

    def _extract_mesh(self, scene_codes):
        # Try the configured marching-cubes resolution first, stepping
        # down on CUDA OOM so a too-ambitious setting degrades detail
        # instead of failing the request
        resolutions = [TRIPOSR_RESOLUTION] + [
            r for r in TRIPOSR_FALLBACK_RESOLUTIONS if r < TRIPOSR_RESOLUTION
        ]

        for index, resolution in enumerate(resolutions):
            try:
                try:
                    meshes = self.tsr.extract_mesh(
                        scene_codes, has_vertex_color=True, resolution=resolution
                    )
                except TypeError:
                    meshes = self.tsr.extract_mesh(scene_codes, resolution=resolution)
                if index:
                    logger.warning("Mesh extracted at fallback resolution %d", resolution)
                return meshes[0]
            except torch.cuda.OutOfMemoryError:
                if index == len(resolutions) - 1:
                    raise
                logger.warning(
                    "Out of GPU memory at resolution %d; retrying lower", resolution
                )
                gc.collect()
                torch.cuda.empty_cache()

    def encode_response(self, glb_bytes: bytes) -> Response:
        return Response(content=glb_bytes, media_type="model/gltf-binary")


if __name__ == "__main__":
    server = ls.LitServer(
        HologramAPI(),
        accelerator="auto",
        timeout=float(os.getenv("REQUEST_TIMEOUT", "480")),
    )
    server.run(port=int(os.getenv("PORT", "8000")))
