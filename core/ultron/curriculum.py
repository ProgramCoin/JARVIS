# Builds a curriculum from a profile's condensed subtopic findings — never
# from raw source content, to stay well within the LLM's context window.
# Standalone and independently callable; the orchestrator calls this as
# its final pipeline stage, but nothing here depends on orchestrator
# internals.

# Standard library imports
import asyncio
import json
from datetime import datetime, timezone


# JARVIS LLM client
from app.llm import complete


# Ultron internals
from . import storage
from .citations import cited_numbers, clean_citations
from .json_utils import parse_json_array
from .prompts import (
    CURRICULUM_SYSTEM_PROMPT,
    GLOSSARY_SYSTEM_PROMPT,
    QUIZ_SYSTEM_PROMPT,
)


# Total finding text sent in one curriculum call, shared evenly across
# subtopics: ~3000 tokens, leaving the rest of the 8192 window for the
# prompt and the module output below. Few subtopics get more of each
# (now much longer, cited) finding; many get less, within bounds. The
# full findings stay in the database either way.
FINDINGS_CHAR_BUDGET = 12000
MIN_FINDING_CHARS = 1100
MAX_FINDING_CHARS = 2600

# Fallback sources per referenced subtopic, used only when a module's
# text carries no citations of its own
SOURCES_PER_MODULE = 2

# Token budget scales with subtopic count — a fixed budget was getting
# truncated mid-array for "deep" profiles (10 subtopics), which produced
# invalid JSON and fell back to showing raw text. ~380 tokens covers one
# module's title/objective/summary/4-6 cited key points/refs with
# headroom; capped under the 8192 context window shared with the prompt.
TOKENS_PER_MODULE = 380
MIN_CURRICULUM_TOKENS = 1000
MAX_CURRICULUM_TOKENS = 3800


async def _resolve_source_ids(
    refs: list,
    findings: list[dict],
) -> list[str]:
    source_ids: list[str] = []

    for ref in refs:
        try:
            ref_index = int(ref) - 1
        except (TypeError, ValueError):
            continue

        if not (0 <= ref_index < len(findings)):
            continue

        subtopic_id = findings[ref_index]["id"]

        top_sources = await asyncio.to_thread(
            storage.top_sources_for_subtopic,
            subtopic_id,
            SOURCES_PER_MODULE,
        )

        source_ids.extend(source["id"] for source in top_sources)

    return source_ids


