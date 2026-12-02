# Features that work across Ultron profiles:
#   - compare: a cited side-by-side of two profiles — where they agree,
#     where they differ, what only one covers
#   - ask all: one question answered from every finished profile at once
# Citations are prefixed per profile in compare ([A3], [B5]) and numbered
# per excerpt in ask-all ([1], [2]) like the single-profile Q&A.

import asyncio
import re

from app.llm import complete

from . import retrieval, storage
from .errors import ProfileNotFoundError
from .json_utils import parse_json_array
from .prompts import QA_SYSTEM_PROMPT


COMPARE_FINDINGS_CHARS = 5000

COMPARE_SYSTEM_PROMPT = """
You are comparing two research profiles, A and B, from their findings.
Citations look like [A3] (source 3 of profile A) or [B5].

Respond with ONLY a JSON array, no other text, holding exactly one
object shaped as:
{"summary": "2-3 sentences on how the two relate",
 "agreements": ["point both support [A1][B2]"],
 "differences": ["where they differ or conflict [A3][B4]"],
 "onlyA": ["something only A covers [A5]"],
 "onlyB": ["something only B covers [B6]"]}

Give 2-5 specific points per list (fewer if there genuinely are fewer).
End every point with its citations, copied exactly. Use only what the
findings state.
"""

_CITATION = re.compile(r"\[(\d+)\]")


def _profile_block(label: str, profile: dict) -> str:
    subtopics = [s for s in storage.list_subtopics(profile["id"]) if s.get("finding")]
    per = max(400, COMPARE_FINDINGS_CHARS // max(1, len(subtopics)))

    parts = [f"Profile {label}: {profile['subject']} (goal: {profile['goal']})"]

    for subtopic in subtopics:
        finding = _CITATION.sub(rf"[{label}\1]", subtopic["finding"][:per])
        parts.append(f"- {subtopic['title']}: {finding}")

    return "\n".join(parts)


def _source_map(profile_id: str) -> dict[int, dict]:
    return {
        source["number"]: {"title": source["title"], "url": source["url"], "domain": source["domain"]}
        for source in storage.list_sources(profile_id)
        if source.get("number") is not None
    }


async def compare_profiles(profile_a: str, profile_b: str) -> dict:
    a = await asyncio.to_thread(storage.get_profile, profile_a)
    b = await asyncio.to_thread(storage.get_profile, profile_b)

    if a is None or b is None:
        raise ProfileNotFoundError("One of those profiles was not found.")

    block_a = await asyncio.to_thread(_profile_block, "A", a)
    block_b = await asyncio.to_thread(_profile_block, "B", b)

    raw = await complete(
        [
            {"role": "system", "content": COMPARE_SYSTEM_PROMPT},
            {"role": "user", "content": f"{block_a}\n\n{block_b}"},
        ],
        temperature=0.3,
        max_tokens=1400,
    )

    parsed = next((item for item in parse_json_array(raw) if isinstance(item, dict)), None)

    def points(key: str) -> list[str]:
        values = (parsed or {}).get(key) or []
        return [str(value) for value in values if isinstance(value, str)][:6]

    return {
        "profileA": {"id": a["id"], "subject": a["subject"]},
        "profileB": {"id": b["id"], "subject": b["subject"]},
        "summary": str((parsed or {}).get("summary") or raw.strip()[:600]),
        "agreements": points("agreements"),
        "differences": points("differences"),
        "onlyA": points("onlyA"),
        "onlyB": points("onlyB"),
        "sourcesA": await asyncio.to_thread(_source_map, a["id"]),
        "sourcesB": await asyncio.to_thread(_source_map, b["id"]),
    }


# --- ask across every profile ------------------------------------------------

MAX_EXCERPTS = 8
PER_PROFILE = 3
EXCERPT_CHARS = 600


async def ask_all(question: str) -> dict:
    profiles = [
        profile
        for profile in await asyncio.to_thread(storage.list_profiles)
        if profile["status"] == "ready"
    ]

    excerpts: list[dict] = []

    for profile in profiles:
        chunks = (await retrieval._select_chunks(profile["id"], question))[:PER_PROFILE]

        if not chunks:
            continue

        sources = await asyncio.to_thread(
            storage.get_sources_by_ids, list({chunk["source_id"] for chunk in chunks}),
        )

        for chunk in chunks:
            source = sources.get(chunk["source_id"])

            if source:
                excerpts.append(
                    {"profile": profile, "source": source, "content": chunk["content"][:EXCERPT_CHARS]},
                )

    if not excerpts:
        return {"answer": "None of your research covers that yet.", "citations": []}

    # Spread the excerpt budget across profiles rather than letting the
    # first ones fill it
    excerpts.sort(key=lambda entry: [p["id"] for p in profiles].index(entry["profile"]["id"]))
    excerpts = excerpts[:MAX_EXCERPTS]

    numbered = "\n\n".join(
        f'[{index}] ({entry["profile"]["subject"]}) {entry["source"]["title"]}\n{entry["content"]}'
        for index, entry in enumerate(excerpts, start=1)
    )

    answer = await complete(
        [
            {"role": "system", "content": QA_SYSTEM_PROMPT},
            {"role": "user", "content": f"Question: {question}\n\nSource excerpts:\n{numbered}"},
        ],
        temperature=0.2,
        max_tokens=600,
    )

    cited = sorted({int(n) for n in _CITATION.findall(answer) if 1 <= int(n) <= len(excerpts)})

    return {
        "answer": answer,
        "citations": [
            {
                "number": number,
                "profileId": excerpts[number - 1]["profile"]["id"],
                "profileSubject": excerpts[number - 1]["profile"]["subject"],
                "title": excerpts[number - 1]["source"]["title"],
                "url": excerpts[number - 1]["source"]["url"],
            }
            for number in (cited or range(1, len(excerpts) + 1))
        ],
    }
