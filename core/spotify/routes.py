# Standard library imports
import os
import secrets


# HTTP client (for translating client.py's raised errors)
import httpx


# FastAPI imports
from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import RedirectResponse


# Spotify internals
from . import client
from .schemas import SpotifyNowPlaying, SpotifyStatus


router = APIRouter(
    prefix="/spotify",
    tags=["spotify"],
)


# CSRF state for the in-flight OAuth handshake. A single in-memory slot
# is enough — this is a single-user local app with one login flow at a
# time, not a multi-tenant service needing per-session storage.
_pending_state: str | None = None


def _cortex_url() -> str:
    return os.getenv("CORTEX_URL", "http://localhost:5173")


@router.get(
    "/status",
    response_model=SpotifyStatus,
)
async def get_status() -> SpotifyStatus:
    return SpotifyStatus(
        connected=client.is_connected(),
        configured=client.is_configured(),
    )


@router.get("/login")
async def login() -> RedirectResponse:
    global _pending_state

    try:
        _pending_state = secrets.token_urlsafe(16)
        authorize_url = client.build_authorize_url(_pending_state)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    return RedirectResponse(authorize_url)


@router.get("/callback")
async def callback(
    code: str | None = Query(None),
    state: str | None = Query(None),
    error: str | None = Query(None),
) -> RedirectResponse:
    global _pending_state

    expected_state = _pending_state
    _pending_state = None

    if error or not code or state != expected_state:
        return RedirectResponse(f"{_cortex_url()}/?spotify=error")

    try:
        await client.exchange_code(code)
    except Exception:
        return RedirectResponse(f"{_cortex_url()}/?spotify=error")

    return RedirectResponse(_cortex_url())


@router.post(
    "/disconnect",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def disconnect() -> None:
    client.disconnect()


@router.get(
    "/now-playing",
    response_model=SpotifyNowPlaying | None,
)
async def now_playing() -> SpotifyNowPlaying | None:
    try:
        payload = await client.get_currently_playing()
    except client.NotConnectedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Spotify returned an error.",
        ) from exc

    if payload is None:
        return None

    item = payload["item"]
    images = item.get("album", {}).get("images", [])

    return SpotifyNowPlaying(
        isPlaying=payload.get("is_playing", False),
        trackName=item.get("name", "Unknown"),
        artists=[artist["name"] for artist in item.get("artists", [])],
        albumArtUrl=images[0]["url"] if images else None,
        progressMs=payload.get("progress_ms") or 0,
        durationMs=item.get("duration_ms") or 0,
        trackUrl=item.get("external_urls", {}).get("spotify"),
    )


async def _run_playback_action(action) -> None:
    try:
        await action()
    except client.NotConnectedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Spotify returned an error.",
        ) from exc


@router.post(
    "/play",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def play() -> None:
    await _run_playback_action(client.play)


@router.post(
    "/pause",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def pause() -> None:
    await _run_playback_action(client.pause)


@router.post(
    "/next",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def next_track() -> None:
    await _run_playback_action(client.next_track)


@router.post(
    "/previous",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def previous_track() -> None:
    await _run_playback_action(client.previous_track)
