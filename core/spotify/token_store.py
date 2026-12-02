# Persists the single user's Spotify OAuth tokens as a small JSON file
# on the same /data volume Ultron's database lives on. A single set of
# tokens for a single account doesn't warrant a SQL table.

# Standard library imports
import json
import os
from typing import TypedDict


TOKENS_PATH = os.getenv(
    "SPOTIFY_TOKENS_PATH",
    "/data/spotify_tokens.json",
)


class SpotifyTokens(TypedDict):
    access_token: str
    refresh_token: str
    expires_at: float


def load_tokens() -> SpotifyTokens | None:
    if not os.path.exists(TOKENS_PATH):
        return None

    with open(TOKENS_PATH, encoding="utf-8") as file:
        return json.load(file)


def save_tokens(tokens: SpotifyTokens) -> None:
    directory = os.path.dirname(TOKENS_PATH)

    if directory:
        os.makedirs(directory, exist_ok=True)

    with open(TOKENS_PATH, "w", encoding="utf-8") as file:
        json.dump(tokens, file)


def clear_tokens() -> None:
    if os.path.exists(TOKENS_PATH):
        os.remove(TOKENS_PATH)
