# JARVIS's everyday tools: memory, reminders, a calculator, unit
# conversion, world time, distances, Spotify by name, and the PC itself
# (opening links/apps and listing what's open, via the host agent).
# Every function returns a plain dict for the model; failures come back
# as {"error": ...} rather than raising.

import ast
import asyncio
import math
import operator
import os
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx

from app import personal_store


# --- memory -------------------------------------------------------------

async def remember_fact(fact: str) -> dict:
    fact = fact.strip()

    if not fact:
        return {"error": "Nothing to remember."}

    memory = await asyncio.to_thread(personal_store.add_memory, fact)
    return {"remembered": memory["text"]}


async def forget_fact(about: str) -> dict:
    words = {word for word in about.lower().split() if len(word) > 2}
    memories = await asyncio.to_thread(personal_store.list_memories)

    # Forget the memory sharing the most words with the request
    scored = sorted(
        memories,
        key=lambda memory: len(words & set(memory["text"].lower().split())),
        reverse=True,
    )

    if not scored or not words & set(scored[0]["text"].lower().split()):
        return {"error": "I don't have a memory matching that."}

    await asyncio.to_thread(personal_store.delete_memory, scored[0]["id"])
    return {"forgot": scored[0]["text"]}


# --- reminders ------------------------------------------------------------

def _describe(reminder: dict) -> dict:
    due_local = datetime.fromisoformat(reminder["due_at"]).astimezone(personal_store.LOCAL_TZ)

    return {
        "id": reminder["id"],
        "text": reminder["text"],
        "kind": reminder["kind"],
        "when": due_local.strftime("%a %b %d, %I:%M %p").replace(" 0", " "),
        "repeat": reminder["repeat"],
    }


async def set_reminder(
    text: str,
    minutes_from_now: float | None = None,
    time: str | None = None,
    repeat: str = "none",
    kind: str = "reminder",
) -> dict:
    repeat = repeat if repeat in ("none", "daily", "weekdays") else "none"
    kind = kind if kind in ("reminder", "briefing") else "reminder"

    if minutes_from_now is not None:
        if minutes_from_now <= 0 or minutes_from_now > 60 * 24 * 365:
            return {"error": "The delay must be between a minute and a year."}

        due = personal_store.now_utc() + timedelta(minutes=float(minutes_from_now))
    elif time:
        try:
            hour, minute = (int(part) for part in time.strip().split(":")[:2])
            due = personal_store.local_time_to_utc(hour, minute, repeat)
        except ValueError:
            return {"error": "Give the time as HH:MM in 24-hour time, e.g. 08:00 or 17:30."}
    else:
        return {"error": "Say when — a number of minutes from now, or a time of day."}

    reminder = await asyncio.to_thread(
        personal_store.add_reminder, text or "Reminder", due, kind=kind, repeat=repeat,
    )

    return {"set": _describe(reminder)}


async def list_reminders() -> dict:
    reminders = await asyncio.to_thread(personal_store.list_reminders)
    return {"reminders": [_describe(reminder) for reminder in reminders]}


async def cancel_reminder(about: str) -> dict:
    words = {word for word in about.lower().split() if len(word) > 2}
    reminders = await asyncio.to_thread(personal_store.list_reminders)

    for reminder in sorted(
        reminders,
        key=lambda item: len(words & set(item["text"].lower().split())),
        reverse=True,
    ):
        if words & set(reminder["text"].lower().split()) or about.strip() == str(reminder["id"]):
            await asyncio.to_thread(personal_store.delete_reminder, reminder["id"])
            return {"cancelled": reminder["text"]}

    return {"error": "No reminder matches that."}


# --- calculator -----------------------------------------------------------

_OPERATORS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}

_FUNCTIONS = {
    "sqrt": math.sqrt, "sin": math.sin, "cos": math.cos, "tan": math.tan,
    "asin": math.asin, "acos": math.acos, "atan": math.atan,
    "log": math.log, "log10": math.log10, "log2": math.log2, "exp": math.exp,
    "abs": abs, "round": round, "floor": math.floor, "ceil": math.ceil,
    "radians": math.radians, "degrees": math.degrees,
}

_CONSTANTS = {"pi": math.pi, "e": math.e, "tau": math.tau}


