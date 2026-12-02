# Turns a raw provider search result into stored sources + FTS chunks.
# Pure text/storage plumbing — no network calls, no LLM calls, no
# orchestration decisions.

# Standard library imports
import re
import uuid
from datetime import datetime, timezone


# Storage and provider types
from . import storage
from .providers.base import SearchResult
from .source_quality import domain_of


# Target chunk size for FTS indexing — large enough to give the LLM
# meaningful context per excerpt, small enough to keep Q&A prompts bounded
MAX_CHUNK_CHARS = 1200

# Hard cap on how much of one source's content gets ingested — Tavily can
# return very large raw_content (a full PDF has been observed at ~1MB);
# this keeps one oversized source from dominating a profile's storage/index
MAX_CONTENT_CHARS = 50_000


# Split into paragraphs, then greedily pack them into chunks close to
# MAX_CHUNK_CHARS. No overlap between chunks — unlike embedding search,
# keyword FTS doesn't meaningfully benefit from overlapping windows.
def chunk_text(text: str) -> list[str]:
    paragraphs = [
        paragraph.strip()
        for paragraph in re.split(r"\n\s*\n", text)
        if paragraph.strip()
    ]

    chunks: list[str] = []
    current = ""

    for paragraph in paragraphs:
        if len(paragraph) > MAX_CHUNK_CHARS:
            if current:
                chunks.append(current)
                current = ""

            for start in range(0, len(paragraph), MAX_CHUNK_CHARS):
                chunks.append(paragraph[start : start + MAX_CHUNK_CHARS])

            continue

        candidate = f"{current}\n\n{paragraph}" if current else paragraph

        if len(candidate) > MAX_CHUNK_CHARS and current:
            chunks.append(current)
            current = paragraph
        else:
            current = candidate

    if current:
        chunks.append(current)

    return chunks


# Store one search result as a source + its FTS chunks. Returns the new
# source id, or None if the result had no usable content or this profile
# already has a source with the same URL.
def ingest_result(
    *,
    profile_id: str,
    subtopic_id: str,
    result: SearchResult,
) -> str | None:
    content = (result.raw_content or result.content or "").strip()

    if not content:
        return None

    content = content[:MAX_CONTENT_CHARS]

    source_id = str(uuid.uuid4())
    fetched_at = datetime.now(timezone.utc).isoformat()

    inserted = storage.create_source(
        id=source_id,
        profile_id=profile_id,
        subtopic_id=subtopic_id,
        url=result.url,
        domain=domain_of(result.url),
        title=result.title,
        fetched_at=fetched_at,
        relevance_score=result.score,
        content_char_count=len(content),
    )

    if not inserted:
        return None

    for chunk in chunk_text(content):
        storage.insert_chunk(
            profile_id=profile_id,
            source_id=source_id,
            subtopic_id=subtopic_id,
            content=chunk,
        )

    return source_id
