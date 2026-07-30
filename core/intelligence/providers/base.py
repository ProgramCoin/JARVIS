from abc import ABC, abstractmethod

from ..schemas import LocationResult


class MapsProvider(ABC):
    @abstractmethod
    async def geocode(self, query: str) -> list[LocationResult]:
        """Convert a place name or address into coordinates."""
        raise NotImplementedError