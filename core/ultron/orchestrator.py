# The research pipeline:
#
#   scout   -> a few cheap searches on the subject, so planning sees
#              what the topic actually involves
#   plan    -> subtopics, each with one or two differently-worded queries
#   persist -> the whole plan as pending subtopic rows (resumable)
#   per subtopic:
#     search  -> every query, pooled; pick the best sources (quality-
#                weighted, deduplicated, spread across sites)
#     read    -> ingest + embed each source, digest it in full (MAP)
#     write   -> cited briefing from the digests (REDUCE)
#     gaps    -> ask what the briefing is missing, search for that,
#                read the new sources, rewrite the briefing
#     review  -> (deep) fact-check the briefing against its notes
#   curriculum
#
# Runs until it finishes or a stop is requested; a stopped or partial
# profile can be resumed to finish the remaining subtopics (or, once
# complete, to plan and research a few more). Never touches sqlite
# directly — all storage access goes through storage.py via
# asyncio.to_thread (sqlite3 is blocking) and ingestion.py.

# Standard library imports
import asyncio
import logging
import uuid
from datetime import datetime, timezone


# JARVIS LLM client
from app.llm import complete


# Ultron internals
from . import embeddings, ingestion, storage
from .citations import clean_citations
from .json_utils import parse_json_array
from .prompts import (
    DIGEST_SOURCE_SYSTEM_PROMPT,
    GAP_SYSTEM_PROMPT,
    PLANNING_SYSTEM_PROMPT,
    REVIEW_SYSTEM_PROMPT,
    SUMMARIZE_SYSTEM_PROMPT,
)
from .providers.base import SearchResult
from .providers.tavily import TavilyProvider
from .source_quality import EXCLUDED_DOMAINS, domain_of, select_sources


logger = logging.getLogger(__name__)


# Depth tier -> how much work a job does. Deeper tiers don't just cover
# more subtopics: each subtopic is searched more ways, gets a gap-filling
# round, a longer briefing, and (deep) a fact-check pass.
DEPTH_SETTINGS: dict[str, dict[str, object]] = {
    "overview": {
        "subtopics": 3,
        "scout_queries": 1,
        "queries_per_subtopic": 1,
        "sources_per_subtopic": 3,
        "search_depth": "basic",
        "gap_queries": 0,
        "gap_sources": 0,
        "finding_words": "250-400",
        "finding_tokens": 650,
        "review": False,
    },
    "standard": {
        "subtopics": 6,
        "scout_queries": 2,
        "queries_per_subtopic": 2,
        "sources_per_subtopic": 5,
        "search_depth": "advanced",
        "gap_queries": 1,
        "gap_sources": 2,
        "finding_words": "400-650",
        "finding_tokens": 950,
        "review": False,
    },
    "deep": {
        "subtopics": 10,
        "scout_queries": 3,
        "queries_per_subtopic": 2,
        "sources_per_subtopic": 6,
        "search_depth": "advanced",
        "gap_queries": 2,
        "gap_sources": 3,
        "finding_words": "600-900",
        "finding_tokens": 1300,
        "review": True,
    },
}


# Map-reduce summarization. Rather than reading only each source's first
# ~1500 chars, digest every source in full across windows sized to fit
# the 8k context (window + digest prompt + output), then synthesize the
# per-source digests into the subtopic finding.
SOURCE_WINDOW_CHARS = 8000
MAX_DIGEST_WINDOWS = 4  # ~32k chars/source ceiling
DIGEST_MAX_TOKENS = 350

# Digest text sent to one synthesis call, shared evenly across sources so
# late (gap-filling) sources aren't the ones cut off. ~3.5k tokens,
# leaving room in the 8k window for the prompt and a deep-tier briefing.
SYNTHESIS_NOTES_CHARS = 14000
MIN_NOTES_PER_SOURCE = 700

# The fact-check pass sends the draft plus the notes, so the notes get a
# smaller share of the window
REVIEW_NOTES_CHARS = 9000

# Scouting: results per scout query and how much of the scan reaches the
# planner
SCOUT_RESULTS = 5
SCOUT_SNIPPET_CHARS = 350
SCOUT_CONTEXT_CHARS = 5000

# Provider results fetched per query, as a multiple of the sources
# actually kept — selection needs candidates to choose between
OVERFETCH_FACTOR = 2
MAX_RESULTS_PER_QUERY = 12

