# Connection to the Lightning AI generator, manageable from the Holograms
# tab instead of only through .env:
#
#   - settings: the endpoint URL/key, plus the Lightning account
#     credentials and Studio name used to start/stop it. Saved to
#     /config/lightning.json (a Docker volume); .env values are defaults.
#     Secrets are never sent back to the browser.
#   - status: whether the endpoint answers right now, and (with account
#     credentials) the Studio's machine state
#   - start/stop: boots the Studio on a T4, launches server.py there,
#     and waits for the endpoint to come up — via Lightning's Python SDK
#     (lightning-sdk), authenticated with LIGHTNING_USER_ID +
#     LIGHTNING_API_KEY from lightning.ai → Settings → Keys.
#
# Making port 8000 public is a one-time step in the Studio's Ports panel;
# the public URL then stays the same across restarts.

import asyncio
import json
import logging
import os
import time
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel


logger = logging.getLogger("hologram.generator")

CONFIG_PATH = os.getenv("GENERATOR_CONFIG_PATH", "/config/lightning.json")

# Where server.py lives in the Studio, and how it's launched (in the
# background, and only if it isn't already running)
STUDIO_DIR = os.getenv("LIGHTNING_STUDIO_DIR", "/teamspace/studios/this_studio")
LAUNCH_COMMAND = (
    f"cd {STUDIO_DIR} && "
    "(pgrep -f 'python server.py' > /dev/null || "
    "PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True "
    "nohup python server.py > server.log 2>&1 &)"
)

# A cold start downloads/loads several GB of models
READY_TIMEOUT_SECONDS = 15 * 60
READY_POLL_SECONDS = 10


_DEFAULTS = {
    "endpointUrl": os.getenv("LIGHTNING_ENDPOINT_URL", "").strip(),
    "endpointKey": os.getenv("LIGHTNING_API_KEY", "").strip(),
    "userId": os.getenv("LIGHTNING_USER_ID", "").strip(),
    "accountKey": os.getenv("LIGHTNING_ACCOUNT_API_KEY", "").strip(),
    "studioName": os.getenv("LIGHTNING_STUDIO_NAME", "").strip(),
    "teamspace": os.getenv("LIGHTNING_TEAMSPACE", "").strip(),
    "owner": os.getenv("LIGHTNING_OWNER", "").strip(),
}

_SECRET_FIELDS = {"endpointKey", "accountKey"}


def load_config() -> dict[str, str]:
    config = dict(_DEFAULTS)

    try:
        with open(CONFIG_PATH, encoding="utf-8") as file:
            saved = json.load(file)

        config.update({key: str(value) for key, value in saved.items() if key in config})
    except FileNotFoundError:
        pass
    except Exception as error:
        logger.warning("Unreadable generator config %s: %s", CONFIG_PATH, error)

    return config


def _save_config(config: dict[str, str]) -> None:
    os.makedirs(os.path.dirname(CONFIG_PATH), exist_ok=True)

    with open(CONFIG_PATH, "w", encoding="utf-8") as file:
        json.dump(config, file, indent=2)


def endpoint_url() -> str:
    return load_config()["endpointUrl"]


def endpoint_key() -> str:
    return load_config()["endpointKey"]


def _health_url(url: str) -> str:
    base = url.rstrip("/")

    if base.endswith("/predict"):
        base = base[: -len("/predict")]

    return f"{base}/health"


async def check_endpoint() -> dict[str, Any]:
    url = endpoint_url()

    if not url:
        return {"reachable": False, "detail": "No endpoint URL is set."}

    headers = {}
    key = endpoint_key()

    if key:
        headers["Authorization"] = f"Bearer {key}"

    started = time.monotonic()

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(6.0, connect=4.0)) as client:
            response = await client.get(_health_url(url), headers=headers)
    except httpx.RequestError as error:
        return {"reachable": False, "detail": f"Not reachable ({type(error).__name__})."}

    latency = round((time.monotonic() - started) * 1000)

    if response.status_code == 200:
        return {"reachable": True, "latencyMs": latency, "detail": "Generator online."}

    return {
        "reachable": False,
        "latencyMs": latency,
        "detail": f"Endpoint answered with HTTP {response.status_code}.",
    }


# --- Lightning Studio control (lightning-sdk) -----------------------------

# What a start/stop request is doing right now, for the status panel
_operation: dict[str, Any] = {"phase": "idle", "message": "", "updatedAt": time.time()}
_operation_task: asyncio.Task | None = None


def _set_phase(phase: str, message: str) -> None:
    _operation.update(phase=phase, message=message, updatedAt=time.time())
    logger.info("Studio %s: %s", phase, message)


def _has_account(config: dict[str, str]) -> bool:
    return bool(config["userId"] and config["accountKey"] and config["studioName"])


