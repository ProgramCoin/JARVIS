# Standard library utilities
import asyncio
from typing import Any


# HTTP client
import httpx


# Map schemas and provider interface
from ..schemas import Coordinates, LocationResult
from .base import MapsProvider


class NominatimProvider(MapsProvider):
    BASE_URL = "https://nominatim.openstreetmap.org/search"
    REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"

    # Search for a location in English and its original language
    async def geocode(
        self,
        query: str,
    ) -> list[LocationResult]:
        cleaned_query = query.strip()

        if not cleaned_query:
            return []

        headers = {
            "User-Agent": (
                "JARVIS/0.1 "
                "local-development"
            ),
        }

        base_params = {
            "q": cleaned_query,
            "format": "jsonv2",
            "limit": 5,
            "addressdetails": 1,
            "namedetails": 1,
        }

        english_params = {
            **base_params,
            "accept-language": "en",
        }

        local_params = {
            **base_params,
        }

        timeout = httpx.Timeout(
            10.0,
            connect=5.0,
        )

        async with httpx.AsyncClient(
            timeout=timeout,
        ) as client:
            english_response, local_response = (
                await asyncio.gather(
                    client.get(
                        self.BASE_URL,
                        params=english_params,
                        headers=headers,
                    ),
                    client.get(
                        self.BASE_URL,
                        params=local_params,
                        headers=headers,
                    ),
                )
            )

        english_response.raise_for_status()
        local_response.raise_for_status()

        english_items: list[dict[str, Any]] = (
            english_response.json()
        )

        local_items: list[dict[str, Any]] = (
            local_response.json()
        )

        local_results_by_id = {
            self._location_key(item): item
            for item in local_items
        }

        results: list[LocationResult] = []

        for english_item in english_items:
            location_key = self._location_key(
                english_item,
            )

            local_item = local_results_by_id.get(
                location_key,
            )

            english_name = self._get_name(
                english_item,
            )

            english_display_name = (
                english_item.get("display_name")
                or english_name
            )

            region = self._get_region(
                english_item,
            )

            local_name: str | None = None
            local_display_name: str | None = None

            if local_item is not None:
                local_name = self._get_name(
                    local_item,
                )

                local_display_name = (
                    local_item.get("display_name")
                    or local_name
                )

            if self._same_text(
                english_name,
                local_name,
            ):
                local_name = None

            if self._same_text(
                english_display_name,
                local_display_name,
            ):
                local_display_name = None

            results.append(
                LocationResult(
                    name=english_name,
                    displayName=english_display_name,
                    localName=local_name,
                    localDisplayName=local_display_name,
                    region=region,
                    coordinates=Coordinates(
                        latitude=float(
                            english_item["lat"],
                        ),
                        longitude=float(
                            english_item["lon"],
                        ),
                    ),
                )
            )

        return results

    # Identify the place at a specific point, in English and its
    # original language. City-level detail (zoom=10) rather than the
    # exact building/POI at this point — a click needs to resolve to a
    # place with real news coverage (e.g. "Austin"), not the specific
    # business or address that happens to sit there (e.g. "Charles
    # Schwab"), since the intelligence feed searches news by this name.
    async def reverse_geocode(
        self,
        latitude: float,
        longitude: float,
    ) -> LocationResult | None:
        result, _ = await self._reverse_lookup(
            latitude,
            longitude,
            zoom=10,
        )

        return result

    # Resolve the country a point sits in, dropping to the state/
    # province instead when that country is the United States — e.g.
    # "Texas" rather than just "United States" — so a fully zoomed-out
    # map still surfaces meaningfully-scoped news instead of one feed
    # for the entire country. region is set to the country name for the
    # same reason city-level lookups set it to a state: so news search
    # can distinguish same-named places (e.g. "Georgia" the US state
    # vs. "Georgia" the country).
    async def reverse_geocode_region(
        self,
        latitude: float,
        longitude: float,
    ) -> LocationResult | None:
        country_result, country_item = await self._reverse_lookup(
            latitude,
            longitude,
            zoom=3,
        )

        country_code = (
            country_item.get("address") or {}
        ).get("country_code")

        if country_code != "us":
            return country_result

        state_result, _ = await self._reverse_lookup(
            latitude,
            longitude,
            zoom=5,
        )

        return LocationResult(
            name=state_result.name,
            displayName=state_result.displayName,
            localName=state_result.localName,
            localDisplayName=state_result.localDisplayName,
            region=country_result.name,
            coordinates=state_result.coordinates,
        )

    # Shared implementation behind reverse_geocode and
    # reverse_geocode_region. zoom follows Nominatim's own convention
    # (roughly 3 = country, 5 = state, 8 = county, 10 = city, 14 =
    # street, 18 = building). Returns both the built LocationResult and
    # the raw English Nominatim response — reverse_geocode_region needs
    # address.country_code from the raw response, which LocationResult
    # doesn't carry.
    async def _reverse_lookup(
        self,
        latitude: float,
        longitude: float,
        zoom: int,
    ) -> tuple[LocationResult, dict[str, Any]]:
        headers = {
            "User-Agent": (
                "JARVIS/0.1 "
                "local-development"
            ),
        }

        base_params = {
            "lat": latitude,
            "lon": longitude,
            "format": "jsonv2",
            "addressdetails": 1,
            "namedetails": 1,
            "zoom": zoom,
        }

        english_params = {
            **base_params,
            "accept-language": "en",
        }

        local_params = {
            **base_params,
        }

        timeout = httpx.Timeout(
            10.0,
            connect=5.0,
        )

        async with httpx.AsyncClient(
            timeout=timeout,
        ) as client:
            english_response, local_response = (
                await asyncio.gather(
                    client.get(
                        self.REVERSE_URL,
                        params=english_params,
                        headers=headers,
                    ),
                    client.get(
                        self.REVERSE_URL,
                        params=local_params,
                        headers=headers,
                    ),
                )
            )

        english_response.raise_for_status()
        local_response.raise_for_status()

        english_item: dict[str, Any] = (
            english_response.json()
        )

        local_item: dict[str, Any] = (
            local_response.json()
        )

        # Nominatim reports an unreachable point (e.g. open ocean, or
        # remote wilderness with no addressable place) with a 200
        # response containing an "error" key rather than a 404. Fall
        # back to a coordinate-labeled result instead of None so a
        # click there still acquires a target and opens Target
        # Intelligence (with an empty feed), rather than doing nothing.
        if (
            "error" in english_item
            or "lat" not in english_item
        ):
            return (
                self._coordinate_result(
                    latitude,
                    longitude,
                ),
                english_item,
            )

        english_name = self._get_name(
            english_item,
        )

        english_display_name = (
            english_item.get("display_name")
            or english_name
        )

        region = self._get_region(
            english_item,
        )

        local_name: str | None = None
        local_display_name: str | None = None

        if (
            "error" not in local_item
            and "lat" in local_item
        ):
            local_name = self._get_name(
                local_item,
            )

            local_display_name = (
                local_item.get("display_name")
                or local_name
            )

        if self._same_text(
            english_name,
            local_name,
        ):
            local_name = None

        if self._same_text(
            english_display_name,
            local_display_name,
        ):
            local_display_name = None

        result = LocationResult(
            name=english_name,
            displayName=english_display_name,
            localName=local_name,
            localDisplayName=local_display_name,
            region=region,
            coordinates=Coordinates(
                latitude=float(
                    english_item["lat"],
                ),
                longitude=float(
                    english_item["lon"],
                ),
            ),
        )

        return result, english_item

    # Label a point with no addressable place by its coordinates
    @staticmethod
    def _coordinate_result(
        latitude: float,
        longitude: float,
    ) -> LocationResult:
        lat_hemisphere = "N" if latitude >= 0 else "S"
        lon_hemisphere = "E" if longitude >= 0 else "W"

        name = (
            f"{abs(latitude):.4f}°{lat_hemisphere}, "
            f"{abs(longitude):.4f}°{lon_hemisphere}"
        )

        return LocationResult(
            name=name,
            displayName=name,
            coordinates=Coordinates(
                latitude=latitude,
                longitude=longitude,
            ),
        )

    # Build an identifier shared by localized responses
    @staticmethod
    def _location_key(
        item: dict[str, Any],
    ) -> str:
        osm_type = item.get("osm_type")
        osm_id = item.get("osm_id")

        if osm_type is not None and osm_id is not None:
            return f"{osm_type}:{osm_id}"

        place_id = item.get("place_id")

        if place_id is not None:
            return f"place:{place_id}"

        return (
            f"coordinates:"
            f"{item.get('lat')}:"
            f"{item.get('lon')}"
        )

    # Extract the best short location name
    @staticmethod
    def _get_name(
        item: dict[str, Any],
    ) -> str:
        name = item.get("name")

        if isinstance(name, str) and name.strip():
            return name.strip()

        display_name = item.get("display_name")

        if (
            isinstance(display_name, str)
            and display_name.strip()
        ):
            return display_name.split(",")[0].strip()

        return "Unknown location"

    # Extract the state/province used to disambiguate a place name
    @staticmethod
    def _get_region(
        item: dict[str, Any],
    ) -> str | None:
        address = item.get("address")

        if not isinstance(address, dict):
            return None

        for key in (
            "state",
            "region",
            "province",
            "state_district",
        ):
            value = address.get(key)

            if isinstance(value, str) and value.strip():
                return value.strip()

        return None

    # Compare localized values without case or spacing differences
    @staticmethod
    def _same_text(
        first: str | None,
        second: str | None,
    ) -> bool:
        if not first or not second:
            return False

        normalized_first = " ".join(
            first.casefold().split()
        )

        normalized_second = " ".join(
            second.casefold().split()
        )

        return normalized_first == normalized_second