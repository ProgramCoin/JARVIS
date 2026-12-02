# Talks to Spotify's Accounts (OAuth) and Web API services, and keeps
# the stored access token fresh. A single-user integration — no
# per-request user context, just one account's tokens on disk.

# Standard library imports
import base64
import os
import time


# HTTP client
import httpx


# Token persistence
from . import token_store


AUTHORIZE_URL = "https://accounts.spotify.com/authorize"
TOKEN_URL = "https://accounts.spotify.com/api/token"
API_BASE_URL = "https://api.spotify.com/v1"

# user-read-playback-state is required to see which device (if any) is
# active — currently-playing alone omits that context
# user-library-modify lets JARVIS save the current song to Liked Songs —
# added later, so existing connections need to reconnect once for it
SCOPES = (
    "user-read-currently-playing "
    "user-read-playback-state "
    "user-modify-playback-state "
    "user-library-modify"
)

# Refresh a little before actual expiry to avoid a request racing an
# about-to-expire token
EXPIRY_SAFETY_MARGIN_SECONDS = 30


class NotConnectedError(Exception):
    pass


def _client_id() -> str:
    value = os.getenv("SPOTIFY_CLIENT_ID", "").strip()

    if not value:
        raise RuntimeError("SPOTIFY_CLIENT_ID is not configured.")

    return value


def _client_secret() -> str:
    value = os.getenv("SPOTIFY_CLIENT_SECRET", "").strip()

    if not value:
        raise RuntimeError("SPOTIFY_CLIENT_SECRET is not configured.")

    return value


def _redirect_uri() -> str:
    value = os.getenv("SPOTIFY_REDIRECT_URI", "").strip()

    if not value:
        raise RuntimeError("SPOTIFY_REDIRECT_URI is not configured.")

    return value


def _basic_auth_header() -> str:
    raw = f"{_client_id()}:{_client_secret()}".encode("utf-8")

    return "Basic " + base64.b64encode(raw).decode("utf-8")


def build_authorize_url(state: str) -> str:
    url = httpx.URL(
        AUTHORIZE_URL,
        params={
            "response_type": "code",
            "client_id": _client_id(),
            "redirect_uri": _redirect_uri(),
            "scope": SCOPES,
            "state": state,
        },
    )

    return str(url)


async def exchange_code(code: str) -> None:
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.post(
            TOKEN_URL,
            headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "Authorization": _basic_auth_header(),
            },
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": _redirect_uri(),
            },
        )

    response.raise_for_status()
    payload = response.json()

    token_store.save_tokens(
        {
            "access_token": payload["access_token"],
            "refresh_token": payload["refresh_token"],
            "expires_at": time.time() + payload["expires_in"],
        },
    )


async def _refresh_access_token(refresh_token: str) -> dict:
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.post(
            TOKEN_URL,
            headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "Authorization": _basic_auth_header(),
            },
            data={
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
            },
        )

    # Spotify expires refresh tokens 6 months after the user's original
    # authorization (unaffected by how often the access token itself is
    # refreshed) — a stale refresh token fails with 400 invalid_grant.
    # Treat that the same as never having connected, rather than
    # surfacing a raw HTTP error, since the fix is the same either way:
    # the user reconnects via /spotify/login.
    if response.status_code == 400:
        try:
            reason = response.json().get("error")
        except Exception:
            reason = None

        if reason == "invalid_grant":
            token_store.clear_tokens()
            raise NotConnectedError(
                "Spotify authorization expired — reconnect required.",
            )

    response.raise_for_status()

    return response.json()


async def _get_valid_access_token() -> str | None:
    tokens = token_store.load_tokens()

    if tokens is None:
        return None

    if time.time() < tokens["expires_at"] - EXPIRY_SAFETY_MARGIN_SECONDS:
        return tokens["access_token"]

    try:
        payload = await _refresh_access_token(tokens["refresh_token"])
    except NotConnectedError:
        return None

    # Spotify does not always return a new refresh_token on refresh —
    # keep the existing one when it doesn't
    refresh_token = payload.get("refresh_token", tokens["refresh_token"])

    token_store.save_tokens(
        {
            "access_token": payload["access_token"],
            "refresh_token": refresh_token,
            "expires_at": time.time() + payload["expires_in"],
        },
    )

    return payload["access_token"]


