import logging
import os

from openai import AsyncOpenAI

from app.prompts import JARVIS_SYSTEM_PROMPT
from app.tools.registry import TOOL_SCHEMAS, call_tool


logger = logging.getLogger(__name__)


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

# Tool-calling rounds ask_jarvis will make before forcing a final,
# tool-free answer. One round covers the overwhelming majority of real
# requests ("what's the weather"); a couple more let a rare multi-tool
# question ("compare the weather in X and Y") resolve without looping
# forever if the model keeps calling tools.
MAX_TOOL_ROUNDS = 3


# Raw call to the local LLM — returns the message object (not just text)
# so callers can inspect tool_calls. Shared by complete() and the
# tool-calling loop below.
async def _create(
    messages: list[dict],
    *,
    temperature: float,
    max_tokens: int,
    tools: list[dict] | None = None,
):
    # top_p / top_k / min_p are Qwen3-2507's published sampling settings
    # for the non-thinking model — they noticeably cut the repetition and
    # drift a bare temperature sampler produces on a 4B. top_k / min_p
    # aren't OpenAI-standard, so they ride along in extra_body (llama.cpp
    # reads them).
    request_kwargs = {
        "model": LLM_MODEL,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "top_p": 0.8,
        "extra_body": {"top_k": 20, "min_p": 0.0},
    }

    if tools:
        request_kwargs["tools"] = tools
        request_kwargs["tool_choice"] = "auto"

    response = await client.chat.completions.create(**request_kwargs)

    return response.choices[0].message


# Low-level chat completion against the local LLM. Shared by ask_jarvis
# (the JARVIS-persona chat assistant) and by other modules — e.g. Ultron's
# research pipeline — that need their own system prompts and token budgets
# without adopting the chat persona or its tools.
async def complete(
    messages: list[dict[str, str]],
    *,
    temperature: float = 0.7,
    max_tokens: int = 500,
) -> str:
    message = await _create(
        messages,
        temperature=temperature,
        max_tokens=max_tokens,
    )

    if not message.content:
        raise RuntimeError("The local LLM returned an empty response.")

    return message.content.strip()


# Offers JARVIS's live-data tools (weather, Wikipedia, dictionary,
# currency, movies, sports — see app/tools/), executes whichever ones it
# calls, feeds the results back as tool messages, and repeats until it
# answers in plain text or MAX_TOOL_ROUNDS is exhausted.
async def _complete_with_tools(
    messages: list[dict],
    *,
    temperature: float,
    max_tokens: int,
) -> str:
    working_messages = list(messages)

    for _ in range(MAX_TOOL_ROUNDS):
        message = await _create(
            working_messages,
            temperature=temperature,
            max_tokens=max_tokens,
            tools=TOOL_SCHEMAS,
        )

        if not message.tool_calls:
            if not message.content:
                raise RuntimeError("The local LLM returned an empty response.")

            return message.content.strip()

        working_messages.append(message.model_dump(exclude_none=True))

        for tool_call in message.tool_calls:
            logger.info(
                "JARVIS tool call: %s(%s)",
                tool_call.function.name,
                tool_call.function.arguments,
            )

            result = await call_tool(
                tool_call.function.name,
                tool_call.function.arguments,
            )

            working_messages.append(
                {
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": result,
                },
            )

    # Ran out of rounds (the model kept calling tools) — ask once more
    # with no tools offered, forcing a plain-text answer from whatever
    # results it already has rather than looping indefinitely.
    final_message = await _create(
        working_messages,
        temperature=temperature,
        max_tokens=max_tokens,
    )

    return (
        final_message.content
        or "I wasn't able to complete that request, sir."
    ).strip()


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

    # Facts the user asked JARVIS to remember (see the remember_fact tool)
    try:
        from app import personal_store

        memories = personal_store.list_memories()
    except Exception:
        memories = []

    if memories:
        messages.append(
            {
                "role": "system",
                "content": (
                    "Things the user has asked you to remember about them:\n"
                    + "\n".join(f"- {memory['text']}" for memory in memories[-40:])
                ),
            },
        )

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

    return await _complete_with_tools(messages, temperature=0.7, max_tokens=500)
