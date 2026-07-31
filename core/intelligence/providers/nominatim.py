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