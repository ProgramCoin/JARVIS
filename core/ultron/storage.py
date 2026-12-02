# The only module in this package that touches sqlite3 directly. Every
# function here is plain (synchronous) — sqlite3 is a blocking library, so
# callers (service/orchestrator) run these through asyncio.to_thread rather
# than awaiting them directly, keeping the event loop free for concurrent
# requests while a research job is writing progress in the background.

# Standard library imports
import os
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any


# Where the SQLite file lives. Defaults to the path mounted by the
# `ultron-data` Docker volume; override for local (non-Docker) runs.
DB_PATH = os.getenv(
    "ULTRON_DB_PATH",
    "/data/ultron.db",
)


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS profiles (
    id                  TEXT PRIMARY KEY,
    subject             TEXT NOT NULL,
    goal                TEXT NOT NULL,
    depth               TEXT NOT NULL CHECK (depth IN ('overview','standard','deep')),
    duration_minutes    INTEGER NOT NULL,
    status              TEXT NOT NULL CHECK (status IN ('pending','researching','ready','failed')) DEFAULT 'pending',
    created_at          TEXT NOT NULL,
    completed_at        TEXT,
    source_count        INTEGER NOT NULL DEFAULT 0,
    subtopic_count      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS jobs (
    id                  TEXT PRIMARY KEY,
    profile_id          TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    status              TEXT NOT NULL CHECK (status IN ('queued','running','completed','failed')) DEFAULT 'queued',
    stage               TEXT NOT NULL CHECK (stage IN ('planning','researching','curriculum','done')) DEFAULT 'planning',
    progress_percent    INTEGER NOT NULL DEFAULT 0,
    source_count        INTEGER NOT NULL DEFAULT 0,
    subtopics_total     INTEGER NOT NULL DEFAULT 0,
    subtopics_completed INTEGER NOT NULL DEFAULT 0,
    cancel_requested    INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL,
    started_at          TEXT,
    deadline_at         TEXT,
    finished_at         TEXT,
    error               TEXT
);

CREATE INDEX IF NOT EXISTS idx_jobs_profile_id ON jobs(profile_id);

CREATE TABLE IF NOT EXISTS job_events (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id   TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    at       TEXT NOT NULL,
    level    TEXT NOT NULL CHECK (level IN ('info','warning','error')),
    message  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_job_events_job_id ON job_events(job_id);

CREATE TABLE IF NOT EXISTS subtopics (
    id            TEXT PRIMARY KEY,
    profile_id    TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    ordinal       INTEGER NOT NULL,
    title         TEXT NOT NULL,
    search_query  TEXT NOT NULL,
    status        TEXT NOT NULL CHECK (status IN ('pending','searching','summarizing','done','failed')) DEFAULT 'pending',
    finding       TEXT
);

CREATE INDEX IF NOT EXISTS idx_subtopics_profile_id ON subtopics(profile_id);

CREATE TABLE IF NOT EXISTS sources (
    id                  TEXT PRIMARY KEY,
    profile_id          TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    subtopic_id         TEXT REFERENCES subtopics(id) ON DELETE SET NULL,
    url                 TEXT NOT NULL,
    domain              TEXT NOT NULL,
    title               TEXT NOT NULL,
    fetched_at          TEXT NOT NULL,
    relevance_score     REAL,
    content_char_count  INTEGER NOT NULL,
    UNIQUE (profile_id, url)
);

CREATE INDEX IF NOT EXISTS idx_sources_profile_id ON sources(profile_id);
CREATE INDEX IF NOT EXISTS idx_sources_subtopic_id ON sources(subtopic_id);

CREATE TABLE IF NOT EXISTS curricula (
    profile_id    TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
    generated_at  TEXT NOT NULL,
    content_json  TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
    content,
    profile_id   UNINDEXED,
    source_id    UNINDEXED,
    subtopic_id  UNINDEXED
);

-- One embedding per chunks_fts row (keyed by its rowid), for meaning-
-- based Q&A retrieval alongside FTS. Float32 vector, L2-normalized.
CREATE TABLE IF NOT EXISTS chunk_embeddings (
    chunk_rowid  INTEGER PRIMARY KEY,
    profile_id   TEXT NOT NULL,
    vector       BLOB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chunk_embeddings_profile_id ON chunk_embeddings(profile_id);
"""


@contextmanager
def _connect() -> Iterator[sqlite3.Connection]:
    connection = sqlite3.connect(DB_PATH, timeout=30.0)

    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA foreign_keys=ON")

    connection.row_factory = sqlite3.Row

    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return dict(row)


# Columns added after the initial schema shipped — CREATE TABLE IF NOT
# EXISTS won't add them to an existing DB, so apply them idempotently
_MIGRATIONS = (
    "ALTER TABLE jobs ADD COLUMN cancel_requested INTEGER NOT NULL DEFAULT 0",
    # Per-profile citation number ([n] in findings and the curriculum)
    "ALTER TABLE sources ADD COLUMN number INTEGER",
    # The source's extracted notes, kept for re-synthesis after gap-filling
    "ALTER TABLE sources ADD COLUMN digest TEXT",
    # Answers to the pre-research clarifying questions ("learner
    # context"), fed to planning and writing alongside the goal
    "ALTER TABLE profiles ADD COLUMN context TEXT",
    # Pause after planning so the plan can be reviewed/edited first
    "ALTER TABLE profiles ADD COLUMN review_plan INTEGER NOT NULL DEFAULT 0",
    # Periodic re-research: every N days (0 = never), and when the last
    # refresh started (sources fetched after it are "new")
    "ALTER TABLE profiles ADD COLUMN refresh_days INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE profiles ADD COLUMN last_refreshed_at TEXT",
    # A job waiting on plan approval (not running, but not finished)
    "ALTER TABLE jobs ADD COLUMN awaiting_review INTEGER NOT NULL DEFAULT 0",
    # What the job is doing: research | resume | refresh
    "ALTER TABLE jobs ADD COLUMN kind TEXT NOT NULL DEFAULT 'research'",
    # The finding as it stood before the latest refresh rewrote it
    "ALTER TABLE subtopics ADD COLUMN previous_finding TEXT",
    "ALTER TABLE subtopics ADD COLUMN refreshed_at TEXT",
)


_INDEXES = (
    # Notes cache: a URL already read for any profile is reused
    "CREATE INDEX IF NOT EXISTS idx_sources_url ON sources(url)",
)


# Number legacy sources (created before citation numbers existed) in the
# order they were fetched. New sources get a number on insert.
_BACKFILL_SOURCE_NUMBERS = """
    UPDATE sources SET number = (
        SELECT ranked.rn FROM (
            SELECT id, ROW_NUMBER() OVER (
                PARTITION BY profile_id ORDER BY fetched_at, id
            ) AS rn
            FROM sources
        ) AS ranked
        WHERE ranked.id = sources.id
    )
    WHERE number IS NULL
"""


# Create the database file and schema if they do not already exist
def init_schema() -> None:
    directory = os.path.dirname(DB_PATH)

    if directory:
        os.makedirs(directory, exist_ok=True)

    with _connect() as connection:
        connection.executescript(SCHEMA_SQL)

        for statement in _MIGRATIONS:
            try:
                connection.execute(statement)
            except sqlite3.OperationalError:
                # Column already exists — nothing to do
                pass

        connection.execute(_BACKFILL_SOURCE_NUMBERS)

        for statement in _INDEXES:
            connection.execute(statement)


# After a restart, nothing is running any more: any job still marked
# queued/running was cut off mid-step. Mark those failed (so the UI stops
# waiting on them), put half-researched subtopics back to pending (so
# Resume picks them up), and settle their profiles — "ready" if anything
# finished (Resume finishes the rest), "failed" otherwise. Jobs paused
# for plan review aren't running and are left alone. Returns how many
# jobs were recovered.
def recover_interrupted_jobs(now: str) -> int:
    with _connect() as connection:
        jobs = connection.execute(
            """
            SELECT id, profile_id FROM jobs
            WHERE status IN ('queued', 'running') AND awaiting_review = 0
            """,
        ).fetchall()

        for job in jobs:
            connection.execute(
                """
                UPDATE jobs
                SET status = 'failed', finished_at = ?,
                    error = 'Interrupted by a restart — resume to continue.'
                WHERE id = ?
                """,
                (now, job["id"]),
            )
            connection.execute(
                """
                INSERT INTO job_events (job_id, at, level, message)
                VALUES (?, ?, 'warning', 'Interrupted by a restart — resume to continue.')
                """,
                (job["id"], now),
            )
            connection.execute(
                """
                UPDATE subtopics SET status = 'pending'
                WHERE profile_id = ? AND status IN ('searching', 'summarizing')
                """,
                (job["profile_id"],),
            )

            finished = connection.execute(
                """
                SELECT COUNT(*) AS n FROM subtopics
                WHERE profile_id = ? AND status = 'done'
                """,
                (job["profile_id"],),
            ).fetchone()["n"]

            connection.execute(
                "UPDATE profiles SET status = ? WHERE id = ?",
                ("ready" if finished else "failed", job["profile_id"]),
            )

    return len(jobs)


# --- profiles ---------------------------------------------------------

def create_profile(
    *,
    id: str,
    subject: str,
    goal: str,
    depth: str,
    created_at: str,
    duration_minutes: int = 0,
    context: str | None = None,
    review_plan: bool = False,
) -> None:
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO profiles
                (id, subject, goal, depth, duration_minutes, created_at, context, review_plan)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                id,
                subject,
                goal,
                depth,
                duration_minutes,
                created_at,
                context,
                int(review_plan),
            ),
        )


# Profiles with a computed pending-subtopic count, so callers can offer
# a "resume" affordance without a second query per profile
_PROFILE_SELECT = """
    SELECT p.*,
        (SELECT COUNT(*) FROM subtopics s
         WHERE s.profile_id = p.id AND s.status = 'pending')
        AS pending_subtopic_count
    FROM profiles p
"""


def get_profile(profile_id: str) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute(
            f"{_PROFILE_SELECT} WHERE p.id = ?",
            (profile_id,),
        ).fetchone()

    return _row_to_dict(row) if row else None


def list_profiles() -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            f"{_PROFILE_SELECT} ORDER BY p.created_at DESC",
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


# Update arbitrary columns on a profile row. `fields` keys are always
# supplied by trusted internal callers (never from request bodies), so
# building the assignment list from them is safe.
def update_profile(profile_id: str, **fields: Any) -> None:
    if not fields:
        return

    assignments = ", ".join(f"{key} = ?" for key in fields)
    values = [*fields.values(), profile_id]

    with _connect() as connection:
        connection.execute(
            f"UPDATE profiles SET {assignments} WHERE id = ?",
            values,
        )


def delete_profile(profile_id: str) -> bool:
    with _connect() as connection:
        connection.execute(
            "DELETE FROM chunks_fts WHERE profile_id = ?",
            (profile_id,),
        )

        connection.execute(
            "DELETE FROM chunk_embeddings WHERE profile_id = ?",
            (profile_id,),
        )

        cursor = connection.execute(
            "DELETE FROM profiles WHERE id = ?",
            (profile_id,),
        )

    return cursor.rowcount > 0


# --- jobs ---------------------------------------------------------------

def create_job(
    *,
    id: str,
    profile_id: str,
    created_at: str,
    kind: str = "research",
) -> None:
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO jobs (id, profile_id, created_at, kind)
            VALUES (?, ?, ?, ?)
            """,
            (id, profile_id, created_at, kind),
        )


def get_job(job_id: str) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute(
            "SELECT * FROM jobs WHERE id = ?",
            (job_id,),
        ).fetchone()

    return _row_to_dict(row) if row else None


def get_job_for_profile(profile_id: str) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute(
            "SELECT * FROM jobs WHERE profile_id = ? ORDER BY created_at DESC LIMIT 1",
            (profile_id,),
        ).fetchone()

    return _row_to_dict(row) if row else None


def update_job(job_id: str, **fields: Any) -> None:
    if not fields:
        return

    assignments = ", ".join(f"{key} = ?" for key in fields)
    values = [*fields.values(), job_id]

    with _connect() as connection:
        connection.execute(
            f"UPDATE jobs SET {assignments} WHERE id = ?",
            values,
        )


def append_job_event(
    *,
    job_id: str,
    at: str,
    level: str,
    message: str,
) -> None:
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO job_events (job_id, at, level, message)
            VALUES (?, ?, ?, ?)
            """,
            (job_id, at, level, message),
        )


def list_job_events(job_id: str) -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            "SELECT * FROM job_events WHERE job_id = ? ORDER BY id ASC",
            (job_id,),
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


# --- subtopics ------------------------------------------------------------

def create_subtopic(
    *,
    id: str,
    profile_id: str,
    ordinal: int,
    title: str,
    search_query: str,
) -> None:
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO subtopics (id, profile_id, ordinal, title, search_query)
            VALUES (?, ?, ?, ?, ?)
            """,
            (id, profile_id, ordinal, title, search_query),
        )


def list_subtopics(profile_id: str) -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            "SELECT * FROM subtopics WHERE profile_id = ? ORDER BY ordinal ASC",
            (profile_id,),
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


def list_pending_subtopics(profile_id: str) -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            """
            SELECT * FROM subtopics
            WHERE profile_id = ? AND status = 'pending'
            ORDER BY ordinal ASC
            """,
            (profile_id,),
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


# (pending, finished, total) subtopic counts for a profile — finished is
# anything past the research loop (done or failed)
def subtopic_counts(profile_id: str) -> tuple[int, int, int]:
    with _connect() as connection:
        row = connection.execute(
            """
            SELECT
                SUM(status = 'pending')                    AS pending,
                SUM(status IN ('done', 'failed'))          AS finished,
                COUNT(*)                                   AS total
            FROM subtopics WHERE profile_id = ?
            """,
            (profile_id,),
        ).fetchone()

    return (row["pending"] or 0, row["finished"] or 0, row["total"] or 0)


def next_subtopic_ordinal(profile_id: str) -> int:
    with _connect() as connection:
        row = connection.execute(
            "SELECT COALESCE(MAX(ordinal), -1) + 1 AS next FROM subtopics WHERE profile_id = ?",
            (profile_id,),
        ).fetchone()

    return row["next"]


def update_subtopic(subtopic_id: str, **fields: Any) -> None:
    if not fields:
        return

    assignments = ", ".join(f"{key} = ?" for key in fields)
    values = [*fields.values(), subtopic_id]

    with _connect() as connection:
        connection.execute(
            f"UPDATE subtopics SET {assignments} WHERE id = ?",
            values,
        )


# --- sources ----------------------------------------------------------

# Returns False (and inserts nothing) if this profile already has a
# source with the same URL — callers must skip chunk insertion in that
# case, since there is then no row for the chunks to reference.
def create_source(
    *,
    id: str,
    profile_id: str,
    subtopic_id: str | None,
    url: str,
    domain: str,
    title: str,
    fetched_at: str,
    relevance_score: float | None,
    content_char_count: int,
) -> bool:
    with _connect() as connection:
        cursor = connection.execute(
            """
            INSERT OR IGNORE INTO sources
                (id, profile_id, subtopic_id, url, domain, title, fetched_at, relevance_score, content_char_count, number)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?,
                (SELECT COALESCE(MAX(number), 0) + 1 FROM sources WHERE profile_id = ?))
            """,
            (
                id,
                profile_id,
                subtopic_id,
                url,
                domain,
                title,
                fetched_at,
                relevance_score,
                content_char_count,
                profile_id,
            ),
        )

    return cursor.rowcount > 0


def update_source(source_id: str, **fields: Any) -> None:
    if not fields:
        return

    assignments = ", ".join(f"{key} = ?" for key in fields)
    values = [*fields.values(), source_id]

    with _connect() as connection:
        connection.execute(
            f"UPDATE sources SET {assignments} WHERE id = ?",
            values,
        )


def get_source(source_id: str) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute(
            "SELECT * FROM sources WHERE id = ?",
            (source_id,),
        ).fetchone()

    return _row_to_dict(row) if row else None


# Notes already extracted from this URL for any profile — reading a page
# is the slowest step on the local model, so a repeat source reuses them
def find_digest_by_url(url: str) -> str | None:
    with _connect() as connection:
        row = connection.execute(
            """
            SELECT digest FROM sources
            WHERE url = ? AND digest IS NOT NULL AND digest != ''
            LIMIT 1
            """,
            (url,),
        ).fetchone()

    return row["digest"] if row else None


def list_sources_for_subtopic(subtopic_id: str) -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            "SELECT * FROM sources WHERE subtopic_id = ? ORDER BY number ASC",
            (subtopic_id,),
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


def delete_subtopic(subtopic_id: str) -> None:
    with _connect() as connection:
        connection.execute("DELETE FROM subtopics WHERE id = ?", (subtopic_id,))


def list_active_jobs() -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            """
            SELECT j.*, p.subject AS subject
            FROM jobs j JOIN profiles p ON p.id = j.profile_id
            WHERE j.status IN ('queued', 'running')
            ORDER BY j.created_at ASC
            """,
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


# Ready profiles due a scheduled refresh: refresh enabled, and the last
# refresh (or first completion) older than the interval
def list_profiles_due_refresh(now: str) -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            """
            SELECT p.* FROM profiles p
            WHERE p.status = 'ready'
              AND p.refresh_days > 0
              AND julianday(?) - julianday(COALESCE(p.last_refreshed_at, p.completed_at, p.created_at))
                  >= p.refresh_days
              AND NOT EXISTS (
                  SELECT 1 FROM jobs j
                  WHERE j.profile_id = p.id AND j.status IN ('queued', 'running')
              )
            """,
            (now,),
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


def count_sources(profile_id: str) -> int:
    with _connect() as connection:
        row = connection.execute(
            "SELECT COUNT(*) AS n FROM sources WHERE profile_id = ?",
            (profile_id,),
        ).fetchone()

    return row["n"]


# URL set and per-domain counts for a profile, for source selection
def source_urls_and_domains(
    profile_id: str,
) -> tuple[set[str], dict[str, int]]:
    with _connect() as connection:
        rows = connection.execute(
            "SELECT url, domain FROM sources WHERE profile_id = ?",
            (profile_id,),
        ).fetchall()

    urls = {row["url"] for row in rows}
    domains: dict[str, int] = {}

    for row in rows:
        domains[row["domain"]] = domains.get(row["domain"], 0) + 1

    return urls, domains


def list_sources(profile_id: str) -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            "SELECT * FROM sources WHERE profile_id = ? ORDER BY number ASC, fetched_at ASC",
            (profile_id,),
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


def top_sources_for_subtopic(subtopic_id: str, limit: int) -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            """
            SELECT * FROM sources
            WHERE subtopic_id = ?
            ORDER BY relevance_score DESC
            LIMIT ?
            """,
            (subtopic_id, limit),
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


def get_sources_by_ids(source_ids: list[str]) -> dict[str, dict[str, Any]]:
    if not source_ids:
        return {}

    placeholders = ", ".join("?" for _ in source_ids)

    with _connect() as connection:
        rows = connection.execute(
            f"SELECT * FROM sources WHERE id IN ({placeholders})",
            source_ids,
        ).fetchall()

    return {row["id"]: _row_to_dict(row) for row in rows}


# --- chunks (FTS5) ------------------------------------------------------

def insert_chunk(
    *,
    profile_id: str,
    source_id: str,
    subtopic_id: str | None,
    content: str,
) -> None:
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO chunks_fts (content, profile_id, source_id, subtopic_id)
            VALUES (?, ?, ?, ?)
            """,
            (content, profile_id, source_id, subtopic_id),
        )


def search_chunks(
    profile_id: str,
    fts_query: str,
    limit: int,
) -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            """
            SELECT rowid, source_id, content, bm25(chunks_fts) AS rank
            FROM chunks_fts
            WHERE chunks_fts MATCH ? AND profile_id = ?
            ORDER BY rank ASC
            LIMIT ?
            """,
            (fts_query, profile_id, limit),
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


# --- chunk embeddings ---------------------------------------------------

def list_chunks_missing_embeddings(
    profile_id: str,
    limit: int,
) -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            """
            SELECT c.rowid AS rowid, c.content AS content
            FROM chunks_fts c
            LEFT JOIN chunk_embeddings e ON e.chunk_rowid = c.rowid
            WHERE c.profile_id = ? AND e.chunk_rowid IS NULL
            LIMIT ?
            """,
            (profile_id, limit),
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


def save_chunk_embeddings(
    profile_id: str,
    vectors: list[tuple[int, bytes]],
) -> None:
    if not vectors:
        return

    with _connect() as connection:
        connection.executemany(
            """
            INSERT OR REPLACE INTO chunk_embeddings (chunk_rowid, profile_id, vector)
            VALUES (?, ?, ?)
            """,
            [(rowid, profile_id, vector) for rowid, vector in vectors],
        )


def list_chunk_embeddings(profile_id: str) -> list[tuple[int, bytes]]:
    with _connect() as connection:
        rows = connection.execute(
            "SELECT chunk_rowid, vector FROM chunk_embeddings WHERE profile_id = ?",
            (profile_id,),
        ).fetchall()

    return [(row["chunk_rowid"], row["vector"]) for row in rows]


def get_chunks_by_rowids(rowids: list[int]) -> dict[int, dict[str, Any]]:
    if not rowids:
        return {}

    placeholders = ", ".join("?" for _ in rowids)

    with _connect() as connection:
        rows = connection.execute(
            f"SELECT rowid, source_id, content FROM chunks_fts WHERE rowid IN ({placeholders})",
            rowids,
        ).fetchall()

    return {row["rowid"]: _row_to_dict(row) for row in rows}


# --- curricula ----------------------------------------------------------

def save_curriculum(
    *,
    profile_id: str,
    generated_at: str,
    content_json: str,
) -> None:
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO curricula (profile_id, generated_at, content_json)
            VALUES (?, ?, ?)
            ON CONFLICT (profile_id) DO UPDATE SET
                generated_at = excluded.generated_at,
                content_json = excluded.content_json
            """,
            (profile_id, generated_at, content_json),
        )


def get_curriculum(profile_id: str) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute(
            "SELECT * FROM curricula WHERE profile_id = ?",
            (profile_id,),
        ).fetchone()

    return _row_to_dict(row) if row else None
