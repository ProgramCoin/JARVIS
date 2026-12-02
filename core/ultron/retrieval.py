# FTS5 query construction + answer assembly for retrieval-based Q&A.
# Read-only: no writes, no orchestration decisions — a pure function of
# (profile_id, question).

# Standard library imports
import asyncio
import re


# JARVIS LLM client
from app.llm import complete


# Ultron internals
from . import embeddings, storage
from .errors import ProfileNotFoundError, ProfileNotReadyError
from .prompts import QA_SYSTEM_PROMPT


# Small stopword set — just enough to keep common question words from
# diluting an already-small keyword index; not meant to be exhaustive
_STOPWORDS = {
    "how", "does", "do", "did", "the", "a", "an", "what", "when", "where",
    "why", "who", "which", "this", "that", "these", "those", "with",
    "from", "into", "about", "your", "and", "or", "is", "are", "was",
    "were", "can", "could", "would", "should", "will", "for", "of", "in",
    "on", "at", "to", "it", "its", "be", "explain", "tell", "me",
}

MAX_CHUNKS = 8
MAX_CHUNKS_PER_SOURCE = 2

# Hybrid retrieval: candidates pulled from each method before fusion,
# the standard reciprocal-rank-fusion constant, and how many unembedded
# chunks one question may embed on the way (older profiles backfill
# gradually over their first few questions)
CANDIDATES_PER_METHOD = 30
RRF_K = 60
LAZY_EMBED_LIMIT = 400
EXCERPT_CHAR_LIMIT = 600
CITATION_SNIPPET_CHARS = 300


def _build_fts_query(question: str) -> str:
    tokens = re.findall(r"\w+", question.lower())

    filtered = [
        token for token in tokens
        if len(token) >= 3 and token not in _STOPWORDS
    ]

    if not filtered:
        filtered = [token for token in tokens if len(token) >= 2]

    if not filtered:
        return '""'

    return " OR ".join(f'"{token}"' for token in filtered)


# Hybrid retrieval: keyword (FTS/BM25) candidates and meaning-based
# (embedding) candidates, merged with reciprocal-rank fusion so a chunk
# ranked well by either method surfaces, and one ranked well by both
# surfaces first. Without the embedding service this is plain FTS.
async def _hybrid_candidates(profile_id: str, question: str) -> list[dict]:
    fts_rows = await asyncio.to_thread(
        storage.search_chunks,
        profile_id,
        _build_fts_query(question),
        CANDIDATES_PER_METHOD,
    )

    # Embed any chunks still missing a vector (profiles researched before
    # embeddings existed), bounded so one question never stalls for long
    await embeddings.embed_missing_chunks(profile_id, LAZY_EMBED_LIMIT)

    vector_rowids = await embeddings.rank_chunks(
        profile_id, question, CANDIDATES_PER_METHOD,
    )

    scores: dict[int, float] = {}

    for rank, row in enumerate(fts_rows):
        scores[row["rowid"]] = scores.get(row["rowid"], 0.0) + 1 / (RRF_K + rank)

    for rank, rowid in enumerate(vector_rowids):
        scores[rowid] = scores.get(rowid, 0.0) + 1 / (RRF_K + rank)

    rows_by_id = {row["rowid"]: row for row in fts_rows}
    missing = [rowid for rowid in vector_rowids if rowid not in rows_by_id]

    if missing:
        rows_by_id.update(
            await asyncio.to_thread(storage.get_chunks_by_rowids, missing),
        )

    ranked = sorted(scores, key=scores.get, reverse=True)

    return [rows_by_id[rowid] for rowid in ranked if rowid in rows_by_id]


# Retrieve up to MAX_CHUNKS matching chunks, capped at MAX_CHUNKS_PER_SOURCE
# per source so one long page can't monopolize every slot
async def _select_chunks(profile_id: str, question: str) -> list[dict]:
    candidates = await _hybrid_candidates(profile_id, question)

    per_source_count: dict[str, int] = {}
    selected = []

    for row in candidates:
        source_id = row["source_id"]
        count = per_source_count.get(source_id, 0)

        if count >= MAX_CHUNKS_PER_SOURCE:
            continue

        per_source_count[source_id] = count + 1
        selected.append(row)

        if len(selected) >= MAX_CHUNKS:
            break

    return selected


async def answer_question(profile_id: str, question: str) -> dict:
    profile = await asyncio.to_thread(storage.get_profile, profile_id)

    if profile is None:
        raise ProfileNotFoundError(f"Profile {profile_id} was not found.")

    if profile["status"] != "ready":
        raise ProfileNotReadyError(
            "This profile is not ready for questions yet.",
        )

    selected_chunks = await _select_chunks(profile_id, question)

    if not selected_chunks:
        return {
            "answer": (
                "I don't have enough research on this profile to answer "
                "that."
            ),
            "citations": [],
        }

    source_ids = list({row["source_id"] for row in selected_chunks})

    sources_by_id = await asyncio.to_thread(
        storage.get_sources_by_ids,
        source_ids,
    )

    excerpts = []

    for row in selected_chunks:
        source = sources_by_id.get(row["source_id"])

        if source is None:
            continue

        excerpts.append(
            {
                "source": source,
                "content": row["content"][:EXCERPT_CHAR_LIMIT],
            },
        )

    numbered_excerpts = "\n\n".join(
        f'[{index}] {entry["source"]["title"]} ({entry["source"]["url"]})\n'
        f'{entry["content"]}'
        for index, entry in enumerate(excerpts, start=1)
    )

    messages = [
        {"role": "system", "content": QA_SYSTEM_PROMPT},
        {
            "role": "user",
            "content": (
                f"Question: {question}\n\n"
                f"Source excerpts:\n{numbered_excerpts}"
            ),
        },
    ]

    answer_text = await complete(messages, temperature=0.2, max_tokens=500)

    cited_numbers: list[int] = []
    seen: set[int] = set()

    for match in re.findall(r"\[(\d+)\]", answer_text):
        number = int(match)

        if number not in seen and 1 <= number <= len(excerpts):
            seen.add(number)
            cited_numbers.append(number)

    # If the model emitted no bracket markers, fall back to returning
    # every assembled excerpt as a citation rather than none — still
    # grounded, just unfiltered
    if not cited_numbers:
        cited_numbers = list(range(1, len(excerpts) + 1))

    citations = [
        {
            "sourceId": excerpts[number - 1]["source"]["id"],
            "title": excerpts[number - 1]["source"]["title"],
            "url": excerpts[number - 1]["source"]["url"],
            "snippet": excerpts[number - 1]["content"][:CITATION_SNIPPET_CHARS],
        }
        for number in cited_numbers
    ]

    return {"answer": answer_text, "citations": citations}