def _studio(config: dict[str, str]):
    # The SDK reads its credentials from the environment
    os.environ["LIGHTNING_USER_ID"] = config["userId"]
    os.environ["LIGHTNING_API_KEY"] = config["accountKey"]

    from lightning_sdk import Studio

    teamspace = config["teamspace"] or None
    owner = config["owner"] or None

    # Keyword names have shifted between SDK releases — try the current
    # form first, then the combined "owner/teamspace" form
    attempts = []

    if teamspace and owner:
        attempts.append({"teamspace": teamspace, "user": owner})
        attempts.append({"teamspace": f"{owner}/{teamspace}"})
    elif teamspace:
        attempts.append({"teamspace": teamspace})

    attempts.append({})

    last_error: Exception | None = None

    for kwargs in attempts:
        try:
            return Studio(config["studioName"], **kwargs)
        except Exception as error:
            last_error = error

    raise RuntimeError(f"Could not find the Studio: {last_error}")


def _studio_status(config: dict[str, str]) -> str:
    status = _studio(config).status

    return getattr(status, "name", None) or str(status)


async def _start_sequence(config: dict[str, str]) -> None:
    try:
        from lightning_sdk import Machine

        _set_phase("starting", "Starting the Studio on a T4 GPU…")
        studio = await asyncio.to_thread(_studio, config)
        status = str(getattr(studio.status, "name", studio.status)).lower()

        if "running" not in status:
            await asyncio.to_thread(studio.start, Machine.T4)

        _set_phase("launching", "Launching the hologram server…")
        await asyncio.to_thread(studio.run, LAUNCH_COMMAND)

        _set_phase(
            "loading",
            "Loading models — the first start can take several minutes…",
        )

        deadline = time.monotonic() + READY_TIMEOUT_SECONDS

        while time.monotonic() < deadline:
            if (await check_endpoint())["reachable"]:
                _set_phase("ready", "Generator online.")
                return

            await asyncio.sleep(READY_POLL_SECONDS)

        _set_phase(
            "error",
            "The Studio started but the endpoint never answered. Check that "
            "port 8000 is public and the endpoint URL is right, then look at "
            "server.log in the Studio.",
        )
    except Exception as error:
        _set_phase("error", f"Couldn't start the Studio: {error}")


async def _stop_sequence(config: dict[str, str]) -> None:
    try:
        _set_phase("stopping", "Stopping the Studio…")
        studio = await asyncio.to_thread(_studio, config)
        await asyncio.to_thread(studio.stop)
        _set_phase("stopped", "Studio stopped — the T4 is no longer billing.")
    except Exception as error:
        _set_phase("error", f"Couldn't stop the Studio: {error}")


# --- routes --------------------------------------------------------------

router = APIRouter(prefix="/generator", tags=["generator"])


class ConfigUpdate(BaseModel):
    endpointUrl: str | None = None
    endpointKey: str | None = None
    userId: str | None = None
    accountKey: str | None = None
    studioName: str | None = None
    teamspace: str | None = None
    owner: str | None = None


def _public_config(config: dict[str, str]) -> dict[str, Any]:
    public = {
        key: value for key, value in config.items() if key not in _SECRET_FIELDS
    }

    for key in _SECRET_FIELDS:
        public[f"{key}Set"] = bool(config[key])

    return public


@router.get("/status")
async def status() -> dict[str, Any]:
    config = load_config()
    endpoint = await check_endpoint()
    studio_status = None
    studio_error = None

    if _has_account(config):
        try:
            studio_status = await asyncio.to_thread(_studio_status, config)
        except Exception as error:
            studio_error = str(error)

    return {
        "endpoint": endpoint,
        "config": _public_config(config),
        "canControlStudio": _has_account(config),
        "studioStatus": studio_status,
        "studioError": studio_error,
        "operation": dict(_operation),
    }


@router.put("/config")
async def update_config(update: ConfigUpdate) -> dict[str, Any]:
    config = load_config()

    for key, value in update.model_dump(exclude_none=True).items():
        # Blank secrets mean "keep the saved one" — the form never sees them
        if key in _SECRET_FIELDS and not value.strip():
            continue

        config[key] = value.strip()

    _save_config(config)

    return _public_config(config)


@router.post("/studio/start")
async def start_studio() -> dict[str, Any]:
    global _operation_task

    config = load_config()

    if not _has_account(config):
        raise HTTPException(
            status_code=400,
            detail="Add your Lightning user ID, API key and Studio name first.",
        )

    if _operation_task and not _operation_task.done():
        raise HTTPException(status_code=409, detail="A start/stop is already in progress.")

    _operation_task = asyncio.create_task(_start_sequence(config))

    return dict(_operation)


@router.post("/studio/stop")
async def stop_studio() -> dict[str, Any]:
    global _operation_task

    config = load_config()

    if not _has_account(config):
        raise HTTPException(
            status_code=400,
            detail="Add your Lightning user ID, API key and Studio name first.",
        )

    if _operation_task and not _operation_task.done():
        _operation_task.cancel()

    _operation_task = asyncio.create_task(_stop_sequence(config))

    return dict(_operation)
