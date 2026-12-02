# The only module in this package that touches sqlite3 directly. Every
# function here is plain (synchronous) — sqlite3 is a blocking library, so
# callers (service.py) run these through asyncio.to_thread rather than
# awaiting them directly, keeping the event loop free for concurrent
# requests while a hologram is generating in the background.

# Standard library imports
import os
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any


# Where the SQLite file and generated GLB files live. Defaults to the
# path mounted by the `holograms-data` Docker volume; override for local
# (non-Docker) runs.
DATA_DIR = os.getenv(
    "HOLOGRAMS_DATA_DIR",
    "/data-holograms",
)

DB_PATH = os.path.join(DATA_DIR, "holograms.db")


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS holograms (
    id            TEXT PRIMARY KEY,
    description   TEXT NOT NULL,
    status        TEXT NOT NULL CHECK (status IN ('pending','generating','ready','failed')) DEFAULT 'pending',
    created_at    TEXT NOT NULL,
    completed_at  TEXT,
    glb_path      TEXT
);

CREATE TABLE IF NOT EXISTS jobs (
    id            TEXT PRIMARY KEY,
    hologram_id   TEXT NOT NULL REFERENCES holograms(id) ON DELETE CASCADE,
    status        TEXT NOT NULL CHECK (status IN ('queued','running','completed','failed')) DEFAULT 'queued',
    created_at    TEXT NOT NULL,
    started_at    TEXT,
    finished_at   TEXT,
    error         TEXT
);

CREATE INDEX IF NOT EXISTS idx_jobs_hologram_id ON jobs(hologram_id);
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


# Create the data directory/database file and schema if they do not
# already exist
def init_schema() -> None:
    os.makedirs(DATA_DIR, exist_ok=True)

    with _connect() as connection:
        connection.executescript(SCHEMA_SQL)

        for statement in _MIGRATIONS:
            try:
                connection.execute(statement)
            except sqlite3.OperationalError:
                # Column already exists
                pass


# Columns added after the initial schema shipped
_MIGRATIONS = (
    # Where the model came from: "lightning" (the real generator) or
    # "primitive-fallback" (the stand-in shape used when it's offline)
    "ALTER TABLE holograms ADD COLUMN source TEXT",
)


# After a restart nothing is generating any more — fail anything still
# marked pending/generating so the UI stops waiting on it. Returns how
# many holograms were recovered.
def recover_interrupted(now: str) -> int:
    with _connect() as connection:
        rows = connection.execute(
            "SELECT id FROM holograms WHERE status IN ('pending', 'generating')",
        ).fetchall()

        for row in rows:
            connection.execute(
                "UPDATE holograms SET status = 'failed', completed_at = ? WHERE id = ?",
                (now, row["id"]),
            )
            connection.execute(
                """
                UPDATE jobs SET status = 'failed', finished_at = ?,
                    error = 'Interrupted by a restart.'
                WHERE hologram_id = ? AND status IN ('queued', 'running')
                """,
                (now, row["id"]),
            )

    return len(rows)


# --- holograms ----------------------------------------------------------

def create_hologram(
    *,
    id: str,
    description: str,
    created_at: str,
) -> None:
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO holograms (id, description, created_at)
            VALUES (?, ?, ?)
            """,
            (id, description, created_at),
        )


def get_hologram(hologram_id: str) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute(
            "SELECT * FROM holograms WHERE id = ?",
            (hologram_id,),
        ).fetchone()

    return _row_to_dict(row) if row else None


def list_holograms() -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute(
            "SELECT * FROM holograms ORDER BY created_at DESC",
        ).fetchall()

    return [_row_to_dict(row) for row in rows]


# Update arbitrary columns on a hologram row. `fields` keys are always
# supplied by trusted internal callers (never from request bodies), so
# building the assignment list from them is safe.
def update_hologram(hologram_id: str, **fields: Any) -> None:
    if not fields:
        return

    assignments = ", ".join(f"{key} = ?" for key in fields)
    values = [*fields.values(), hologram_id]

    with _connect() as connection:
        connection.execute(
            f"UPDATE holograms SET {assignments} WHERE id = ?",
            values,
        )


def delete_hologram(hologram_id: str) -> bool:
    with _connect() as connection:
        cursor = connection.execute(
            "DELETE FROM holograms WHERE id = ?",
            (hologram_id,),
        )

    return cursor.rowcount > 0


# --- jobs -----------------------------------------------------------------

def create_job(
    *,
    id: str,
    hologram_id: str,
    created_at: str,
) -> None:
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO jobs (id, hologram_id, created_at)
            VALUES (?, ?, ?)
            """,
            (id, hologram_id, created_at),
        )


def get_job(job_id: str) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute(
            "SELECT * FROM jobs WHERE id = ?",
            (job_id,),
        ).fetchone()

    return _row_to_dict(row) if row else None


def get_job_for_hologram(hologram_id: str) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute(
            "SELECT * FROM jobs WHERE hologram_id = ? ORDER BY created_at DESC LIMIT 1",
            (hologram_id,),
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
