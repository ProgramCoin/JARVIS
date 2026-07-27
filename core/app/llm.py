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


async def ask_jarvis(user_message: str) -> str:
    """
    Send a user message to the local Qwen model.
    """

    if not user_message.strip():
        raise ValueError("Message cannot be empty.")

    response = await client.chat.completions.create(
        model=LLM_MODEL,
        messages=[
            {
                "role": "system",
                "content": JARVIS_SYSTEM_PROMPT,
            },
            {
                "role": "user",
                "content": user_message,
            },
        ],
        temperature=0.7,
        max_tokens=500,
    )

    answer = response.choices[0].message.content

    if not answer:
        raise RuntimeError("Qwen returned an empty response.")

    return answer.strip()