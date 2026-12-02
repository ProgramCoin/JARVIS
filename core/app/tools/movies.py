# Movie/TV lookups via OMDb. Needs a free API key from
# https://www.omdbapi.com/apikey.aspx (1,000 requests/day on the free
# tier) — set OMDB_API_KEY.

import os

import httpx


OMDB_API_KEY = os.getenv("OMDB_API_KEY", "").strip()


async def movie_info(title: str) -> dict:
    if not OMDB_API_KEY:
        return {
            "error": (
                "The movie lookup isn't configured — OMDB_API_KEY is not "
                "set. Get a free key at https://www.omdbapi.com/apikey.aspx."
            ),
        }

    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(
            "https://www.omdbapi.com/",
            params={
                "t": title,
                "apikey": OMDB_API_KEY,
            },
        )

    response.raise_for_status()
    data = response.json()

    if data.get("Response") == "False":
        return {"error": data.get("Error", f"No results for '{title}'.")}

    return {
        "title": data.get("Title"),
        "year": data.get("Year"),
        "rated": data.get("Rated"),
        "genre": data.get("Genre"),
        "director": data.get("Director"),
        "actors": data.get("Actors"),
        "plot": data.get("Plot"),
        "imdb_rating": data.get("imdbRating"),
    }
