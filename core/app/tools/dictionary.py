# Word definitions via the Free Dictionary API (free, no API key).

from urllib.parse import quote

import httpx


async def define_word(word: str) -> dict:
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(
            f"https://api.dictionaryapi.dev/api/v2/entries/en/{quote(word)}",
        )

    if response.status_code == 404:
        return {"error": f"No definition found for '{word}'."}

    response.raise_for_status()
    entries = response.json()

    if not entries:
        return {"error": f"No definition found for '{word}'."}

    entry = entries[0]

    meanings = []

    for meaning in entry.get("meanings", []):
        definitions = meaning.get("definitions", [])

        if not definitions:
            continue

        meanings.append(
            {
                "part_of_speech": meaning.get("partOfSpeech"),
                "definition": definitions[0].get("definition"),
                "example": definitions[0].get("example"),
            },
        )

    return {
        "word": entry.get("word", word),
        # Cap it — a voice reply doesn't need every sense of a word
        "meanings": meanings[:3],
    }