async def generate_curriculum(profile_id: str) -> None:
    subtopics = await asyncio.to_thread(storage.list_subtopics, profile_id)
    findings = [s for s in subtopics if s.get("finding")]

    if not findings:
        return

    sources = await asyncio.to_thread(storage.list_sources, profile_id)
    source_id_by_number = {
        source["number"]: source["id"]
        for source in sources
        if source.get("number") is not None
    }
    valid_numbers = set(source_id_by_number)

    finding_chars = max(
        MIN_FINDING_CHARS,
        min(MAX_FINDING_CHARS, FINDINGS_CHAR_BUDGET // len(findings)),
    )

    numbered_parts = [
        f'Subtopic {index}: {subtopic["title"]}\n'
        f'{subtopic["finding"][:finding_chars]}'
        for index, subtopic in enumerate(findings, start=1)
    ]

    messages = [
        {"role": "system", "content": CURRICULUM_SYSTEM_PROMPT},
        {"role": "user", "content": "\n\n".join(numbered_parts)},
    ]

    max_tokens = min(
        MAX_CURRICULUM_TOKENS,
        max(MIN_CURRICULUM_TOKENS, len(findings) * TOKENS_PER_MODULE),
    )

    raw = await complete(messages, temperature=0.3, max_tokens=max_tokens)
    modules = parse_json_array(raw)

    if not modules:
        # Graceful degradation for malformed model output — a small local
        # model can misformat JSON; wrap the raw text as one module
        # rather than failing the whole (otherwise-successful) job
        modules = [
            {
                "title": "Overview",
                "objective": "Review the research findings.",
                "summary": raw.strip()[:1000],
                "keyPoints": [],
                "subtopicRefs": list(range(1, len(findings) + 1)),
            },
        ]

    resolved_modules = []

    for module in modules:
        if not isinstance(module, dict):
            continue

        summary = clean_citations(str(module.get("summary", "")), valid_numbers)
        key_points = [
            clean_citations(point, valid_numbers)
            for point in module.get("keyPoints", [])
            if isinstance(point, str)
        ]

        # Prefer the sources the module actually cites; fall back to the
        # top sources of the subtopics it covers
        source_ids = [
            source_id_by_number[number]
            for number in cited_numbers(summary, *key_points)
        ]

        if not source_ids:
            source_ids = await _resolve_source_ids(
                module.get("subtopicRefs", []),
                findings,
            )

        resolved_modules.append(
            {
                "title": str(module.get("title", "Untitled")),
                "objective": str(module.get("objective", "")),
                "summary": summary,
                "keyPoints": key_points,
                "sourceIds": list(dict.fromkeys(source_ids)),
            },
        )

    # Check-your-understanding questions per module, then one glossary for
    # the whole curriculum. Each is optional: a malformed reply just
    # leaves that part out rather than failing the curriculum.
    for module in resolved_modules:
        module["quiz"] = await _generate_quiz(module, valid_numbers)

    glossary = await _generate_glossary(resolved_modules)

    await asyncio.to_thread(
        storage.save_curriculum,
        profile_id=profile_id,
        generated_at=datetime.now(timezone.utc).isoformat(),
        content_json=json.dumps(
            {"modules": resolved_modules, "glossary": glossary},
        ),
    )


def _module_text(module: dict) -> str:
    points = "\n".join(f"- {point}" for point in module["keyPoints"])

    return (
        f"Module: {module['title']}\n"
        f"Summary: {module['summary']}\n"
        f"Key points:\n{points}"
    )


async def _generate_quiz(module: dict, valid_numbers: set[int]) -> list[dict]:
    messages = [
        {"role": "system", "content": QUIZ_SYSTEM_PROMPT},
        {"role": "user", "content": _module_text(module)},
    ]

    try:
        raw = await complete(messages, temperature=0.3, max_tokens=500)
    except Exception:
        return []

    quiz = []

    for item in parse_json_array(raw):
        if (
            isinstance(item, dict)
            and isinstance(item.get("question"), str)
            and isinstance(item.get("answer"), str)
        ):
            quiz.append(
                {
                    "question": item["question"].strip(),
                    "answer": clean_citations(item["answer"].strip(), valid_numbers),
                },
            )

    return quiz[:3]


async def _generate_glossary(modules: list[dict]) -> list[dict]:
    if not modules:
        return []

    # Summaries and key points only — bounded well inside the window
    body = "\n\n".join(_module_text(module) for module in modules)[:9000]

    messages = [
        {"role": "system", "content": GLOSSARY_SYSTEM_PROMPT},
        {"role": "user", "content": body},
    ]

    try:
        raw = await complete(messages, temperature=0.2, max_tokens=1200)
    except Exception:
        return []

    glossary = [
        {
            "term": item["term"].strip(),
            "definition": item["definition"].strip(),
        }
        for item in parse_json_array(raw)
        if isinstance(item, dict)
        and isinstance(item.get("term"), str)
        and isinstance(item.get("definition"), str)
    ]

    return sorted(glossary, key=lambda entry: entry["term"].lower())[:15]


# Stored curricula: {"modules": [...], "glossary": [...]} now; a bare
# module list before quizzes/glossary existed
def parse_stored_curriculum(content_json: str) -> tuple[list[dict], list[dict]]:
    data = json.loads(content_json)

    if isinstance(data, list):
        return data, []

    return data.get("modules", []), data.get("glossary", [])
