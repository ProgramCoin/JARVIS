# Pydantic imports
from pydantic import BaseModel


class SpotifyStatus(BaseModel):
    connected: bool

    # False when this deployment has no SPOTIFY_CLIENT_ID/SECRET/
    # REDIRECT_URI of its own — lets the frontend send a fresh
    # (e.g. cloned-from-GitHub) install to Spotify's developer
    # dashboard to set up their own app, instead of attempting (and
    # failing) an OAuth flow with no credentials configured
    configured: bool


class SpotifyNowPlaying(BaseModel):
    isPlaying: bool
    trackName: str
    artists: list[str]
    albumArtUrl: str | None = None
    progressMs: int
    durationMs: int
    trackUrl: str | None = None
