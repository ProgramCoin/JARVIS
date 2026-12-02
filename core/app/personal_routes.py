# HTTP routes for JARVIS's personal data and the features built on it:
# memories, reminders, saved places (+ distance from home and weather at
# a point, for the map), the morning briefing, and telemetry history.

import asyncio
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app import personal_store
from app.tools import personal


router = APIRouter(tags=["personal"])


def _not_found(what: str) -> HTTPException:
    return HTTPException(status_code=404, detail=f"{what} not found.")


# --- memories -------------------------------------------------------------

class MemoryCreate(BaseModel):
    text: str = Field(min_length=1, max_length=500)


@router.get("/memory")
async def list_memories() -> list[dict]:
    return await asyncio.to_thread(personal_store.list_memories)


@router.post("/memory")
async def add_memory(request: MemoryCreate) -> dict:
    return await asyncio.to_thread(personal_store.add_memory, request.text)


@router.delete("/memory/{memory_id}", status_code=204)
async def delete_memory(memory_id: int) -> None:
    if not await asyncio.to_thread(personal_store.delete_memory, memory_id):
        raise _not_found("Memory")


# --- reminders ------------------------------------------------------------

class ReminderCreate(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    minutesFromNow: float | None = None
    time: str | None = Field(default=None, pattern=r"^\d{1,2}:\d{2}$")
    repeat: Literal["none", "daily", "weekdays"] = "none"
    kind: Literal["reminder", "briefing"] = "reminder"


@router.get("/reminders")
async def list_reminders() -> list[dict]:
    return (await personal.list_reminders())["reminders"]


@router.post("/reminders")
async def add_reminder(request: ReminderCreate) -> dict:
    result = await personal.set_reminder(
        request.text, request.minutesFromNow, request.time, request.repeat, request.kind,
    )

    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])

    return result["set"]


@router.delete("/reminders/{reminder_id}", status_code=204)
async def delete_reminder(reminder_id: int) -> None:
    if not await asyncio.to_thread(personal_store.delete_reminder, reminder_id):
        raise _not_found("Reminder")


# --- places -------------------------------------------------------------

class PlaceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    note: str | None = Field(default=None, max_length=500)
    isHome: bool = False


def _place_out(place: dict) -> dict:
    return {
        "id": place["id"],
        "name": place["name"],
        "latitude": place["latitude"],
        "longitude": place["longitude"],
        "note": place["note"],
        "isHome": bool(place["is_home"]),
    }


@router.get("/places")
async def list_places() -> list[dict]:
    return [_place_out(place) for place in await asyncio.to_thread(personal_store.list_places)]


@router.post("/places")
async def add_place(request: PlaceCreate) -> dict:
    place = await asyncio.to_thread(
        personal_store.add_place,
        request.name,
        request.latitude,
        request.longitude,
        request.note,
        request.isHome,
    )

    return _place_out(place)


@router.post("/places/{place_id}/home")
async def set_home(place_id: int) -> dict:
    if not await asyncio.to_thread(personal_store.set_home, place_id):
        raise _not_found("Place")

    return _place_out(await asyncio.to_thread(personal_store.get_place, place_id))


@router.delete("/places/{place_id}", status_code=204)
async def delete_place(place_id: int) -> None:
    if not await asyncio.to_thread(personal_store.delete_place, place_id):
        raise _not_found("Place")


# Distance (and driving time, when the router answers) from home to a point
@router.get("/places/distance-from-home")
async def distance_from_home(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
) -> dict:
    home = await asyncio.to_thread(personal_store.get_home)

    if home is None:
        return {"home": None}

    result = {
        "home": home["name"],
        "straightLineMiles": round(
            personal.haversine_miles(home["latitude"], home["longitude"], lat, lon), 1,
        ),
    }

    route = await personal.driving_route(home["latitude"], home["longitude"], lat, lon)

    if route:
        result["drivingMiles"] = route["driving_miles"]
        result["drivingMinutes"] = route["driving_minutes"]

    return result


# Current weather at a map point
@router.get("/maps/weather")
async def weather_at(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    name: str = Query("", max_length=200),
) -> dict:
    from app.tools.weather import get_weather_at

    try:
        return await get_weather_at(lat, lon, name or f"{lat:.3f}, {lon:.3f}")
    except Exception as error:
        raise HTTPException(status_code=502, detail=f"Weather unavailable: {error}") from error


# --- briefing ---------------------------------------------------------------

@router.post("/briefing")
async def briefing() -> dict:
    from app.briefing import build_briefing

    return await build_briefing()


# --- telemetry history ------------------------------------------------------

_RANGES = {"1h": (1, 60), "24h": (24, 96), "7d": (168, 84)}


@router.get("/system/history")
async def telemetry_history(range: Literal["1h", "24h", "7d"] = "24h") -> dict:
    hours, buckets = _RANGES[range]

    return {
        "range": range,
        "points": await asyncio.to_thread(personal_store.telemetry_history, hours, buckets),
    }
