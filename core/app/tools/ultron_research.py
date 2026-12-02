# Lets JARVIS answer from the user's own Ultron research. Picks the
# finished research profile(s) that best match the question (or the
# topic the model names), pulls the most relevant passages from their
# sources with Ultron's hybrid keyword + meaning search, and returns them
# with source titles/URLs so the reply can cite them.

import asyncio
import re


MAX_PROFILES = 2
MAX_EXCERPTS = 6
EXCERPT_CHARS = 600

_WORD = re.compile(r"[a-z0-9]{3,}")


def _words(text: str) -> set[str]:
    return set(_WORD.findall(text.lower()))


async def search_research(question: str, topic: str | None = None) -> dict:
    # Imported here, not at module top: Ultron's retrieval imports
    # app.llm, which imports this tool registry — a top-level import
    # would be circular
    from ultron import retrieval, storage

    profiles = [
        profile
        for profile in await asyncio.to_thread(storage.list_profiles)
        if profile["status"] == "ready"
    ]

    if not profiles:
        return {"error": "There are no finished Ultron research profiles yet."}

    # Rank profiles by word overlap between their subject/goal and the
    # topic (or the question itself)
    wanted = _words(f"{topic or ''} {question}")

    ranked = sorted(
        profiles,
        key=lambda profile: len(
            wanted & _words(f"{profile['subject']} {profile['goal']}"),
        ),
        reverse=True,
    )

    best_score = len(wanted & _words(f"{ranked[0]['subject']} {ranked[0]['goal']}"))

    if best_score == 0:
        return {
            "error": "None of the Ultron research matches that question.",
            "available_research": [profile["subject"] for profile in profiles],
        }

    chosen = ranked[:MAX_PROFILES]
    excerpts: list[dict] = []

    for profile in chosen:
        chunks = await retrieval._select_chunks(profile["id"], question)

        if not chunks:
            continue

        sources = await asyncio.to_thread(
            storage.get_sources_by_ids,
            list({chunk["source_id"] for chunk in chunks}),
        )

        for chunk in chunks:
            source = sources.get(chunk["source_id"])

            if source is None:
                continue

            excerpts.append(
                {
                    "research": profile["subject"],
                    "source": source["title"],
                    "url": source["url"],
                    "text": chunk["content"][:EXCERPT_CHARS],
                },
            )

    if not excerpts:
        return {"error": "The research didn't contain anything relevant to that."}

    return {
        "research_used": [profile["subject"] for profile in chosen],
        "excerpts": excerpts[:MAX_EXCERPTS],
        "instructions": (
            "Answer from these excerpts only, and mention which source each "
            "point comes from by its title."
        ),
    }
