# Pass-through to jarvis-3d's generator controls (see
# hologram-service/main.py): whether the Lightning AI endpoint is
# reachable, its connection settings, and starting/stopping the Lightning
# Studio that runs it. Cortex only talks to Core, so Core relays these.
# On its own prefix because /holograms/{hologram_id} would otherwise
# swallow /holograms/generator.

# Standard library imports
import os
from typing import Any


# Third-party imports
import httpx
from fastapi import APIRouter, HTTPException, Request, status


HOLOGRAM_SERVICE_URL = os.getenv("HOLOGRAM_SERVICE_URL", "http://jarvis-3d:8200")

# Starting a Studio returns right away (the work continues in jarvis-3d),
# but the SDK call that kicks it off can take a little while
TIMEOUT = httpx.Timeout(60.0, connect=5.0)


router = APIRouter(prefix="/hologram-generator", tags=["holograms"])


async def _relay(method: str, path: str, body: Any = None) -> Any:
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.request(
                method,
                f"{HOLOGRAM_SERVICE_URL}/generator{path}",
                json=body,
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The hologram service (jarvis-3d) is not reachable.",
        ) from exc

    if response.status_code >= 400:
        try:
            detail = response.json().get("detail", response.text)
        except ValueError:
            detail = response.text

        raise HTTPException(status_code=response.status_code, detail=detail)

    return response.json()


@router.get("/status")
async def generator_status() -> Any:
    return await _relay("GET", "/status")


@router.put("/config")
async def update_generator_config(request: Request) -> Any:
    return await _relay("PUT", "/config", await request.json())


@router.post("/studio/start")
async def start_studio() -> Any:
    return await _relay("POST", "/studio/start")


@router.post("/studio/stop")
async def stop_studio() -> Any:
    return await _relay("POST", "/studio/stop")
