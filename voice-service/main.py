# Self-hosted voice-output service, Kokoro edition. Loads Kokoro-82M
# once at startup and renders text to speech on the CPU, faster than
# real time. The output gets a light ffmpeg pass (see JARVIS_VOICE_FILTER)
# for a subtle processed-AI character — Kokoro is already fairly natural,
# so this is a whisper of shaping, not a costume.
#
# Called by the main jarvis backend's app/voice.py.

import asyncio
import io
import logging
import os
import subprocess
import tempfile
from contextlib import asynccontextmanager

import soundfile as sf
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field


logger = logging.getLogger("uvicorn.error")


KOKORO_VOICE = os.getenv("KOKORO_VOICE", "bm_george")
KOKORO_LANG = os.getenv("KOKORO_LANG", "en-gb")
KOKORO_SPEED = float(os.getenv("KOKORO_SPEED", "1.0"))

MODEL_DIR = os.getenv("KOKORO_MODEL_DIR", "/app/models")
MODEL_PATH = os.path.join(MODEL_DIR, "kokoro-v1.0.onnx")
VOICES_PATH = os.path.join(MODEL_DIR, "voices-v1.0.bin")


# Optional gentle shaping: trim sub-bass, a small presence nudge for
# clarity, soft levelling, a safety ceiling. No echo, no aggressive EQ.
# Set VOICE_FILTER=off in compose.yaml to skip it entirely and serve
# raw Kokoro — no rebuild needed, just recreate the container.
JARVIS_VOICE_FILTER = (
    "highpass=f=70,"
    "equalizer=f=3200:t=q:w=1.4:g=1.5,"
    "acompressor=threshold=-20dB:ratio=2.5:attack=8:release=180:makeup=1.5,"
    "alimiter=limit=0.97"
)

VOICE_FILTER_ENABLED = os.getenv("VOICE_FILTER", "on").strip().lower() not in (
    "off",
    "0",
    "false",
    "none",
    "",
)


kokoro = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global kokoro

    from kokoro_onnx import Kokoro

    logger.info("Loading Kokoro voice %s ...", KOKORO_VOICE)
    kokoro = Kokoro(MODEL_PATH, VOICES_PATH)
    logger.info("Kokoro ready.")

    yield


app = FastAPI(
    title="JARVIS Voice Service",
    description="Local Kokoro-82M text-to-speech with a light JARVIS voice filter.",
    lifespan=lifespan,
)


class SpeakRequest(BaseModel):
    text: str = Field(
        min_length=1,
        max_length=10_000,
    )


@app.get("/health")
async def health() -> dict[str, str]:
    return {
        "status": "ready" if kokoro is not None else "loading",
    }


def _synthesize(text: str) -> bytes:
    samples, sample_rate = kokoro.create(
        text,
        voice=KOKORO_VOICE,
        speed=KOKORO_SPEED,
        lang=KOKORO_LANG,
    )

    # Kokoro -> in-memory 16-bit WAV (soundfile writes correct headers)
    raw = io.BytesIO()
    sf.write(raw, samples, sample_rate, format="WAV", subtype="PCM_16")

    if not VOICE_FILTER_ENABLED:
        return raw.getvalue()

    # ffmpeg: apply the voice filter, output to a real file (a piped WAV
    # leaves the RIFF/data size fields unset, which some browsers reject)
    fd, out_path = tempfile.mkstemp(suffix=".wav")
    os.close(fd)

    try:
        subprocess.run(
            [
                "ffmpeg",
                "-hide_banner",
                "-loglevel", "error",
                "-y",
                "-i", "pipe:0",
                "-af", JARVIS_VOICE_FILTER,
                "-f", "wav",
                out_path,
            ],
            input=raw.getvalue(),
            check=True,
            capture_output=True,
        )

        with open(out_path, "rb") as filtered:
            return filtered.read()
    finally:
        os.remove(out_path)


@app.post("/speak")
async def speak(request: SpeakRequest) -> Response:
    if kokoro is None:
        raise HTTPException(
            status_code=503,
            detail="The voice model is still loading.",
        )

    try:
        audio_bytes = await asyncio.to_thread(_synthesize, request.text)
    except subprocess.CalledProcessError as error:
        logger.error(
            "Voice filter failed: %s",
            error.stderr.decode("utf-8", "replace"),
        )
        raise HTTPException(
            status_code=500,
            detail="Voice synthesis failed.",
        ) from error

    return Response(
        content=audio_bytes,
        media_type="audio/wav",
    )