async def _authed_request(
    method: str,
    path: str,
    **kwargs: object,
) -> httpx.Response:
    access_token = await _get_valid_access_token()

    if access_token is None:
        raise NotConnectedError("Spotify is not connected.")

    async with httpx.AsyncClient(timeout=10.0) as client:
        return await client.request(
            method,
            f"{API_BASE_URL}{path}",
            headers={"Authorization": f"Bearer {access_token}"},
            **kwargs,
        )


def is_connected() -> bool:
    return token_store.load_tokens() is not None


# True once this deployment has its own SPOTIFY_CLIENT_ID/SECRET/
# REDIRECT_URI configured — checked without raising, unlike the private
# _client_id()/_client_secret()/_redirect_uri() helpers used mid-flow
def is_configured() -> bool:
    return bool(
        os.getenv("SPOTIFY_CLIENT_ID", "").strip()
        and os.getenv("SPOTIFY_CLIENT_SECRET", "").strip()
        and os.getenv("SPOTIFY_REDIRECT_URI", "").strip()
    )


def disconnect() -> None:
    token_store.clear_tokens()


# Returns None when nothing is currently playing (Spotify reports this
# in more than one shape — an empty 204 body, or 200 with a null item —
# both are treated identically here)
async def get_currently_playing() -> dict | None:
    response = await _authed_request(
        "GET",
        "/me/player/currently-playing",
    )

    if response.status_code == 204 or not response.content:
        return None

    response.raise_for_status()
    payload = response.json()

    if not payload or payload.get("item") is None:
        return None

    return payload


def _raise_for_playback_error(response: httpx.Response) -> None:
    if response.status_code in (200, 204):
        return

    reason = None

    try:
        reason = response.json().get("error", {}).get("reason")
    except Exception:
        pass

    if reason == "NO_ACTIVE_DEVICE":
        raise RuntimeError(
            "No active Spotify device — start playing on a device first.",
        )

    if reason == "PREMIUM_REQUIRED" or response.status_code == 403:
        raise RuntimeError(
            "Spotify Premium is required to control playback.",
        )

    response.raise_for_status()


async def play() -> None:
    response = await _authed_request("PUT", "/me/player/play")
    _raise_for_playback_error(response)


async def pause() -> None:
    response = await _authed_request("PUT", "/me/player/pause")
    _raise_for_playback_error(response)


async def next_track() -> None:
    response = await _authed_request("POST", "/me/player/next")
    _raise_for_playback_error(response)


async def previous_track() -> None:
    response = await _authed_request("POST", "/me/player/previous")
    _raise_for_playback_error(response)



# --- search, play-by-name, save (JARVIS chat/voice) ----------------------

_SEARCH_TYPES = {"track", "artist", "album", "playlist"}


# Find the best match for a free-text query and start playing it on the
# active device. Tracks play on their own; artists, albums and playlists
# play as a context (an artist plays their top tracks).
async def search_and_play(query: str, kind: str = "track") -> dict:
    kind = kind if kind in _SEARCH_TYPES else "track"

    response = await _authed_request(
        "GET",
        "/search",
        params={"q": query, "type": kind, "limit": 1},
    )
    response.raise_for_status()

    items = response.json().get(f"{kind}s", {}).get("items") or []
    items = [item for item in items if item]

    if not items:
        return {"error": f"Nothing on Spotify matched '{query}'."}

    item = items[0]
    body = {"uris": [item["uri"]]} if kind == "track" else {"context_uri": item["uri"]}

    play_response = await _authed_request("PUT", "/me/player/play", json=body)
    _raise_for_playback_error(play_response)

    artists = ", ".join(artist["name"] for artist in item.get("artists", []))

    return {
        "playing": item["name"],
        "by": artists or None,
        "type": kind,
    }


# Add the currently playing track to the user's Liked Songs
async def save_current_track() -> dict:
    current = await get_currently_playing()
    track = (current or {}).get("item") or {}

    if not track.get("id"):
        return {"error": "Nothing is playing on Spotify right now."}

    response = await _authed_request(
        "PUT", "/me/tracks", params={"ids": track["id"]},
    )

    if response.status_code == 403:
        return {
            "error": (
                "Spotify needs one more permission to save songs — "
                "disconnect and reconnect Spotify in JARVIS once."
            ),
        }

    response.raise_for_status()

    return {"saved": track.get("name")}
