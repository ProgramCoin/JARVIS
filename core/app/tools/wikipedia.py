# Quick factual lookups via Wikipedia's REST summary endpoint (free, no
# API key). Complements Tavily web search: faster and more reliable for
# "who/what is X" questions that have an actual encyclopedia entry.

from urllib.parse import quote

import httpx


async def wikipedia_summary(topic: str) -> dict:
    async with httpx.AsyncClient(
        timeout=10.0,
        headers={"User-Agent": "JARVIS/1.0 (local personal assistant)"},
    ) as client:
        response = await client.get(
            f"https://en.wikipedia.org/api/rest_v1/page/summary/{quote(topic)}",
        )

    if response.status_code == 404:
        return {"error": f"No Wikipedia article found for '{topic}'."}

    response.raise_for_status()
    data = response.json()

    if data.get("type") == "disambiguation":
        return {
            "error": (
                f"'{topic}' is ambiguous on Wikipedia — ask about a more "
                "specific title."
            ),
        }

    return {
        "title": data.get("title"),
        "summary": data.get("extract"),
        "url": data.get("content_urls", {}).get("desktop", {}).get("page"),
    }
