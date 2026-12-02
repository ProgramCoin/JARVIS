from .providers.base import MapsProvider
from .providers.nominatim import NominatimProvider
from .schemas import LocationResult


class MapsService:
    def __init__(self, provider: MapsProvider | None = None) -> None:
        self.provider = provider or NominatimProvider()

    async def search(self, query: str) -> list[LocationResult]:
        cleaned_query = query.strip()

        if len(cleaned_query) < 2:
            return []

        return await self.provider.geocode(cleaned_query)

    async def reverse(
        self, latitude: float, longitude: float
    ) -> LocationResult | None:
        return await self.provider.reverse_geocode(latitude, longitude)

    async def reverse_region(
        self, latitude: float, longitude: float
    ) -> LocationResult | None:
        return await self.provider.reverse_geocode_region(latitude, longitude)


maps_service = MapsService()