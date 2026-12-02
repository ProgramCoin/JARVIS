# Meaning-based retrieval support: turns chunk text and questions into
# vectors using a small local embedding model (the jarvis-embed
# container, an OpenAI-compatible llama.cpp server running
# nomic-embed-text on CPU), stores them next to the FTS index, and ranks
# a profile's chunks by similarity to a question.
#
# Everything here fails soft: if the embedding service is down or not
# configured, callers get None / [] back and Q&A falls back to keyword
# search alone.

# Standard library imports
import asyncio
import logging
import os
import time


# Third-party imports
import httpx
import numpy as np


# Ultron internals
from . import storage


logger = logging.getLogger(__name__)


EMBEDDING_BASE_URL = os.getenv("EMBEDDING_BASE_URL", "").strip().rstrip("/")
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "nomic-embed-text-v1.5")

# nomic-embed-text is trained with task prefixes — documents and queries
# must be marked differently or similarity scores degrade noticeably
_DOCUMENT_PREFIX = "search_document: "
_QUERY_PREFIX = "search_query: "

# Inputs per request
_BATCH_SIZE = 16

# Chunks are ~1200 chars; this bounds any oversize one to the model's
# per-input token window
_MAX_INPUT_CHARS = 2000

# After a failure, skip the service for a while instead of paying a
# connection timeout on every call
_RETRY_AFTER_SECONDS = 60.0
_unavailable_until = 0.0


def is_configured() -> bool:
    return bool(EMBEDDING_BASE_URL)


async def _embed(texts: list[str]) -> np.ndarray | None:
    global _unavailable_until

    if not texts or not is_configured():
        return None

    if time.monotonic() < _unavailable_until:
        return None

    vectors: list[list[float]] = []

    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(60.0, connect=3.0),
        ) as client:
            for start in range(0, len(texts), _BATCH_SIZE):
                batch = [
                    text[:_MAX_INPUT_CHARS]
                    for text in texts[start : start + _BATCH_SIZE]
                ]

                response = await client.post(
                    f"{EMBEDDING_BASE_URL}/embeddings",
                    json={"input": batch, "model": EMBEDDING_MODEL},
                )
                response.raise_for_status()

                data = sorted(
                    response.json()["data"],
                    key=lambda item: item["index"],
                )
                vectors.extend(item["embedding"] for item in data)
    except Exception as error:
        _unavailable_until = time.monotonic() + _RETRY_AFTER_SECONDS
        logger.warning("Embedding service unavailable: %s", error)
        return None

    matrix = np.asarray(vectors, dtype=np.float32)
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms[norms == 0] = 1.0

    return matrix / norms


# Embed up to `limit` of a profile's chunks that don't have a vector yet.
# Called after each subtopic is ingested during research, and lazily
# before Q&A (which also backfills profiles researched before
# embeddings existed). Returns how many chunks were embedded.
async def embed_missing_chunks(profile_id: str, limit: int) -> int:
    if not is_configured():
        return 0

    rows = await asyncio.to_thread(
        storage.list_chunks_missing_embeddings, profile_id, limit,
    )

    if not rows:
        return 0

    matrix = await _embed([_DOCUMENT_PREFIX + row["content"] for row in rows])

    if matrix is None:
        return 0

    await asyncio.to_thread(
        storage.save_chunk_embeddings,
        profile_id,
        [
            (row["rowid"], matrix[index].tobytes())
            for index, row in enumerate(rows)
        ],
    )

    return len(rows)


# Chunk rowids ranked by similarity to the question, best first
async def rank_chunks(
    profile_id: str,
    question: str,
    limit: int,
) -> list[int]:
    query = await _embed([_QUERY_PREFIX + question])

    if query is None:
        return []

    stored = await asyncio.to_thread(storage.list_chunk_embeddings, profile_id)

    if not stored:
        return []

    rowids = [rowid for rowid, _vector in stored]
    matrix = np.stack(
        [np.frombuffer(vector, dtype=np.float32) for _rowid, vector in stored],
    )

    if matrix.shape[1] != query.shape[1]:
        # Stored with a different model — ignore rather than crash
        return []

    similarities = matrix @ query[0]
    order = np.argsort(-similarities)[:limit]

    return [rowids[index] for index in order]
