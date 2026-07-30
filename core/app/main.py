# Standard library imports
import asyncio
import json
from collections.abc import AsyncGenerator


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


# Create the FastAPI application
app = FastAPI(
    title="JARVIS Core",
    description="Backend intelligence and orchestration service for JARVIS.",
    version="0.2.0",
)

app.include_router(
    maps_router,
)

app.include_router(
    news_intelligence_router,
)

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
        # Run the synchronous AI function without blocking FastAPI
        response_text = await ask_jarvis(message)

        # Return the completed AI response
        return ChatResponse(
            response=response_text,
        )

    except Exception as error:
        # Return a useful API error when the AI request fails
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

            # Await the asynchronous AI function
            response_text = await ask_jarvis(message)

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

        except asyncio.CancelledError:
            # Stop processing if Cortex closes the connection
            raise

        except Exception as error:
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