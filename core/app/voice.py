# Talks to the self-hosted XTTS-v2 voice service (see voice-service/) to
# render JARVIS's replies in the user's own cloned voice. A single-voice
# integration — that service clones from one fixed reference sample, no
# per-request voice selection.

# Standard library imports
import os


# HTTP client
import httpx


TTS_SERVICE_URL = os.getenv(
    "TTS_SERVICE_URL",
    "http://jarvis-tts:8100",
)


# Renders text as speech in JARVIS's cloned voice, returning raw WAV bytes
async def synthesize_speech(text: str) -> bytes:
    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(
            f"{TTS_SERVICE_URL}/speak",
            json={
                "text": text,
            },
        )

    response.raise_for_status()

    return response.content
