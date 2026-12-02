# Your own material in a profile: upload a PDF/text/Markdown file, or
# give a web link, and it's read like any researched source — stored with
# a citation number, indexed for Q&A, digested, and folded into the
# write-up of the subtopic it fits best (which is then rewritten with it).

import asyncio
import html
import io
import re
import uuid
from datetime import datetime, timezone
from urllib.parse import urlparse

import httpx

from . import embeddings, ingestion, orchestrator, storage
from .citations import clean_citations
from .errors import ProfileNotFoundError
from .providers.base import SearchResult


MAX_UPLOAD_BYTES = 15 * 1024 * 1024
MAX_TEXT_CHARS = 50_000

_WORD = re.compile(r"[a-z0-9]{4,}")


class DocumentError(ValueError):
    pass


def _pdf_text(data: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    return "\n\n".join((page.extract_text() or "") for page in reader.pages)


def _html_text(markup: str) -> tuple[str, str]:
    title_match = re.search(r"<title[^>]*>(.*?)</title>", markup, re.I | re.S)
    title = html.unescape(title_match.group(1).strip()) if title_match else ""

    body = re.sub(r"(?is)<(script|style|noscript|svg|nav|footer|header)[^>]*>.*?</\1>", " ", markup)
    body = re.sub(r"(?i)<(br|/p|/div|/h[1-6]|/li)[^>]*>", "\n\n", body)
    body = html.unescape(re.sub(r"<[^>]+>", " ", body))
    body = re.sub(r"[ \t]+", " ", body)
    body = re.sub(r"\n\s*\n+", "\n\n", body)

    return title, body.strip()


def extract_upload(filename: str, data: bytes) -> str:
    if len(data) > MAX_UPLOAD_BYTES:
        raise DocumentError("That file is over 15 MB.")

    name = filename.lower()

    if name.endswith(".pdf"):
        text = _pdf_text(data)
    elif name.endswith((".txt", ".md", ".markdown", ".csv")):
        text = data.decode("utf-8", errors="replace")
    elif name.endswith((".html", ".htm")):
        text = _html_text(data.decode("utf-8", errors="replace"))[1]
    else:
        raise DocumentError("Upload a PDF, text, Markdown or HTML file.")

    if len(text.strip()) < 200:
        raise DocumentError(
            "Couldn't read enough text from that file (a scanned PDF has no text layer).",
        )

    return text


async def fetch_link(url: str) -> tuple[str, str]:
    if urlparse(url).scheme not in ("http", "https"):
        raise DocumentError("Give a link starting with http:// or https://.")

    async with httpx.AsyncClient(
        timeout=20.0,
        follow_redirects=True,
        headers={"User-Agent": "Mozilla/5.0 (JARVIS Ultron research reader)"},
    ) as client:
        response = await client.get(url)

    response.raise_for_status()

    if "pdf" in response.headers.get("content-type", ""):
        return url, _pdf_text(response.content)

    title, text = _html_text(response.text)

    if len(text) < 200:
        raise DocumentError("Couldn't read enough text from that page.")

    return title or url, text


def _best_subtopic(profile_id: str, text: str) -> dict | None:
    subtopics = [s for s in storage.list_subtopics(profile_id) if s["status"] == "done"]

    if not subtopics:
        return None

    words = set(_WORD.findall(text[:20000].lower()))

    return max(
        subtopics,
        key=lambda s: len(words & set(_WORD.findall(f"{s['title']} {s.get('finding') or ''}".lower()))),
    )


async def add_document(
    profile_id: str,
    *,
    title: str,
    text: str,
    url: str | None = None,
) -> dict:
    profile = await asyncio.to_thread(storage.get_profile, profile_id)

    if profile is None:
        raise ProfileNotFoundError(f"Profile {profile_id} was not found.")

    subtopic = await asyncio.to_thread(_best_subtopic, profile_id, text)

    result = SearchResult(
        title=title,
        url=url or f"upload://{uuid.uuid4()}/{title}",
        content=text[:1500],
        raw_content=text[:MAX_TEXT_CHARS],
        score=1.0,
    )

    source_id = await asyncio.to_thread(
        ingestion.ingest_result,
        profile_id=profile_id,
        subtopic_id=subtopic["id"] if subtopic else None,
        result=result,
    )

    if not source_id:
        raise DocumentError("That document is already in this profile.")

    if not url:
        await asyncio.to_thread(storage.update_source, source_id, domain="your document")

    digest = await orchestrator._digest_source(result)
    await asyncio.to_thread(storage.update_source, source_id, digest=digest)
    await embeddings.embed_missing_chunks(profile_id, orchestrator.EMBED_BATCH_LIMIT)

    source = await asyncio.to_thread(storage.get_source, source_id)
    rewritten = False

    # Fold it into the best-fitting subtopic's write-up
    if subtopic and digest:
        entries = [
            orchestrator._stored_source_entry(row)
            for row in await asyncio.to_thread(storage.list_sources_for_subtopic, subtopic["id"])
        ]
        settings = orchestrator.DEPTH_SETTINGS[profile["depth"]]
        finding = await orchestrator._synthesize(profile, subtopic["title"], entries, settings)

        if finding:
            valid = {entry["number"] for entry in entries if entry["number"] is not None}

            await asyncio.to_thread(
                storage.update_subtopic,
                subtopic["id"],
                previous_finding=subtopic.get("finding"),
                finding=clean_citations(finding, valid),
                refreshed_at=datetime.now(timezone.utc).isoformat(),
            )
            rewritten = True

    sources = await asyncio.to_thread(storage.list_sources, profile_id)
    await asyncio.to_thread(storage.update_profile, profile_id, source_count=len(sources))

    return {
        "sourceId": source_id,
        "number": source["number"] if source else None,
        "title": title,
        "subtopic": subtopic["title"] if subtopic else None,
        "rewroteSubtopic": rewritten,
    }
