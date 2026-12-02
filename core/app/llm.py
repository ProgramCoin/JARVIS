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


# Low-level chat completion against the local LLM. Shared by ask_jarvis
# (the JARVIS-persona chat assistant) and by other modules — e.g. Ultron's
# research pipeline — that need their own system prompts and token budgets
# without adopting the chat persona.
async def complete(
    messages: list[dict[str, str]],
    *,
    temperature: float = 0.7,
    max_tokens: int = 500,
) -> str:
    # top_p / top_k / min_p are Qwen3-2507's published sampling settings
    # for the non-thinking model — they noticeably cut the repetition and
    # drift a bare temperature sampler produces on a 4B. top_k / min_p
    # aren't OpenAI-standard, so they ride along in extra_body (llama.cpp
    # reads them).
    response = await client.chat.completions.create(
        model=LLM_MODEL,
        messages=messages,
        temperature=temperature,
        max_tokens=max_tokens,
        top_p=0.8,
        extra_body={"top_k": 20, "min_p": 0.0},
    )

    answer = response.choices[0].message.content

    if not answer:
        raise RuntimeError("The local LLM returned an empty response.")

    return answer.strip()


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

    return await complete(messages, temperature=0.7, max_tokens=500)