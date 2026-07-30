# Pydantic models
from pydantic import BaseModel, Field


# Geographic coordinates
class Coordinates(BaseModel):
    latitude: float = Field(
        ge=-90,
        le=90,
    )

    longitude: float = Field(
        ge=-180,
        le=180,
    )


# Location returned to the JARVIS frontend
class LocationResult(BaseModel):
    # Preferred English values
    name: str
    displayName: str

    # Original or local-language values
    localName: str  | None = None
    localDisplayName: str  | None = None

    # Geographic position
    coordinates: Coordinates