def _evaluate(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _evaluate(node.body)

    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value

    if isinstance(node, ast.Name) and node.id in _CONSTANTS:
        return _CONSTANTS[node.id]

    if isinstance(node, ast.BinOp) and type(node.op) in _OPERATORS:
        left, right = _evaluate(node.left), _evaluate(node.right)

        if isinstance(node.op, ast.Pow) and (abs(right) > 1000 or abs(left) > 1e100):
            raise ValueError("That power is too large.")

        return _OPERATORS[type(node.op)](left, right)

    if isinstance(node, ast.UnaryOp) and type(node.op) in _OPERATORS:
        return _OPERATORS[type(node.op)](_evaluate(node.operand))

    if (
        isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and node.func.id in _FUNCTIONS
        and not node.keywords
    ):
        return _FUNCTIONS[node.func.id](*(_evaluate(arg) for arg in node.args))

    raise ValueError("Only numbers, + - * / ** % //, parentheses and common math functions are allowed.")


async def calculate(expression: str) -> dict:
    cleaned = expression.replace("^", "**").replace("×", "*").replace("÷", "/").replace(",", "")

    try:
        result = _evaluate(ast.parse(cleaned, mode="eval"))
    except ZeroDivisionError:
        return {"error": "That divides by zero."}
    except (ValueError, SyntaxError, TypeError, OverflowError) as error:
        return {"error": f"Couldn't calculate that: {error}"}

    if isinstance(result, float) and result.is_integer() and abs(result) < 1e15:
        result = int(result)
    elif isinstance(result, float):
        result = round(result, 10)

    return {"expression": expression, "result": result}


# --- unit conversion --------------------------------------------------------

# Factor to the dimension's base unit
_UNITS: dict[str, tuple[str, float]] = {}


def _add(dimension: str, factor: float, *names: str) -> None:
    for name in names:
        _UNITS[name] = (dimension, factor)


_add("length", 1, "m", "meter", "meters", "metre", "metres")
_add("length", 1000, "km", "kilometer", "kilometers", "kilometre", "kilometres")
_add("length", 0.01, "cm", "centimeter", "centimeters")
_add("length", 0.001, "mm", "millimeter", "millimeters")
_add("length", 1609.344, "mi", "mile", "miles")
_add("length", 0.9144, "yd", "yard", "yards")
_add("length", 0.3048, "ft", "foot", "feet")
_add("length", 0.0254, "in", "inch", "inches")
_add("length", 1852, "nmi", "nautical mile", "nautical miles")
_add("mass", 1, "kg", "kilogram", "kilograms", "kilo", "kilos")
_add("mass", 0.001, "g", "gram", "grams")
_add("mass", 1e-6, "mg", "milligram", "milligrams")
_add("mass", 0.45359237, "lb", "lbs", "pound", "pounds")
_add("mass", 0.028349523125, "oz", "ounce", "ounces")
_add("mass", 1000, "t", "tonne", "tonnes", "metric ton")
_add("mass", 6.35029318, "st", "stone")
_add("volume", 1, "l", "liter", "liters", "litre", "litres")
_add("volume", 0.001, "ml", "milliliter", "milliliters")
_add("volume", 3.785411784, "gal", "gallon", "gallons")
_add("volume", 0.946352946, "qt", "quart", "quarts")
_add("volume", 0.473176473, "pt", "pint", "pints")
_add("volume", 0.2365882365, "cup", "cups")
_add("volume", 0.0295735295625, "floz", "fl oz", "fluid ounce", "fluid ounces")
_add("volume", 0.01478676478125, "tbsp", "tablespoon", "tablespoons")
_add("volume", 0.00492892159375, "tsp", "teaspoon", "teaspoons")
_add("volume", 1000, "m3", "cubic meter", "cubic meters")
_add("volume", 0.016387064, "cc", "ci", "cubic inch", "cubic inches")
_add("speed", 1, "m/s", "mps")
_add("speed", 1 / 3.6, "km/h", "kph", "kmh")
_add("speed", 0.44704, "mph")
_add("speed", 0.514444, "knot", "knots", "kn")
_add("area", 1, "m2", "sq m", "square meter", "square meters")
_add("area", 1e6, "km2", "sq km", "square kilometer", "square kilometers")
_add("area", 0.09290304, "ft2", "sq ft", "square foot", "square feet")
_add("area", 4046.8564224, "acre", "acres")
_add("area", 10000, "ha", "hectare", "hectares")
_add("data", 1, "b", "byte", "bytes")
_add("data", 1e3, "kb", "kilobyte", "kilobytes")
_add("data", 1e6, "mb", "megabyte", "megabytes")
_add("data", 1e9, "gb", "gigabyte", "gigabytes")
_add("data", 1e12, "tb", "terabyte", "terabytes")
_add("data", 1024, "kib")
_add("data", 1024 ** 2, "mib")
_add("data", 1024 ** 3, "gib")
_add("data", 1024 ** 4, "tib")
_add("time", 1, "s", "sec", "second", "seconds")
_add("time", 60, "min", "minute", "minutes")
_add("time", 3600, "h", "hr", "hour", "hours")
_add("time", 86400, "day", "days")
_add("time", 604800, "week", "weeks")
_add("pressure", 1, "kpa", "kilopascal", "kilopascals")
_add("pressure", 6.894757293, "psi")
_add("pressure", 100, "bar")
_add("pressure", 101.325, "atm", "atmosphere", "atmospheres")
_add("power", 1, "kw", "kilowatt", "kilowatts")
_add("power", 0.001, "w", "watt", "watts")
_add("power", 0.745699872, "hp", "horsepower", "bhp", "whp")
_add("power", 0.73549875, "ps", "metric horsepower")
_add("torque", 1, "nm", "n m", "newton meter", "newton meters")
_add("torque", 1.3558179483, "lbft", "lb ft", "lb-ft", "ft-lb", "ft lb", "pound feet", "foot pounds")

_TEMPERATURES = {
    "c": "c", "celsius": "c", "°c": "c",
    "f": "f", "fahrenheit": "f", "°f": "f",
    "k": "k", "kelvin": "k",
}


def _to_celsius(value: float, unit: str) -> float:
    return {"c": value, "f": (value - 32) * 5 / 9, "k": value - 273.15}[unit]


def _from_celsius(value: float, unit: str) -> float:
    return {"c": value, "f": value * 9 / 5 + 32, "k": value + 273.15}[unit]


async def convert_units(value: float, from_unit: str, to_unit: str) -> dict:
    source = from_unit.strip().lower().replace("degrees ", "")
    target = to_unit.strip().lower().replace("degrees ", "")

    if source in _TEMPERATURES and target in _TEMPERATURES:
        result = _from_celsius(_to_celsius(float(value), _TEMPERATURES[source]), _TEMPERATURES[target])
    elif source in _UNITS and target in _UNITS:
        (source_dimension, source_factor) = _UNITS[source]
        (target_dimension, target_factor) = _UNITS[target]

        if source_dimension != target_dimension:
            return {"error": f"Can't convert {source_dimension} to {target_dimension}."}

        result = float(value) * source_factor / target_factor
    else:
        unknown = source if source not in _UNITS and source not in _TEMPERATURES else target
        return {"error": f"I don't know the unit '{unknown}'."}

    return {
        "value": value,
        "from": from_unit,
        "to": to_unit,
        "result": round(result, 6 if abs(result) < 1 else 4),
    }


# --- world time -----------------------------------------------------------

async def time_in(place: str) -> dict:
    place = place.strip()

    # A time zone name works directly ("Europe/London", "UTC")
    try:
        zone = ZoneInfo(place)
        name = place
    except Exception:
        async with httpx.AsyncClient(timeout=8.0) as client:
            response = await client.get(
                "https://geocoding-api.open-meteo.com/v1/search",
                params={"name": place, "count": 1},
            )

        response.raise_for_status()
        results = response.json().get("results") or []

        if not results or not results[0].get("timezone"):
            return {"error": f"I couldn't find the time zone for '{place}'."}

        zone = ZoneInfo(results[0]["timezone"])
        name = ", ".join(
            part for part in (results[0].get("name"), results[0].get("country")) if part
        )

    now = datetime.now(timezone.utc).astimezone(zone)
    here = datetime.now(timezone.utc).astimezone(personal_store.LOCAL_TZ)
    difference = (now.utcoffset() - here.utcoffset()).total_seconds() / 3600

    return {
        "place": name,
        "time": now.strftime("%I:%M %p").lstrip("0"),
        "date": now.strftime("%A, %B %d"),
        "hours_ahead_of_you": difference,
    }


# --- distances ----------------------------------------------------------------

def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 3958.7613
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


async def _resolve_place(name: str) -> dict | None:
    saved = await asyncio.to_thread(personal_store.find_place, name)

    if saved:
        return {"name": saved["name"], "latitude": saved["latitude"], "longitude": saved["longitude"]}

    from intelligence.providers.nominatim import NominatimProvider

    matches = await NominatimProvider().geocode(name)

    if not matches:
        return None

    return {
        "name": matches[0].name,
        "latitude": matches[0].coordinates.latitude,
        "longitude": matches[0].coordinates.longitude,
    }


async def driving_route(lat1: float, lon1: float, lat2: float, lon2: float) -> dict | None:
    """Driving distance/time from the public OSRM demo router (light use
    only). None when it's unavailable — callers fall back to a straight
    line."""
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            response = await client.get(
                f"https://router.project-osrm.org/route/v1/driving/{lon1},{lat1};{lon2},{lat2}",
                params={"overview": "false"},
            )

        response.raise_for_status()
        route = response.json()["routes"][0]
    except Exception:
        return None

    return {
        "driving_miles": round(route["distance"] / 1609.344, 1),
        "driving_minutes": round(route["duration"] / 60),
    }


async def distance_between(origin: str, destination: str) -> dict:
    start = await _resolve_place(origin)
    end = await _resolve_place(destination)

    if start is None or end is None:
        missing = origin if start is None else destination

        if missing.strip().lower() in ("home", "my house", "my home"):
            return {"error": "No home is set — save a place as home on the map first."}

        return {"error": f"I couldn't find '{missing}'."}

    result = {
        "from": start["name"],
        "to": end["name"],
        "straight_line_miles": round(
            haversine_miles(start["latitude"], start["longitude"], end["latitude"], end["longitude"]), 1,
        ),
    }

    route = await driving_route(start["latitude"], start["longitude"], end["latitude"], end["longitude"])

    if route:
        result.update(route)

    return result


# --- Spotify ------------------------------------------------------------------

async def play_on_spotify(query: str, kind: str = "track") -> dict:
    from spotify import client

    try:
        return await client.search_and_play(query, kind)
    except Exception as error:
        return {"error": str(error)}


async def save_current_song() -> dict:
    from spotify import client

    try:
        return await client.save_current_track()
    except Exception as error:
        return {"error": str(error)}


async def spotify_now_playing() -> dict:
    from spotify import client

    try:
        payload = await client.get_currently_playing()
    except Exception as error:
        return {"error": str(error)}

    track = (payload or {}).get("item")

    if not track:
        return {"playing": None}

    return {
        "playing": track.get("name"),
        "by": ", ".join(artist["name"] for artist in track.get("artists", [])),
        "album": (track.get("album") or {}).get("name"),
        "is_playing": payload.get("is_playing"),
    }


# --- the PC (host agent) ------------------------------------------------------

HOST_AGENT_BASE = os.getenv("HOST_AGENT_BASE_URL", "http://host.docker.internal:9090")
HOST_AGENT_TOKEN = os.getenv("HOST_AGENT_TOKEN", "").strip()


async def _host_agent(method: str, path: str, body: dict | None = None) -> dict:
    if not HOST_AGENT_TOKEN:
        return {
            "error": (
                "PC control isn't set up — add the same HOST_AGENT_TOKEN to "
                ".env and the host agent's environment, then restart both."
            ),
        }

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.request(
                method,
                f"{HOST_AGENT_BASE}{path}",
                json=body,
                headers={"X-Agent-Token": HOST_AGENT_TOKEN},
            )
    except httpx.RequestError:
        return {"error": "The host agent on the PC isn't running."}

    try:
        data = response.json()
    except ValueError:
        data = {}

    if response.status_code >= 400:
        return {"error": data.get("error") or f"The host agent refused ({response.status_code})."}

    return data


async def open_on_pc(target: str) -> dict:
    return await _host_agent("POST", "/open", {"target": target.strip()})


async def whats_on_screen() -> dict:
    return await _host_agent("GET", "/windows")
