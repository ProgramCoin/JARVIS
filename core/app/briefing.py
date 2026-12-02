# The morning briefing: weather at home, a few local headlines, what
# finished in the background since the last briefing (research,
# holograms), and today's reminders — gathered in parallel, then turned
# into a short spoken summary by the local LLM. Every section is
# optional; anything that fails or isn't set up is simply left out.

import asyncio
import logging
import os
from datetime import datetime, timedelta

from app import personal_store
from app.llm import complete


logger = logging.getLogger(__name__)

# Used when no place on the map is saved as home
HOME_LOCATION = os.getenv("JARVIS_HOME_LOCATION", "").strip()

LAST_BRIEFING_KEY = "last_briefing_at"
MAX_HEADLINES = 4

BRIEFING_SYSTEM_PROMPT = """
You are JARVIS giving the user a short spoken morning briefing. Using
ONLY the facts provided, write 60-120 words of natural, warm, efficient
speech: greet them, then cover weather, anything that finished
overnight, today's reminders, and one or two headlines. Skip any section
with no facts. No lists, no markdown, no invented details.
"""


async def _weather() -> dict | None:
    from app.tools.weather import get_weather, get_weather_at

    home = await asyncio.to_thread(personal_store.get_home)

    try:
        if home:
            return await get_weather_at(home["latitude"], home["longitude"], home["name"])

        if HOME_LOCATION:
            return await get_weather(HOME_LOCATION)
    except Exception as error:
        logger.warning("Briefing weather failed: %s", error)

    return None


async def _headlines(location: str | None) -> list[dict]:
    if not location:
        return []

    try:
        from intelligence.news.service import news_intelligence_service

        result = await news_intelligence_service.get_location_intelligence(
            location, limit=MAX_HEADLINES,
        )
    except Exception as error:
        logger.warning("Briefing headlines failed: %s", error)
        return []

    return [
        {"title": report.title, "url": getattr(report, "url", None)}
        for report in result.reports[:MAX_HEADLINES]
    ]


def _overnight(since: str) -> list[str]:
    from holograms import storage as hologram_storage
    from ultron import storage as ultron_storage

    items = []

    for profile in ultron_storage.list_profiles():
        if profile["completed_at"] and profile["completed_at"] >= since and profile["status"] == "ready":
            items.append(
                f"Research finished: {profile['subject']} ({profile['source_count']} sources)",
            )

    for hologram in hologram_storage.list_holograms():
        if hologram["completed_at"] and hologram["completed_at"] >= since and hologram["status"] == "ready":
            items.append(f"Hologram ready: {hologram['description']}")

    return items


def _todays_reminders() -> list[str]:
    now = personal_store.now_utc()
    end_of_day = now.astimezone(personal_store.LOCAL_TZ).replace(
        hour=23, minute=59, second=59,
    )

    items = []

    for reminder in personal_store.list_reminders():
        if reminder["kind"] != "reminder":
            continue

        due = datetime.fromisoformat(reminder["due_at"])

        if due <= end_of_day:
            local = due.astimezone(personal_store.LOCAL_TZ)
            items.append(f"{local.strftime('%I:%M %p').lstrip('0')} — {reminder['text']}")

    return items


async def build_briefing() -> dict:
    last = await asyncio.to_thread(personal_store.get_setting, LAST_BRIEFING_KEY)
    since = last or (personal_store.now_utc() - timedelta(hours=24)).isoformat()

    home = await asyncio.to_thread(personal_store.get_home)
    news_location = home["name"] if home else HOME_LOCATION or None

    weather, headlines, overnight, reminders = await asyncio.gather(
        _weather(),
        _headlines(news_location),
        asyncio.to_thread(_overnight, since),
        asyncio.to_thread(_todays_reminders),
    )

    local_now = personal_store.now_utc().astimezone(personal_store.LOCAL_TZ)
    facts = [f"Now: {local_now.strftime('%A, %B %d, %I:%M %p')}"]

    if weather and not weather.get("error"):
        facts.append(
            f"Weather in {weather['location']}: {weather['condition']}, "
            f"{weather['temperature_f']}°F now, high {weather['high_f_today']}°F, "
            f"low {weather['low_f_today']}°F, wind {weather['wind_mph']} mph",
        )

    facts += [f"Overnight: {item}" for item in overnight]
    facts += [f"Reminder today: {item}" for item in reminders]
    facts += [f"Headline: {item['title']}" for item in headlines]

    try:
        spoken = await complete(
            [
                {"role": "system", "content": BRIEFING_SYSTEM_PROMPT},
                {"role": "user", "content": "\n".join(facts)},
            ],
            temperature=0.5,
            max_tokens=260,
        )
    except Exception as error:
        logger.warning("Briefing summary failed: %s", error)
        spoken = "Good morning. " + " ".join(facts[1:3])

    await asyncio.to_thread(
        personal_store.set_setting, LAST_BRIEFING_KEY, personal_store.now_utc().isoformat(),
    )

    return {
        "spoken": spoken.strip(),
        "weather": weather if weather and not weather.get("error") else None,
        "headlines": headlines,
        "overnight": overnight,
        "reminders": reminders,
        "location": news_location,
    }
