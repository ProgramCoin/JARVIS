# Background monitor feeding the /events stream:
#   - "tasks": everything currently running (Ultron research, refreshes,
#     plans waiting for review, hologram generations), whenever it changes
#   - "notification": when one of those finishes, fails or needs input
# plus the scheduler that starts Ultron's periodic profile refreshes.
#
# It reads the same SQLite files the features write, so the features
# themselves need no event plumbing.

# Standard library imports
import asyncio
import logging
from datetime import datetime, timezone


# Event bus
from app.events import publish, subscriber_count


# Feature storage
from holograms import storage as hologram_storage
from ultron import storage as ultron_storage


logger = logging.getLogger(__name__)


# Polling cadence: brisk while a Cortex client is connected, relaxed
# otherwise (state is still tracked so nothing is announced twice)
ACTIVE_INTERVAL_SECONDS = 2.0
IDLE_INTERVAL_SECONDS = 10.0

REFRESH_CHECK_SECONDS = 30 * 60

_JOB_LABELS = {
    "research": "Researching",
    "resume": "Resuming research",
    "refresh": "Refreshing research",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _research_tasks() -> list[dict]:
    tasks = []

    for job in ultron_storage.list_active_jobs():
        awaiting = bool(job.get("awaiting_review"))

        tasks.append(
            {
                "id": job["id"],
                "kind": "research",
                "label": "Plan ready for review"
                if awaiting
                else _JOB_LABELS.get(job.get("kind") or "research", "Researching"),
                "title": job["subject"],
                "progress": None if awaiting else job["progress_percent"],
                "profileId": job["profile_id"],
                "awaitingReview": awaiting,
            },
        )

    return tasks


def _hologram_tasks() -> list[dict]:
    return [
        {
            "id": hologram["id"],
            "kind": "hologram",
            "label": "Generating hologram",
            "title": hologram["description"],
            "progress": None,
            "hologramId": hologram["id"],
            "awaitingReview": False,
        }
        for hologram in hologram_storage.list_holograms()
        if hologram["status"] in ("pending", "generating")
    ]


def _research_notification(job_id: str) -> dict | None:
    job = ultron_storage.get_job(job_id)

    if job is None:
        return None

    profile = ultron_storage.get_profile(job["profile_id"])
    subject = profile["subject"] if profile else "Research"
    is_refresh = job.get("kind") == "refresh"

    if job["status"] == "completed":
        return {
            "title": "Refresh complete" if is_refresh else "Research complete",
            "message": f"{subject} — {profile['source_count'] if profile else 0} sources",
            "tone": "success",
            "target": {"kind": "research", "profileId": job["profile_id"]},
        }

    if job["status"] == "failed":
        return {
            "title": "Research stopped",
            "message": f"{subject} — {job.get('error') or 'failed'}",
            "tone": "warning",
            "target": {"kind": "research", "profileId": job["profile_id"]},
        }

    return None


def _hologram_notification(hologram_id: str) -> dict | None:
    hologram = hologram_storage.get_hologram(hologram_id)

    if hologram is None:
        return None

    if hologram["status"] == "ready":
        if hologram.get("source") == "primitive-fallback":
            return {
                "title": "Placeholder hologram",
                "message": (
                    f"{hologram['description']} — the generator was offline, "
                    "so a stand-in shape was used."
                ),
                "tone": "warning",
                "target": {"kind": "hologram", "hologramId": hologram_id},
            }

        return {
            "title": "Hologram ready",
            "message": hologram["description"],
            "tone": "success",
            "target": {"kind": "hologram", "hologramId": hologram_id},
        }

    if hologram["status"] == "failed":
        return {
            "title": "Hologram failed",
            "message": hologram["description"],
            "tone": "error",
            "target": {"kind": "hologram", "hologramId": hologram_id},
        }

    return None


async def _monitor_loop() -> None:
    previous_tasks: list[dict] | None = None
    previous_ids: dict[str, dict] = {}

    while True:
        try:
            research = await asyncio.to_thread(_research_tasks)
            holograms = await asyncio.to_thread(_hologram_tasks)
            tasks = research + holograms
            current_ids = {task["id"]: task for task in tasks}

            # Finished since last time → announce
            for task_id, task in previous_ids.items():
                if task_id in current_ids:
                    continue

                notification = await asyncio.to_thread(
                    _research_notification
                    if task["kind"] == "research"
                    else _hologram_notification,
                    task_id,
                )

                if notification:
                    publish("notification", notification)

            # Newly waiting for plan approval → announce
            for task_id, task in current_ids.items():
                before = previous_ids.get(task_id)

                if task["awaitingReview"] and not (before and before["awaitingReview"]):
                    publish(
                        "notification",
                        {
                            "title": "Plan ready for review",
                            "message": task["title"],
                            "tone": "info",
                            "target": {"kind": "research", "profileId": task["profileId"]},
                        },
                    )

            if tasks != previous_tasks:
                publish("tasks", tasks)

            previous_tasks = tasks
            previous_ids = current_ids
        except Exception:
            logger.exception("Activity monitor pass failed.")

        await asyncio.sleep(
            ACTIVE_INTERVAL_SECONDS if subscriber_count() else IDLE_INTERVAL_SECONDS,
        )


async def _refresh_scheduler_loop() -> None:
    # Imported here: the service pulls in the LLM client and orchestrator
    from ultron.service import ultron_service

    while True:
        try:
            due = await asyncio.to_thread(
                ultron_storage.list_profiles_due_refresh, _now_iso(),
            )

            for profile in due:
                logger.info("Starting scheduled refresh of %s", profile["subject"])
                await ultron_service.refresh_research(profile["id"])
        except Exception:
            logger.exception("Scheduled refresh check failed.")

        await asyncio.sleep(REFRESH_CHECK_SECONDS)


# Fire reminders, timers and scheduled briefings when due. Cortex shows
# and speaks them (see the "reminder" event in CoreEventsProvider).
REMINDER_CHECK_SECONDS = 10.0


async def _reminder_loop() -> None:
    from app import personal_store

    while True:
        try:
            due = await asyncio.to_thread(
                personal_store.pop_due_reminders, personal_store.now_utc(),
            )

            for reminder in due:
                publish(
                    "reminder",
                    {"id": reminder["id"], "text": reminder["text"], "kind": reminder["kind"]},
                )
        except Exception:
            logger.exception("Reminder check failed.")

        await asyncio.sleep(REMINDER_CHECK_SECONDS)


def start_activity_monitor() -> None:
    asyncio.create_task(_monitor_loop())
    asyncio.create_task(_refresh_scheduler_loop())
    asyncio.create_task(_reminder_loop())
