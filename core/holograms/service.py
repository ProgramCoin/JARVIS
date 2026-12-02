# Thin, orchestration-agnostic facade the routes call, plus the background
# job runner itself — unlike Ultron's multi-stage research pipeline, a
# hologram job is a single external call (hologram-service's /generate)
# followed by a file write, so it doesn't warrant a separate
# orchestrator.py module.

# Standard library imports
import asyncio
import logging
import os
import uuid
from datetime import datetime, timezone


# HTTP client
import httpx


# JARVIS LLM client — reused to sharpen the user's rough description into
# a better image-generation prompt before it reaches hologram-service
from app.llm import complete


# Holograms internals
from . import storage
from .errors import HologramNotFoundError
from .schemas import (
    HologramDetail,
    HologramSummary,
    JobStatusResponse,
)


logger = logging.getLogger(__name__)


HOLOGRAM_SERVICE_URL = os.getenv(
    "HOLOGRAM_SERVICE_URL",
    "http://jarvis-3d:8200",
)


# Tracks in-flight job tasks with a strong reference — asyncio only holds
# a weak reference to a task otherwise, so an unreferenced task can be
# garbage-collected mid-run
_running_jobs: dict[str, asyncio.Task] = {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _hologram_row_to_summary(row: dict) -> HologramSummary:
    return HologramSummary(
        id=row["id"],
        description=row["description"],
        status=row["status"],
        createdAt=row["created_at"],
        completedAt=row["completed_at"],
        isPlaceholder=row.get("source") == "primitive-fallback",
    )


def _glb_path(hologram_id: str) -> str:
    return os.path.join(storage.DATA_DIR, f"{hologram_id}.glb")


PROMPT_REFINEMENT_SYSTEM_PROMPT = (
    "You turn a short, rough description of an object or prototype into "
    "a single, concrete image-generation prompt describing exactly one "
    "physical object, suitable for converting into a 3D model. Reply "
    "with only the rewritten prompt — no preamble, no quotes, one "
    "sentence."
)


# Best-effort — if the LLM call fails for any reason, the job falls back
# to the user's own raw description rather than failing the whole
# generation over a refinement step that was always optional
async def _refine_prompt(description: str) -> str:
    try:
        return await complete(
            [
                {"role": "system", "content": PROMPT_REFINEMENT_SYSTEM_PROMPT},
                {"role": "user", "content": description},
            ],
            temperature=0.5,
            max_tokens=100,
        )
    except Exception as error:
        logger.warning(
            "Prompt refinement failed, using raw description: %s",
            error,
        )
        return description


def start_job(job_id: str, hologram_id: str, description: str) -> None:
    task = asyncio.create_task(_run_job(job_id, hologram_id, description))
    _running_jobs[job_id] = task
    task.add_done_callback(lambda _: _running_jobs.pop(job_id, None))


async def _run_job(job_id: str, hologram_id: str, description: str) -> None:
    await asyncio.to_thread(
        storage.update_job,
        job_id,
        status="running",
        started_at=_now_iso(),
    )
    await asyncio.to_thread(
        storage.update_hologram,
        hologram_id,
        status="generating",
    )

    try:
        refined_prompt = await _refine_prompt(description)

        async with httpx.AsyncClient(timeout=600.0) as client:
            response = await client.post(
                f"{HOLOGRAM_SERVICE_URL}/generate",
                json={"prompt": refined_prompt},
            )

        response.raise_for_status()

        output_path = _glb_path(hologram_id)
        os.makedirs(os.path.dirname(output_path), exist_ok=True)

        with open(output_path, "wb") as glb_file:
            glb_file.write(response.content)

        finished_at = _now_iso()

        await asyncio.to_thread(
            storage.update_hologram,
            hologram_id,
            status="ready",
            completed_at=finished_at,
            glb_path=output_path,
            # "primitive-fallback" when the generator was offline
            source=response.headers.get("X-Hologram-Source", "lightning"),
        )
        await asyncio.to_thread(
            storage.update_job,
            job_id,
            status="completed",
            finished_at=finished_at,
        )

        logger.info("Hologram %s generated successfully.", hologram_id)

    except asyncio.CancelledError:
        raise

    except Exception as error:
        logger.error("Hologram %s generation failed: %s", hologram_id, error)

        finished_at = _now_iso()

        await asyncio.to_thread(
            storage.update_hologram,
            hologram_id,
            status="failed",
            completed_at=finished_at,
        )
        await asyncio.to_thread(
            storage.update_job,
            job_id,
            status="failed",
            finished_at=finished_at,
            error=str(error),
        )


class HologramService:
    async def create_hologram(self, description: str) -> HologramDetail:
        hologram_id = str(uuid.uuid4())
        job_id = str(uuid.uuid4())
        created_at = _now_iso()

        await asyncio.to_thread(
            storage.create_hologram,
            id=hologram_id,
            description=description,
            created_at=created_at,
        )

        await asyncio.to_thread(
            storage.create_job,
            id=job_id,
            hologram_id=hologram_id,
            created_at=created_at,
        )

        start_job(job_id, hologram_id, description)

        return await self.get_hologram(hologram_id)

    async def list_holograms(self) -> list[HologramSummary]:
        rows = await asyncio.to_thread(storage.list_holograms)
        return [_hologram_row_to_summary(row) for row in rows]

    async def get_hologram(self, hologram_id: str) -> HologramDetail:
        row = await asyncio.to_thread(storage.get_hologram, hologram_id)

        if row is None:
            raise HologramNotFoundError(
                f"Hologram {hologram_id} was not found.",
            )

        job = await asyncio.to_thread(
            storage.get_job_for_hologram,
            hologram_id,
        )

        summary = _hologram_row_to_summary(row)

        return HologramDetail(
            **summary.model_dump(),
            jobId=job["id"] if job else "",
        )

    async def get_glb_path(self, hologram_id: str) -> str:
        row = await asyncio.to_thread(storage.get_hologram, hologram_id)

        if row is None or not row.get("glb_path"):
            raise HologramNotFoundError(
                f"Hologram {hologram_id} has no model available.",
            )

        return row["glb_path"]

    async def delete_hologram(self, hologram_id: str) -> bool:
        row = await asyncio.to_thread(storage.get_hologram, hologram_id)

        if row is not None and row.get("glb_path"):
            try:
                os.remove(row["glb_path"])
            except FileNotFoundError:
                pass

        return await asyncio.to_thread(storage.delete_hologram, hologram_id)

    async def get_job(self, job_id: str) -> JobStatusResponse | None:
        row = await asyncio.to_thread(storage.get_job, job_id)

        if row is None:
            return None

        return JobStatusResponse(
            id=row["id"],
            hologramId=row["hologram_id"],
            status=row["status"],
            startedAt=row["started_at"],
            finishedAt=row["finished_at"],
            error=row["error"],
        )


hologram_service = HologramService()
