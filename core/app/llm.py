import os

from openai import AsyncOpenAI

from app.prompts import JARVIS_SYSTEM_PROMPT


LLM_BASE_URL = os.getenv(
    "LLM_BASE_URL",
    "http://jarvis-llm:8080/v1",
)

LLM_MODEL = os.getenv(
    "LLM_MODEL",
    "Qwen3-4B-Instruct-2507",
)

client = AsyncOpenAI(
    base_url=LLM_BASE_URL,
    api_key="local",
)


async def ask_jarvis(
    user_message: str,
    system_status: str | None = None,
) -> str:
    """
    Send a user message to the local Qwen model.

    system_status, when provided, is the current live system telemetry
    summary — the only sensor/system data JARVIS is permitted to speak
    about, per JARVIS_SYSTEM_PROMPT's rule against inventing readings.
    """

    if not user_message.strip():
        raise ValueError("Message cannot be empty.")

    messages = [
        {
            "role": "system",
            "content": JARVIS_SYSTEM_PROMPT,
        },
    ]

    if system_status:
        messages.append(
            {
                "role": "system",
                "content": (
                    "Current live system telemetry (the only system "
                    "status data you may reference):\n" + system_status
                ),
            },
        )

    messages.append(
        {
            "role": "user",
            "content": user_message,
        },
    )

    response = await client.chat.completions.create(
        model=LLM_MODEL,
        messages=messages,
        temperature=0.7,
        max_tokens=500,
    )

    answer = response.choices[0].message.content

    if not answer:
        raise RuntimeError("Qwen returned an empty response.")

    return answer.strip()