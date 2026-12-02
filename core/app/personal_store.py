# JARVIS's own small database (separate from Ultron's and the holograms'):
#   - memories: facts the user asked JARVIS to remember
#   - reminders: one-off and repeating reminders, and scheduled briefings
#   - places: saved map locations, one of which can be "home"
#   - telemetry_samples: CPU/GPU/RAM/network history for the charts
#   - settings: small key/value state (e.g. when the last briefing ran)
#
# Plain synchronous sqlite3, like the other stores — callers use
# asyncio.to_thread.

import os
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo


DB_PATH = os.getenv("JARVIS_DB_PATH", "/data/jarvis.db")

# The user's local time zone — reminder times like "8:00" and "today"
# are interpreted in it
LOCAL_TZ = ZoneInfo(os.getenv("JARVIS_TIMEZONE", "America/Chicago"))

# Telemetry history kept, and the shortest gap between stored samples
HISTORY_DAYS = 7
SAMPLE_INTERVAL_SECONDS = 60


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS memories (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    text        TEXT NOT NULL,
    created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    text        TEXT NOT NULL,
    kind        TEXT NOT NULL DEFAULT 'reminder' CHECK (kind IN ('reminder', 'briefing')),
    due_at      TEXT NOT NULL,
    repeat      TEXT NOT NULL DEFAULT 'none' CHECK (repeat IN ('none', 'daily', 'weekdays')),
    created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS places (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    latitude    REAL NOT NULL,
    longitude   REAL NOT NULL,
    note        TEXT,
    is_home     INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS telemetry_samples (
    ts          TEXT PRIMARY KEY,
    cpu         REAL,
    mem         REAL,
    gpu         REAL,
    gpu0        REAL,
    gpu_temp    REAL,
    net_up      REAL,
    net_down    REAL
);

CREATE TABLE IF NOT EXISTS settings (
    key    TEXT PRIMARY KEY,
    value  TEXT NOT NULL
);
"""


@contextmanager
def _connect() -> Iterator[sqlite3.Connection]:
    connection = sqlite3.connect(DB_PATH, timeout=30.0)
    connection.execute("PRAGMA journal_mode=WAL")
    connection.row_factory = sqlite3.Row

    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def _rows(rows) -> list[dict[str, Any]]:
    return [dict(row) for row in rows]


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def init_schema() -> None:
    directory = os.path.dirname(DB_PATH)

    if directory:
        os.makedirs(directory, exist_ok=True)

    with _connect() as connection:
        connection.executescript(SCHEMA_SQL)


# --- settings ------------------------------------------------------------

def get_setting(key: str) -> str | None:
    with _connect() as connection:
        row = connection.execute(
            "SELECT value FROM settings WHERE key = ?", (key,),
        ).fetchone()

    return row["value"] if row else None


def set_setting(key: str, value: str) -> None:
    with _connect() as connection:
        connection.execute(
            "INSERT INTO settings (key, value) VALUES (?, ?) "
            "ON CONFLICT (key) DO UPDATE SET value = excluded.value",
            (key, value),
        )


# --- memories --------------------------------------------------------------

def add_memory(text: str) -> dict[str, Any]:
    created_at = now_utc().isoformat()

    with _connect() as connection:
        cursor = connection.execute(
            "INSERT INTO memories (text, created_at) VALUES (?, ?)",
            (text.strip(), created_at),
        )

    return {"id": cursor.lastrowid, "text": text.strip(), "created_at": created_at}


def list_memories() -> list[dict[str, Any]]:
    with _connect() as connection:
        return _rows(connection.execute(
            "SELECT * FROM memories ORDER BY created_at ASC",
        ).fetchall())


def delete_memory(memory_id: int) -> bool:
    with _connect() as connection:
        cursor = connection.execute("DELETE FROM memories WHERE id = ?", (memory_id,))

    return cursor.rowcount > 0


# --- reminders ---------------------------------------------------------------

def _next_occurrence(due: datetime, repeat: str) -> datetime:
    """The next time a repeating reminder fires after `due` (UTC)."""
    local = due.astimezone(LOCAL_TZ)

    while True:
        local = local + timedelta(days=1)

        if repeat == "daily" or local.weekday() < 5:
            return local.astimezone(timezone.utc)


def local_time_to_utc(hour: int, minute: int, repeat: str = "none") -> datetime:
    """Today at HH:MM local time, or the next valid day if that's passed
    (or, for weekday repeats, falls on a weekend)."""
    now_local = now_utc().astimezone(LOCAL_TZ)
    candidate = now_local.replace(hour=hour, minute=minute, second=0, microsecond=0)

    if candidate <= now_local:
        candidate = candidate + timedelta(days=1)

    while repeat == "weekdays" and candidate.weekday() >= 5:
        candidate = candidate + timedelta(days=1)

    return candidate.astimezone(timezone.utc)


def add_reminder(
    text: str,
    due_at: datetime,
    *,
    kind: str = "reminder",
    repeat: str = "none",
) -> dict[str, Any]:
    with _connect() as connection:
        cursor = connection.execute(
            """
            INSERT INTO reminders (text, kind, due_at, repeat, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (text.strip(), kind, due_at.isoformat(), repeat, now_utc().isoformat()),
        )

    return get_reminder(cursor.lastrowid)


def get_reminder(reminder_id: int) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute(
            "SELECT * FROM reminders WHERE id = ?", (reminder_id,),
        ).fetchone()

    return dict(row) if row else None


def list_reminders() -> list[dict[str, Any]]:
    with _connect() as connection:
        return _rows(connection.execute(
            "SELECT * FROM reminders ORDER BY due_at ASC",
        ).fetchall())


def delete_reminder(reminder_id: int) -> bool:
    with _connect() as connection:
        cursor = connection.execute("DELETE FROM reminders WHERE id = ?", (reminder_id,))

    return cursor.rowcount > 0


# Reminders whose time has come: one-offs are removed, repeating ones
# move to their next occurrence. Returns what fired.
def pop_due_reminders(now: datetime) -> list[dict[str, Any]]:
    fired = []

    with _connect() as connection:
        rows = _rows(connection.execute(
            "SELECT * FROM reminders WHERE due_at <= ? ORDER BY due_at ASC",
            (now.isoformat(),),
        ).fetchall())

        for row in rows:
            fired.append(row)

            if row["repeat"] == "none":
                connection.execute("DELETE FROM reminders WHERE id = ?", (row["id"],))
                continue

            next_due = datetime.fromisoformat(row["due_at"])

            while next_due <= now:
                next_due = _next_occurrence(next_due, row["repeat"])

            connection.execute(
                "UPDATE reminders SET due_at = ? WHERE id = ?",
                (next_due.isoformat(), row["id"]),
            )

    return fired


# --- places ----------------------------------------------------------------

def add_place(
    name: str,
    latitude: float,
    longitude: float,
    note: str | None = None,
    is_home: bool = False,
) -> dict[str, Any]:
    with _connect() as connection:
        if is_home:
            connection.execute("UPDATE places SET is_home = 0")

        cursor = connection.execute(
            """
            INSERT INTO places (name, latitude, longitude, note, is_home, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (name.strip(), latitude, longitude, note, int(is_home), now_utc().isoformat()),
        )

    return get_place(cursor.lastrowid)


def get_place(place_id: int) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute("SELECT * FROM places WHERE id = ?", (place_id,)).fetchone()

    return dict(row) if row else None


def list_places() -> list[dict[str, Any]]:
    with _connect() as connection:
        return _rows(connection.execute(
            "SELECT * FROM places ORDER BY is_home DESC, name ASC",
        ).fetchall())


def get_home() -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute("SELECT * FROM places WHERE is_home = 1").fetchone()

    return dict(row) if row else None


def set_home(place_id: int) -> bool:
    with _connect() as connection:
        connection.execute("UPDATE places SET is_home = 0")
        cursor = connection.execute(
            "UPDATE places SET is_home = 1 WHERE id = ?", (place_id,),
        )

    return cursor.rowcount > 0


def delete_place(place_id: int) -> bool:
    with _connect() as connection:
        cursor = connection.execute("DELETE FROM places WHERE id = ?", (place_id,))

    return cursor.rowcount > 0


def find_place(name: str) -> dict[str, Any] | None:
    """A saved place by (case-insensitive, partial) name — "home" means
    the home place."""
    if name.strip().lower() in ("home", "my house", "my home"):
        return get_home()

    with _connect() as connection:
        row = connection.execute(
            "SELECT * FROM places WHERE lower(name) LIKE ? ORDER BY length(name) ASC LIMIT 1",
            (f"%{name.strip().lower()}%",),
        ).fetchone()

    return dict(row) if row else None


# --- telemetry history -------------------------------------------------------

def add_telemetry_sample(sample: dict[str, Any]) -> bool:
    """Store a sample unless the last one is under a minute old. Prunes
    anything older than HISTORY_DAYS. Returns whether it was stored."""
    now = now_utc()

    with _connect() as connection:
        last = connection.execute(
            "SELECT ts FROM telemetry_samples ORDER BY ts DESC LIMIT 1",
        ).fetchone()

        if last and (now - datetime.fromisoformat(last["ts"])).total_seconds() < SAMPLE_INTERVAL_SECONDS:
            return False

        connection.execute(
            """
            INSERT OR REPLACE INTO telemetry_samples
                (ts, cpu, mem, gpu, gpu0, gpu_temp, net_up, net_down)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                now.isoformat(),
                sample.get("cpu"),
                sample.get("mem"),
                sample.get("gpu"),
                sample.get("gpu0"),
                sample.get("gpu_temp"),
                sample.get("net_up"),
                sample.get("net_down"),
            ),
        )
        connection.execute(
            "DELETE FROM telemetry_samples WHERE ts < ?",
            ((now - timedelta(days=HISTORY_DAYS)).isoformat(),),
        )

    return True


def telemetry_history(hours: int, buckets: int) -> list[dict[str, Any]]:
    """Averages over `buckets` equal time slices of the last `hours`."""
    now = now_utc()
    start = now - timedelta(hours=hours)
    width = (now - start).total_seconds() / buckets

    with _connect() as connection:
        rows = _rows(connection.execute(
            "SELECT * FROM telemetry_samples WHERE ts >= ? ORDER BY ts ASC",
            (start.isoformat(),),
        ).fetchall())

    slices: list[list[dict[str, Any]]] = [[] for _ in range(buckets)]

    for row in rows:
        offset = (datetime.fromisoformat(row["ts"]) - start).total_seconds()
        slices[min(buckets - 1, max(0, int(offset // width)))].append(row)

    fields = ("cpu", "mem", "gpu", "gpu0", "gpu_temp", "net_up", "net_down")
    history = []

    for index, members in enumerate(slices):
        point: dict[str, Any] = {
            "ts": (start + timedelta(seconds=width * (index + 0.5))).isoformat(),
        }

        for field in fields:
            values = [row[field] for row in members if row[field] is not None]
            point[field] = round(sum(values) / len(values), 2) if values else None

        history.append(point)

    return history
