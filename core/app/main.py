# Standard library imports
import asyncio
import json
import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager


# FastAPI imports
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse


# Map API imports
from intelligence.routes import router as maps_router


# Intelligence API imports
from intelligence.news.routes import (
    router as news_intelligence_router,
)


# Data validation imports
from pydantic import BaseModel, Field


# JARVIS AI logic
from app.llm import ask_jarvis


# System telemetry
from app.system import router as system_router

from app.telemetry import (
    format_status_summary,
    get_latest_snapshot,
    router as telemetry_router,
    start_background_refresh,
)

from app.latency import llm_latency
from app.log_buffer import install_log_buffer


# Start background telemetry collection alongside the application
@asynccontextmanager
async def lifespan(
    app: FastAPI,
):
    install_log_buffer()
    start_background_refresh()

    yield


# Create the FastAPI application
app = FastAPI(
    title="JARVIS Core",
    description="Backend intelligence and orchestration service for JARVIS.",
    version="0.2.0",
    lifespan=lifespan,
)

app.include_router(
    maps_router,
)

app.include_router(
    news_intelligence_router,
)

app.include_router(
    system_router,
)

app.include_router(
    telemetry_router,
)

logger = logging.getLogger(__name__)


# Allow Cortex to communicate with Core during development
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Define the request format for chat commands
class ChatRequest(BaseModel):
    message: str = Field(
        min_length=1,
        max_length=10_000,
    )


# Define the response format for normal chat requests
class ChatResponse(BaseModel):
    response: str


# Format data using the Server-Sent Events protocol
def create_sse_event(
    event_type: str,
    data: dict[str, object],
) -> str:
    payload = json.dumps(data)

    return f"event: {event_type}\ndata: {payload}\n\n"


# Provide basic information about JARVIS Core
@app.get("/")
async def root() -> dict[str, str]:
    return {
        "system": "JARVIS Core",
        "status": "online",
        "message": "Core systems operational.",
    }


# Provide a health check for Cortex and Docker
@app.get("/health")
async def health() -> dict[str, str]:
    return {
        "status": "online",
        "system": "JARVIS Core",
        "version": app.version,
    }


# Process a command and return one complete response
@app.post(
    "/chat",
    response_model=ChatResponse,
)
async def chat(request: ChatRequest) -> ChatResponse:
    # Clean the incoming command
    message = request.message.strip()

    # Reject commands that contain only spaces
    if not message:
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty.",
        )

    try:
        # Run the synchronous AI function without blocking FastAPI,
        # timing it so JARVIS's own latency trend stays current
        with llm_latency.measure():
            status_summary = format_status_summary(
                get_latest_snapshot(),
            )

            response_text = await ask_jarvis(
                message,
                system_status=status_summary,
            )

        logger.info(
            "Chat command processed in %.0fms (%d chars in, %d chars out).",
            (llm_latency.latest_ms or 0),
            len(message),
            len(response_text),
        )

        # Return the completed AI response
        return ChatResponse(
            response=response_text,
        )

    except Exception as error:
        # Return a useful API error when the AI request fails
        logger.error(
            "Chat command failed: %s",
            error,
        )

        raise HTTPException(
            status_code=503,
            detail=f"JARVIS could not generate a response: {error}",
        ) from error


# Process a command while streaming progress events to Cortex
@app.post("/chat/stream")
async def stream_chat(
    request: ChatRequest,
) -> StreamingResponse:
    # Clean the incoming command
    message = request.message.strip()

    # Generate the events that Cortex will receive
    async def generate_events() -> AsyncGenerator[str, None]:
        # Reject commands that contain only spaces
        if not message:
            yield create_sse_event(
                "stream_error",
                {
                    "message": "Message cannot be empty.",
                },
            )
            return

        try:
            # Tell Cortex that Core received the command
            yield create_sse_event(
                "command_received",
                {
                    "message": message,
                },
            )

            # Tell Cortex that JARVIS is thinking
            yield create_sse_event(
                "state_changed",
                {
                    "state": "thinking",
                    "message": "Analyzing your command.",
                },
            )

            # Await the asynchronous AI function, timing it so
            # JARVIS's own latency trend stays current
            with llm_latency.measure():
                status_summary = format_status_summary(
                    get_latest_snapshot(),
                )

                response_text = await ask_jarvis(
                    message,
                    system_status=status_summary,
                )

            # Tell Cortex that the response is beginning
            yield create_sse_event(
                "response_started",
                {
                    "state": "speaking",
                },
            )

            # Split the response so Cortex can display it progressively
            words = response_text.split()

            # Send one response chunk at a time
            for index, word in enumerate(words):
                content = word if index == 0 else f" {word}"

                yield create_sse_event(
                    "response_chunk",
                    {
                        "content": content,
                    },
                )

                # Add a small delay for the visible typing effect
                await asyncio.sleep(0.03)

            # Tell Cortex that the complete response has been delivered
            yield create_sse_event(
                "response_finished",
                {
                    "response": response_text,
                    "state": "idle",
                },
            )

            logger.info(
                "Streamed chat command processed in %.0fms (%d chars in, %d chars out).",
                (llm_latency.latest_ms or 0),
                len(message),
                len(response_text),
            )

        except asyncio.CancelledError:
            # Stop processing if Cortex closes the connection
            raise

        except Exception as error:
            logger.error(
                "Streamed chat command failed: %s",
                error,
            )

            # Send failures through the event stream
            yield create_sse_event(
                "stream_error",
                {
                    "message": str(error),
                },
            )

    # Return the event stream to Cortex
    return StreamingResponse(
        generate_events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )