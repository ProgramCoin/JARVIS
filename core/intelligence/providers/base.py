from abc import ABC, abstractmethod

from ..schemas import LocationResult


class MapsProvider(ABC):
    @abstractmethod
    async def geocode(self, query: str) -> list[LocationResult]:
        """Convert a place name or address into coordinates."""
        raise NotImplementedError

    @abstractmethod
    async def reverse_geocode(
        self,
        latitude: float,
        longitude: float,
    ) -> LocationResult | None:
        """Convert coordinates into the place found at that point, or
        None if the provider has no known place there."""
        raise NotImplementedError

    @abstractmethod
    async def reverse_geocode_region(
        self,
        latitude: float,
        longitude: float,
    ) -> LocationResult | None:
        """Convert coordinates into the country containing that point,
        or the state/province instead when the country is the United
        States. Used for a fully zoomed-out map, where a city-level
        target would be meaningless."""
        raise NotImplementedError