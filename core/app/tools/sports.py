# Team schedules/scores via TheSportsDB v1 JSON API. Defaults to the
# project's long-standing shared test key ("3"), which still works for
# these basic endpoints without any signup. For higher limits, get a
# personal free key at https://www.thesportsdb.com/api.php and set
# THESPORTSDB_API_KEY.

import asyncio
import os

import httpx


THESPORTSDB_API_KEY = os.getenv("THESPORTSDB_API_KEY", "3").strip() or "3"
BASE_URL = f"https://www.thesportsdb.com/api/v1/json/{THESPORTSDB_API_KEY}"


def _opponent(event: dict, team_name: str) -> str | None:
    if event.get("strHomeTeam") == team_name:
        return event.get("strAwayTeam")

    return event.get("strHomeTeam")


async def sports_score(team: str) -> dict:
    async with httpx.AsyncClient(timeout=10.0) as client:
        search = await client.get(
            f"{BASE_URL}/searchteams.php",
            params={"t": team},
        )
        search.raise_for_status()

        teams = search.json().get("teams") or []

        if not teams:
            return {"error": f"Could not find a team named '{team}'."}

        team_id = teams[0]["idTeam"]
        team_name = teams[0]["strTeam"]

        last_response, next_response = await asyncio.gather(
            client.get(f"{BASE_URL}/eventslast.php", params={"id": team_id}),
            client.get(f"{BASE_URL}/eventsnext.php", params={"id": team_id}),
        )
        last_response.raise_for_status()
        next_response.raise_for_status()

    result: dict = {"team": team_name}

    last_events = (last_response.json().get("results") or [])[:1]
    next_events = (next_response.json().get("events") or [])[:1]

    if last_events:
        event = last_events[0]
        result["last_match"] = {
            "opponent": _opponent(event, team_name),
            "date": event.get("dateEvent"),
            "home_team": event.get("strHomeTeam"),
            "away_team": event.get("strAwayTeam"),
            "score": f"{event.get('intHomeScore')}-{event.get('intAwayScore')}",
            "league": event.get("strLeague"),
        }

    if next_events:
        event = next_events[0]
        result["next_match"] = {
            "opponent": _opponent(event, team_name),
            "date": event.get("dateEvent"),
            "time": event.get("strTime"),
            "league": event.get("strLeague"),
        }

    if not last_events and not next_events:
        result["note"] = "No recent or upcoming match data was found."

    return result
