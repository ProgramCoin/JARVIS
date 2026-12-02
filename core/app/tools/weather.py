# Current conditions and today's forecast via Open-Meteo (free, no API
# key). Location names are resolved to coordinates with the same
# Nominatim provider the Maps feature already uses, so this doesn't add
# a second geocoder to the project.

import httpx

from intelligence.providers.nominatim import NominatimProvider


# WMO weather codes, as used by Open-Meteo's "weather_code" fields
WEATHER_CODES: dict[int, str] = {
    0: "clear sky",
    1: "mainly clear",
    2: "partly cloudy",
    3: "overcast",
    45: "fog",
    48: "depositing rime fog",
    51: "light drizzle",
    53: "moderate drizzle",
    55: "dense drizzle",
    56: "light freezing drizzle",
    57: "dense freezing drizzle",
    61: "slight rain",
    63: "moderate rain",
    65: "heavy rain",
    66: "light freezing rain",
    67: "heavy freezing rain",
    71: "slight snow fall",
    73: "moderate snow fall",
    75: "heavy snow fall",
    77: "snow grains",
    80: "slight rain showers",
    81: "moderate rain showers",
    82: "violent rain showers",
    85: "slight snow showers",
    86: "heavy snow showers",
    95: "thunderstorm",
    96: "thunderstorm with slight hail",
    99: "thunderstorm with heavy hail",
}


async def get_weather(location: str) -> dict:
    matches = await NominatimProvider().geocode(location)

    if not matches:
        return {"error": f"Could not find a location named '{location}'."}

    place = matches[0]

    return await get_weather_at(
        place.coordinates.latitude,
        place.coordinates.longitude,
        place.name,
    )


# Same as get_weather, for a point already known by coordinates (the
# map's selected target, a saved place) — no geocoding round trip
async def get_weather_at(latitude: float, longitude: float, name: str) -> dict:
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": latitude,
                "longitude": longitude,
                "current": "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m",
                "daily": "temperature_2m_max,temperature_2m_min,weather_code",
                "temperature_unit": "fahrenheit",
                "wind_speed_unit": "mph",
                "timezone": "auto",
                "forecast_days": 1,
            },
        )

        response.raise_for_status()
        data = response.json()

    current = data.get("current", {})
    daily = data.get("daily", {})
    daily_highs = daily.get("temperature_2m_max") or [None]
    daily_lows = daily.get("temperature_2m_min") or [None]

    return {
        "location": name,
        "condition": WEATHER_CODES.get(current.get("weather_code"), "unknown"),
        "temperature_f": current.get("temperature_2m"),
        "humidity_percent": current.get("relative_humidity_2m"),
        "wind_mph": current.get("wind_speed_10m"),
        "high_f_today": daily_highs[0],
        "low_f_today": daily_lows[0],
    }
