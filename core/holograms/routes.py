# FastAPI imports
from fastapi import APIRouter, HTTPException, status
from fastapi.responses import FileResponse


# Holograms internals
from .errors import HologramNotFoundError
from .schemas import (
    HologramCreateRequest,
    HologramDetail,
    HologramSummary,
    JobStatusResponse,
)
from .service import hologram_service


router = APIRouter(
    prefix="/holograms",
    tags=["holograms"],
)


# Create a new hologram and start its generation job in the background.
# The actual model calls happen inside the detached job, not this
# response — failures surface through job status.
@router.post(
    "",
    response_model=HologramDetail,
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_hologram(
    request: HologramCreateRequest,
) -> HologramDetail:
    return await hologram_service.create_hologram(request.description.strip())


@router.get(
    "",
    response_model=list[HologramSummary],
)
async def list_holograms() -> list[HologramSummary]:
    return await hologram_service.list_holograms()


# Registered before the generic "/{hologram_id}" route below — FastAPI
# matches path operations in registration order, and "jobs" would
# otherwise be captured as a hologram_id by that wildcard route first
@router.get(
    "/jobs/{job_id}",
    response_model=JobStatusResponse,
)
async def get_job(job_id: str) -> JobStatusResponse:
    job = await hologram_service.get_job(job_id)

    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job {job_id} was not found.",
        )

    return job


@router.get(
    "/{hologram_id}",
    response_model=HologramDetail,
)
async def get_hologram(hologram_id: str) -> HologramDetail:
    try:
        return await hologram_service.get_hologram(hologram_id)
    except HologramNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.delete(
    "/{hologram_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_hologram(hologram_id: str) -> None:
    deleted = await hologram_service.delete_hologram(hologram_id)

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Hologram {hologram_id} was not found.",
        )


@router.get("/{hologram_id}/model.glb")
async def get_model(hologram_id: str) -> FileResponse:
    try:
        glb_path = await hologram_service.get_glb_path(hologram_id)
    except HologramNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    return FileResponse(
        glb_path,
        media_type="model/gltf-binary",
    )