# Chunks embedded right after each subtopic's sources are ingested
EMBED_BATCH_LIMIT = 2000

# How many extra subtopics a resume plans when the profile is already
# fully researched ("research further")
RESUME_EXTRA_SUBTOPICS = 3


# Tracks in-flight job tasks with a strong reference. asyncio only holds a
# weak reference to a task otherwise, so an unreferenced task can be
# garbage-collected mid-run.
_running_jobs: dict[str, asyncio.Task] = {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _log(job_id: str, level: str, message: str) -> None:
    await asyncio.to_thread(
        storage.append_job_event,
        job_id=job_id,
        at=_now_iso(),
        level=level,
        message=message,
    )

    {
        "info": logger.info,
        "warning": logger.warning,
        "error": logger.error,
    }[level]("Ultron job %s: %s", job_id, message)


async def _is_cancelled(job_id: str) -> bool:
    row = await asyncio.to_thread(storage.get_job, job_id)
    return bool(row and row["cancel_requested"])


# Kick off a fresh research job as a tracked background task
def start_job(job_id: str) -> None:
    _spawn(job_id, run_research_job(job_id))


# Kick off a resume (finish remaining / plan more) as a tracked task
def start_resume_job(job_id: str) -> None:
    _spawn(job_id, run_resume_job(job_id))


# Kick off a refresh (re-search finished subtopics for new sources)
def start_refresh_job(job_id: str) -> None:
    _spawn(job_id, run_refresh_job(job_id))


def _spawn(job_id: str, coro) -> None:
    task = asyncio.create_task(coro)
    _running_jobs[job_id] = task
    task.add_done_callback(lambda _: _running_jobs.pop(job_id, None))


async def _fail_job(job_id: str, profile_id: str, error: str) -> None:
    finished_at = _now_iso()

    await asyncio.to_thread(
        storage.update_job,
        job_id,
        status="failed",
        finished_at=finished_at,
        error=error,
    )
    await asyncio.to_thread(
        storage.update_profile,
        profile_id,
        status="failed",
    )


# The learning goal plus any answers to the clarifying questions asked
# before research started — every prompt that mentions the goal uses this
def _goal_text(profile: dict) -> str:
    context = (profile.get("context") or "").strip()

    if not context:
        return profile["goal"]

    return f"{profile['goal']}\nLearner context: {context}"


def _progress_for_research(completed: float, total: int) -> int:
    if total == 0:
        return 85

    return int(5 + (completed / total) * 85)


# Live progress inside one subtopic. A deep-tier subtopic can take
# several minutes (reading 6-9 sources in full on a small local model),
# so progress and the source count advance as each source is read
# instead of only when the whole subtopic finishes.
class _SubtopicProgress:
    def __init__(self, job_id: str, profile_id: str, done: int, total: int):
        self.job_id = job_id
        self.profile_id = profile_id
        self.done = done
        self.total = total

    async def report(self, fraction: float) -> None:
        source_count = await asyncio.to_thread(
            storage.count_sources, self.profile_id,
        )

        await asyncio.to_thread(
            storage.update_job,
            self.job_id,
            source_count=source_count,
            progress_percent=_progress_for_research(
                self.done + min(max(fraction, 0.0), 0.95), self.total,
            ),
        )


# --- searching ------------------------------------------------------

# Run several searches concurrently and pool the results. A failed query
# is logged and skipped rather than failing the whole subtopic.
async def _search_many(
    job_id: str,
    provider: TavilyProvider,
    queries: list[str],
    *,
    max_results: int,
    search_depth: str,
    include_raw_content: bool = True,
) -> list[SearchResult]:
    outcomes = await asyncio.gather(
        *(
            provider.search(
                query,
                max_results,
                search_depth,
                include_raw_content=include_raw_content,
                exclude_domains=EXCLUDED_DOMAINS,
            )
            for query in queries
        ),
        return_exceptions=True,
    )

    pooled: list[SearchResult] = []

    for query, outcome in zip(queries, outcomes):
        if isinstance(outcome, BaseException):
            await _log(job_id, "warning", f'Search "{query}" failed: {outcome}')
            continue

        pooled.extend(outcome)

    return pooled


# --- planning (scout first) -----------------------------------------

def _scout_queries(profile: dict, count: int) -> list[str]:
    subject = profile["subject"].strip()
    goal = profile["goal"].strip()[:120]

    candidates = [
        subject,
        f"{subject} {goal}",
        f"{subject} key concepts explained",
    ]

    return candidates[:count]


# A quick, cheap scan of the subject (basic depth, snippets only) so the
# planner works from what the topic actually involves instead of only
# what a small model remembers about it
async def _scout(
    job_id: str,
    profile: dict,
    settings: dict,
    provider: TavilyProvider,
) -> str:
    queries = _scout_queries(profile, int(settings["scout_queries"]))

    results = await _search_many(
        job_id,
        provider,
        queries,
        max_results=SCOUT_RESULTS,
        search_depth="basic",
        include_raw_content=False,
    )

    lines: list[str] = []
    seen: set[str] = set()

    for result in results:
        if result.url in seen or not result.content:
            continue

        seen.add(result.url)

        snippet = " ".join(result.content.split())[:SCOUT_SNIPPET_CHARS]
        lines.append(f"- {result.title} ({domain_of(result.url)}): {snippet}")

    return "\n".join(lines)[:SCOUT_CONTEXT_CHARS]


async def _plan_subtopics(
    job_id: str,
    profile: dict,
    settings: dict,
    subtopic_count: int,
    provider: TavilyProvider,
    avoid: list[str] | None = None,
) -> list[dict[str, str]]:
    queries_per_subtopic = int(settings["queries_per_subtopic"])

    scan = await _scout(job_id, profile, settings, provider)

    if scan:
        await _log(
            job_id,
            "info",
            f"Scanned {scan.count(chr(10)) + 1} preliminary sources to plan from.",
        )

    user_message = (
        f"Subject: {profile['subject']}\n"
        f"Learning goal: {_goal_text(profile)}\n"
        f"Number of subtopics: {subtopic_count}\n"
        f"Search queries per subtopic: {queries_per_subtopic}"
    )

    if scan:
        user_message += f"\n\nPreliminary web scan:\n{scan}"

    if avoid:
        user_message += (
            "\n\nAlready covered (do NOT repeat any of these):\n- "
            + "\n- ".join(avoid)
            + "\n\nAdd subtopics that go deeper or fill gaps in the above."
        )

    messages = [
        {"role": "system", "content": PLANNING_SYSTEM_PROMPT},
        {"role": "user", "content": user_message},
    ]

    max_tokens = min(2400, max(700, subtopic_count * 140))

    raw = await complete(messages, temperature=0.4, max_tokens=max_tokens)

    cleaned: list[dict[str, str]] = []

    for item in parse_json_array(raw):
        if not isinstance(item, dict) or not item.get("title"):
            continue

        queries = item.get("searchQueries")

        if isinstance(queries, str):
            queries = [queries]

        if not isinstance(queries, list):
            queries = []

        # Older-style single query, if the model used that shape
        if item.get("searchQuery"):
            queries.append(item["searchQuery"])

        queries = [
            " ".join(str(query).split())
            for query in queries
            if isinstance(query, str) and query.strip()
        ][:queries_per_subtopic]

        if not queries:
            continue

        cleaned.append(
            {
                "title": str(item["title"]),
                # One query per line — the column predates multi-query
                # subtopics, and a single line still reads correctly
                "searchQuery": "\n".join(queries),
            },
        )

    return cleaned[:subtopic_count]


# Persist a plan as pending subtopic rows; returns normalized dicts
# ({id, title, searchQuery}) for the research loop
async def _persist_plan(
    profile_id: str,
    plan: list[dict[str, str]],
    start_ordinal: int,
) -> list[dict[str, str]]:
    persisted: list[dict[str, str]] = []

    for offset, item in enumerate(plan):
        subtopic_id = str(uuid.uuid4())

        await asyncio.to_thread(
            storage.create_subtopic,
            id=subtopic_id,
            profile_id=profile_id,
            ordinal=start_ordinal + offset,
            title=item["title"],
            search_query=item["searchQuery"],
        )

        persisted.append(
            {
                "id": subtopic_id,
                "title": item["title"],
                "searchQuery": item["searchQuery"],
            },
        )

    return persisted


def _queries_of(subtopic: dict[str, str]) -> list[str]:
    return [
        line.strip()
        for line in subtopic["searchQuery"].splitlines()
        if line.strip()
    ]


# --- reading: ingest + per-source digest (MAP) -----------------------

def _windows(text: str, size: int, limit: int) -> list[str]:
    return [text[start : start + size] for start in range(0, len(text), size)][
        :limit
    ]


async def _digest_source(result: SearchResult) -> str:
    content = (result.raw_content or result.content or "").strip()

    if not content:
        return ""

    notes: list[str] = []

    for window in _windows(content, SOURCE_WINDOW_CHARS, MAX_DIGEST_WINDOWS):
        messages = [
            {"role": "system", "content": DIGEST_SOURCE_SYSTEM_PROMPT},
            {"role": "user", "content": window},
        ]

        try:
            note = (
                await complete(
                    messages,
                    temperature=0.2,
                    max_tokens=DIGEST_MAX_TOKENS,
                )
            ).strip()
        except Exception:
            continue

        if note and note.upper() != "NONE":
            notes.append(note)

    return "\n".join(notes)


# Store each selected result, then read it in full. Checks for a stop
# request between sources so a stop lands within one source. Returns the
# stored sources as {id, number, title, domain, digest, excerpt}.
async def _read_sources(
    job_id: str,
    profile_id: str,
    subtopic_id: str,
    results: list[SearchResult],
    progress: _SubtopicProgress,
    span: tuple[float, float],
) -> list[dict]:
    read: list[dict] = []
    start, end = span

    for index, result in enumerate(results):
        if await _is_cancelled(job_id):
            break

        source_id = await asyncio.to_thread(
            ingestion.ingest_result,
            profile_id=profile_id,
            subtopic_id=subtopic_id,
            result=result,
        )

        if not source_id:
            continue

        # Reuse notes if this page was already read for any profile —
        # reading is the slowest step on the local model
        digest = await asyncio.to_thread(storage.find_digest_by_url, result.url)

        if digest:
            await _log(job_id, "info", f"Reused notes for {domain_of(result.url)}.")
        else:
            digest = await _digest_source(result)

        await asyncio.to_thread(storage.update_source, source_id, digest=digest)

        source = await asyncio.to_thread(storage.get_source, source_id)

        read.append(
            {
                "id": source_id,
                "number": source["number"] if source else None,
                "title": result.title,
                "domain": domain_of(result.url),
                "digest": digest,
                # Fallback material if digesting produced nothing
                "excerpt": (result.content or result.raw_content or "")[:1500],
            },
        )

        await progress.report(
            start + (end - start) * (index + 1) / len(results),
        )

    if read:
        # Embed this subtopic's chunks for meaning-based Q&A. Fails soft
        # (returns 0) when the embedding service isn't running.
        await embeddings.embed_missing_chunks(profile_id, EMBED_BATCH_LIMIT)

    return read


# --- writing: cited briefing (REDUCE), gaps, review ------------------

def _notes_block(sources: list[dict], total_chars: int) -> str:
    usable = [s for s in sources if s["number"] is not None]

    if not usable:
        return ""

    per_source = max(MIN_NOTES_PER_SOURCE, total_chars // len(usable))
    blocks: list[str] = []

    for source in usable:
        notes = source["digest"] or source["excerpt"]

        if not notes:
            continue

        blocks.append(
            f'[{source["number"]}] {source["title"]} ({source["domain"]})\n'
            f"{notes[:per_source]}",
        )

    return "\n\n---\n\n".join(blocks)[:total_chars + 2000]


async def _synthesize(
    profile: dict,
    title: str,
    sources: list[dict],
    settings: dict,
) -> str:
    notes = _notes_block(sources, SYNTHESIS_NOTES_CHARS)

    if not notes:
        return ""

    messages = [
        {
            "role": "system",
            "content": SUMMARIZE_SYSTEM_PROMPT.replace(
                "{words}", str(settings["finding_words"]),
            ),
        },
        {
            "role": "user",
            "content": (
                f"Learning goal: {_goal_text(profile)}\n"
                f"Subtopic: {title}\n\n"
                f"Source notes:\n{notes}"
            ),
        },
    ]

    return await complete(
        messages,
        temperature=0.3,
        max_tokens=int(settings["finding_tokens"]),
    )


async def _find_gaps(
    profile: dict,
    title: str,
    finding: str,
    max_queries: int,
) -> list[str]:
    messages = [
        {"role": "system", "content": GAP_SYSTEM_PROMPT},
        {
            "role": "user",
            "content": (
                f"Subject: {profile['subject']}\n"
                f"Learning goal: {_goal_text(profile)}\n"
                f"Subtopic: {title}\n"
                f"Maximum queries: {max_queries}\n\n"
                f"Current briefing:\n{finding}"
            ),
        },
    ]

    raw = await complete(messages, temperature=0.3, max_tokens=300)

    return [
        " ".join(query.split())
        for query in parse_json_array(raw)
        if isinstance(query, str) and query.strip()
    ][:max_queries]


async def _review(
    finding: str,
    sources: list[dict],
    settings: dict,
) -> str:
    notes = _notes_block(sources, REVIEW_NOTES_CHARS)

    if not notes:
        return finding

    messages = [
        {"role": "system", "content": REVIEW_SYSTEM_PROMPT},
        {
            "role": "user",
            "content": f"Source notes:\n{notes}\n\nBriefing to check:\n{finding}",
        },
    ]

    reviewed = (
        await complete(
            messages,
            temperature=0.1,
            max_tokens=int(settings["finding_tokens"]),
        )
    ).strip()

    # A small model occasionally answers with a comment or a fragment
    # instead of the full text — keep the draft unless the review looks
    # like a complete briefing
    if len(reviewed) < 0.5 * len(finding):
        return finding

    return reviewed


# --- one subtopic end to end -------------------------------------

async def _research_subtopic(
    *,
    job_id: str,
    profile: dict,
    subtopic: dict[str, str],
    provider: TavilyProvider,
    settings: dict,
    progress: _SubtopicProgress,
) -> int:
    profile_id = profile["id"]
    subtopic_id = subtopic["id"]
    title = subtopic["title"]
    keep = int(settings["sources_per_subtopic"])
    search_depth = str(settings["search_depth"])

    await asyncio.to_thread(
        storage.update_subtopic, subtopic_id, status="searching",
    )

    # 1. search every planned query, keep the best sources across them
    pooled = await _search_many(
        job_id,
        provider,
        _queries_of(subtopic),
        max_results=min(MAX_RESULTS_PER_QUERY, keep * OVERFETCH_FACTOR),
        search_depth=search_depth,
    )

    known_urls, domain_counts = await asyncio.to_thread(
        storage.source_urls_and_domains, profile_id,
    )

    selected = select_sources(
        pooled,
        limit=keep,
        known_urls=known_urls,
        profile_domain_counts=domain_counts,
    )

    if not selected:
        await asyncio.to_thread(
            storage.update_subtopic, subtopic_id, status="failed",
        )
        return 0

    # 2. read them in full
    await asyncio.to_thread(
        storage.update_subtopic, subtopic_id, status="summarizing",
    )
    await _log(
        job_id,
        "info",
        f'Reading {len(selected)} of {len(pooled)} candidate sources in '
        f'full for "{title}".',
    )

    await progress.report(0.05)

    # The first read takes most of a subtopic's time; leave the rest of
    # the span for gap-filling and the rewrite
    has_gap_pass = int(settings["gap_queries"]) > 0
    sources = await _read_sources(
        job_id,
        profile_id,
        subtopic_id,
        selected,
        progress,
        (0.05, 0.6 if has_gap_pass else 0.85),
    )

    if not sources:
        await asyncio.to_thread(
            storage.update_subtopic, subtopic_id, status="failed",
        )
        return 0

    try:
        # 3. first cited briefing
        finding = await _synthesize(profile, title, sources, settings)

        # 4. fill gaps, then rewrite with everything read
        gap_limit = int(settings["gap_queries"])

        if gap_limit > 0 and finding and not await _is_cancelled(job_id):
            gap_queries = await _find_gaps(profile, title, finding, gap_limit)

            if gap_queries:
                await _log(
                    job_id,
                    "info",
                    f'Filling gaps in "{title}": ' + "; ".join(gap_queries),
                )

                gap_pool = await _search_many(
                    job_id,
                    provider,
                    gap_queries,
                    max_results=min(
                        MAX_RESULTS_PER_QUERY,
                        int(settings["gap_sources"]) * OVERFETCH_FACTOR + 2,
                    ),
                    search_depth=search_depth,
                )

                known_urls, domain_counts = await asyncio.to_thread(
                    storage.source_urls_and_domains, profile_id,
                )

                gap_selected = select_sources(
                    gap_pool,
                    limit=int(settings["gap_sources"]),
                    known_urls=known_urls,
                    profile_domain_counts=domain_counts,
                )

                gap_sources = await _read_sources(
                    job_id,
                    profile_id,
                    subtopic_id,
                    gap_selected,
                    progress,
                    (0.65, 0.85),
                )

                if gap_sources:
                    sources.extend(gap_sources)
                    finding = await _synthesize(
                        profile, title, sources, settings,
                    )

        # 5. fact-check (deep)
        if settings["review"] and finding and not await _is_cancelled(job_id):
            await _log(job_id, "info", f'Fact-checking "{title}".')
            finding = await _review(finding, sources, settings)

        valid_numbers = {s["number"] for s in sources if s["number"] is not None}

        await asyncio.to_thread(
            storage.update_subtopic,
            subtopic_id,
            status="done",
            finding=clean_citations(finding, valid_numbers),
        )
    except Exception as error:
        await asyncio.to_thread(
            storage.update_subtopic, subtopic_id, status="done",
        )
        await _log(
            job_id,
            "warning",
            f'Summarizing "{title}" failed ({error}); '
            "its sources were still saved.",
        )

    return len(sources)


# --- the shared research loop ----------------------------------

# Returns (sources_added, subtopics_succeeded, was_cancelled). Checks for
# a stop request between subtopics, never mid-call.
async def _research_loop(
    *,
    job_id: str,
    profile: dict,
    subtopics: list[dict[str, str]],
    settings: dict,
    total: int,
    already_done: int,
) -> tuple[int, int, bool]:
    provider = TavilyProvider()
    sources_added = 0
    succeeded = 0
    done = already_done

    for subtopic in subtopics:
        if await _is_cancelled(job_id):
            await _log(
                job_id,
                "warning",
                f"Stopped by request after {done} of {total} subtopics — "
                "keeping partial results.",
            )
            return sources_added, succeeded, True

        try:
            count = await _research_subtopic(
                job_id=job_id,
                profile=profile,
                subtopic=subtopic,
                provider=provider,
                settings=settings,
                progress=_SubtopicProgress(
                    job_id, profile["id"], done, total,
                ),
            )

            sources_added += count
            succeeded += 1 if count > 0 else 0

            await _log(
                job_id,
                "info",
                f'Completed subtopic "{subtopic["title"]}" ({count} sources).',
            )
        except Exception as error:
            await asyncio.to_thread(
                storage.update_subtopic, subtopic["id"], status="failed",
            )
            await _log(
                job_id,
                "warning",
                f'Subtopic "{subtopic["title"]}" failed: {error}',
            )

        done += 1

        # Same measure as the live per-source updates: everything this
        # profile holds, so the count never jumps backwards
        source_count = await asyncio.to_thread(
            storage.count_sources, profile["id"],
        )

        await asyncio.to_thread(
            storage.update_job,
            job_id,
            subtopics_completed=done,
            source_count=source_count,
            progress_percent=_progress_for_research(done, total),
        )

    return sources_added, succeeded, False


# --- finalize: curriculum + mark ready --------------------------

async def _finalize(job_id: str, profile_id: str) -> None:
    await asyncio.to_thread(
        storage.update_job, job_id, stage="curriculum", progress_percent=92,
    )
    await _log(job_id, "info", "Generating curriculum.")

    try:
        # Imported here to avoid a circular import
        from .curriculum import generate_curriculum

        await generate_curriculum(profile_id)
    except Exception as error:
        await _log(job_id, "warning", f"Curriculum generation failed: {error}")

    _, finished, _total = await asyncio.to_thread(
        storage.subtopic_counts, profile_id,
    )
    sources = await asyncio.to_thread(storage.list_sources, profile_id)
    finished_at = _now_iso()

    await asyncio.to_thread(
        storage.update_job,
        job_id,
        status="completed",
        stage="done",
        progress_percent=100,
        finished_at=finished_at,
    )
    await asyncio.to_thread(
        storage.update_profile,
        profile_id,
        status="ready",
        completed_at=finished_at,
        source_count=len(sources),
        subtopic_count=finished,
    )
    await _log(job_id, "info", "Research complete.")


# --- entry points ---------------------------------------------

async def run_research_job(job_id: str) -> None:
    job = await asyncio.to_thread(storage.get_job, job_id)
    if job is None:
        return

    profile_id = job["profile_id"]
    profile = await asyncio.to_thread(storage.get_profile, profile_id)
    if profile is None:
        return

    settings = DEPTH_SETTINGS[profile["depth"]]

    await asyncio.to_thread(
        storage.update_job,
        job_id,
        status="running",
        stage="planning",
        started_at=_now_iso(),
    )
    await asyncio.to_thread(
        storage.update_profile, profile_id, status="researching",
    )
    await _log(job_id, "info", f'Starting research on "{profile["subject"]}".')

    try:
        plan = await _plan_subtopics(
            job_id, profile, settings, int(settings["subtopics"]), TavilyProvider(),
        )
    except Exception as error:
        await _log(job_id, "error", f"Planning failed: {error}")
        await _fail_job(job_id, profile_id, str(error))
        return

    if not plan:
        await _log(job_id, "error", "No subtopics were generated.")
        await _fail_job(job_id, profile_id, "No subtopics were generated.")
        return

    # Persist the whole plan up front so a stopped job can be resumed
    subtopics = await _persist_plan(profile_id, plan, start_ordinal=0)

    # Plan review: stop here until the plan is approved (see
    # service.approve_plan, which continues via run_resume_job)
    if profile.get("review_plan"):
        await asyncio.to_thread(
            storage.update_job,
            job_id,
            awaiting_review=1,
            subtopics_total=len(subtopics),
            progress_percent=5,
        )
        await _log(
            job_id,
            "info",
            f"Plan ready for review — {len(subtopics)} subtopics.",
        )
        return

    await asyncio.to_thread(
        storage.update_job,
        job_id,
        stage="researching",
        subtopics_total=len(subtopics),
        progress_percent=5,
    )

    sources, succeeded, _cancelled = await _research_loop(
        job_id=job_id,
        profile=profile,
        subtopics=subtopics,
        settings=settings,
        total=len(subtopics),
        already_done=0,
    )

    if succeeded == 0:
        await _fail_job(
            job_id, profile_id, "No subtopic produced any usable sources.",
        )
        return

    await _finalize(job_id, profile_id)


async def run_resume_job(job_id: str) -> None:
    job = await asyncio.to_thread(storage.get_job, job_id)
    if job is None:
        return

    profile_id = job["profile_id"]
    profile = await asyncio.to_thread(storage.get_profile, profile_id)
    if profile is None:
        return

    settings = DEPTH_SETTINGS[profile["depth"]]

    await asyncio.to_thread(
        storage.update_job,
        job_id,
        status="running",
        stage="researching",
        started_at=_now_iso(),
    )
    await asyncio.to_thread(
        storage.update_profile, profile_id, status="researching",
    )

    pending_rows = await asyncio.to_thread(
        storage.list_pending_subtopics, profile_id,
    )
    subtopics = [
        {
            "id": row["id"],
            "title": row["title"],
            "searchQuery": row["search_query"],
        }
        for row in pending_rows
    ]

    if not subtopics:
        # Nothing left to finish — plan a few more, going deeper
        await _log(job_id, "info", "Planning additional subtopics.")

        existing = [row["title"] for row in await asyncio.to_thread(
            storage.list_subtopics, profile_id,
        )]

        try:
            plan = await _plan_subtopics(
                job_id,
                profile,
                settings,
                RESUME_EXTRA_SUBTOPICS,
                TavilyProvider(),
                avoid=existing,
            )
        except Exception as error:
            await _log(job_id, "error", f"Planning failed: {error}")
            plan = []

        if not plan:
            await _log(job_id, "warning", "No new subtopics were generated.")
            await _finalize(job_id, profile_id)
            return

        start = await asyncio.to_thread(
            storage.next_subtopic_ordinal, profile_id,
        )
        subtopics = await _persist_plan(profile_id, plan, start_ordinal=start)
    else:
        await _log(
            job_id,
            "info",
            f"Resuming — {len(subtopics)} subtopics still to research.",
        )

    _, finished, total = await asyncio.to_thread(
        storage.subtopic_counts, profile_id,
    )

    await asyncio.to_thread(
        storage.update_job,
        job_id,
        stage="researching",
        subtopics_total=total,
        subtopics_completed=finished,
        progress_percent=_progress_for_research(finished, total),
    )

    await _research_loop(
        job_id=job_id,
        profile=profile,
        subtopics=subtopics,
        settings=settings,
        total=total,
        already_done=finished,
    )

    # Always regenerate the curriculum — the findings changed
    await _finalize(job_id, profile_id)


# --- refresh: re-search finished subtopics for what's new ----------------

# Sources added per subtopic on a refresh — enough to catch what's new
# without re-reading a whole subtopic's worth of pages
REFRESH_SOURCES_PER_SUBTOPIC = 3


def _stored_source_entry(row: dict) -> dict:
    return {
        "id": row["id"],
        "number": row["number"],
        "title": row["title"],
        "domain": row["domain"],
        "digest": row.get("digest") or "",
        "excerpt": "",
    }


async def _refresh_subtopic(
    *,
    job_id: str,
    profile: dict,
    subtopic: dict,
    provider: TavilyProvider,
    settings: dict,
    progress: _SubtopicProgress,
) -> int:
    subtopic_id = subtopic["id"]
    title = subtopic["title"]

    pooled = await _search_many(
        job_id,
        provider,
        _queries_of({"searchQuery": subtopic["search_query"]}),
        max_results=MAX_RESULTS_PER_QUERY,
        search_depth=str(settings["search_depth"]),
    )

    known_urls, domain_counts = await asyncio.to_thread(
        storage.source_urls_and_domains, profile["id"],
    )

    selected = select_sources(
        pooled,
        limit=REFRESH_SOURCES_PER_SUBTOPIC,
        known_urls=known_urls,
        profile_domain_counts=domain_counts,
    )

    if not selected:
        await _log(job_id, "info", f'No new sources for "{title}".')
        return 0

    await _log(
        job_id,
        "info",
        f'Found {len(selected)} new sources for "{title}" — reading them.',
    )

    new_sources = await _read_sources(
        job_id, profile["id"], subtopic_id, selected, progress, (0.1, 0.8),
    )

    if not new_sources:
        return 0

    existing = [
        _stored_source_entry(row)
        for row in await asyncio.to_thread(
            storage.list_sources_for_subtopic, subtopic_id,
        )
        if row["id"] not in {source["id"] for source in new_sources}
    ]

    sources = existing + new_sources
    finding = await _synthesize(profile, title, sources, settings)

    if finding:
        valid_numbers = {s["number"] for s in sources if s["number"] is not None}

        await asyncio.to_thread(
            storage.update_subtopic,
            subtopic_id,
            previous_finding=subtopic.get("finding"),
            finding=clean_citations(finding, valid_numbers),
            refreshed_at=_now_iso(),
        )

    return len(new_sources)


async def run_refresh_job(job_id: str) -> None:
    job = await asyncio.to_thread(storage.get_job, job_id)
    if job is None:
        return

    profile_id = job["profile_id"]
    profile = await asyncio.to_thread(storage.get_profile, profile_id)
    if profile is None:
        return

    settings = DEPTH_SETTINGS[profile["depth"]]
    started_at = _now_iso()

    await asyncio.to_thread(
        storage.update_job,
        job_id,
        status="running",
        stage="researching",
        started_at=started_at,
    )
    await asyncio.to_thread(
        storage.update_profile,
        profile_id,
        status="researching",
        last_refreshed_at=started_at,
    )
    await _log(job_id, "info", f'Refreshing "{profile["subject"]}" for new sources.')

    subtopics = [
        row for row in await asyncio.to_thread(storage.list_subtopics, profile_id)
        if row["status"] == "done"
    ]

    await asyncio.to_thread(
        storage.update_job, job_id, subtopics_total=len(subtopics),
    )

    provider = TavilyProvider()
    added = 0

    for done, subtopic in enumerate(subtopics):
        if await _is_cancelled(job_id):
            await _log(job_id, "warning", "Refresh stopped by request.")
            break

        try:
            added += await _refresh_subtopic(
                job_id=job_id,
                profile=profile,
                subtopic=subtopic,
                provider=provider,
                settings=settings,
                progress=_SubtopicProgress(job_id, profile_id, done, len(subtopics)),
            )
        except Exception as error:
            await _log(
                job_id, "warning", f'Refreshing "{subtopic["title"]}" failed: {error}',
            )

        await asyncio.to_thread(
            storage.update_job,
            job_id,
            subtopics_completed=done + 1,
            progress_percent=_progress_for_research(done + 1, len(subtopics)),
        )

    await _log(job_id, "info", f"Refresh found {added} new sources.")

    if added:
        await _finalize(job_id, profile_id)
        return

    # Nothing new: no need to rebuild the curriculum
    finished_at = _now_iso()

    await asyncio.to_thread(
        storage.update_job,
        job_id,
        status="completed",
        stage="done",
        progress_percent=100,
        finished_at=finished_at,
    )
    await asyncio.to_thread(
        storage.update_profile, profile_id, status="ready",
    )
