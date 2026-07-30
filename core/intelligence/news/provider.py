# Standard library imports
import os
from datetime import datetime, timedelta, timezone
from typing import Any


# HTTP client
import httpx


# Intelligence schemas
from .schemas import IntelligenceReport


# GNews search endpoint
GNEWS_API_URL = "https://gnews.io/api/v4/search"


# Maximum time allowed for the external provider
GNEWS_TIMEOUT_SECONDS = 12.0


# GNews free plans currently return up to 10 articles
GNEWS_MAX_RESULTS = 10


# Number of recent days included in the city search
GNEWS_LOOKBACK_DAYS = 14


# Convert an optional GNews date into a datetime
def parse_published_at(
    value: object,
) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None

    try:
        return datetime.fromisoformat(
            value.replace(
                "Z",
                "+00:00",
            ),
        )

    except ValueError:
        return None


# Return a cleaned optional string
def clean_optional_text(
    value: object,
) -> str | None:
    if not isinstance(value, str):
        return None

    cleaned = value.strip()

    if not cleaned:
        return None

    return cleaned


# Create a safe GNews query for a selected location
def build_location_query(
    location: str,
) -> str:
    cleaned_location = " ".join(
        location.split(),
    )

    escaped_location = cleaned_location.replace(
        '"',
        "",
    )

    return f'"{escaped_location}"'


# GNews provider
class GNewsProvider:
    # Collect recent news reports for a selected location
    async def search_location(
        self,
        location: str,
        limit: int,
    ) -> list[IntelligenceReport]:
        api_key = os.getenv(
            "GNEWS_API_KEY",
            "",
        ).strip()

        if not api_key:
            raise RuntimeError(
                "GNEWS_API_KEY is not configured.",
            )

        cleaned_location = " ".join(
            location.split(),
        )

        if not cleaned_location:
            return []

        earliest_datetime = (
            datetime.now(timezone.utc) -
            timedelta(days=GNEWS_LOOKBACK_DAYS)
        )

        requested_results = min(
            max(limit, 1),
            GNEWS_MAX_RESULTS,
        )

        parameters = {
            "q": build_location_query(
                cleaned_location,
            ),
            "lang": "en",
            "max": requested_results,
            "from": earliest_datetime.isoformat(
                timespec="seconds",
            ).replace(
                "+00:00",
                "Z",
            ),
            "sortby": "publishedAt",
            "nullable": "description,image",
        }

        headers = {
            "X-Api-Key": api_key,
            "User-Agent": "JARVIS-Core/0.3.0",
        }

        timeout = httpx.Timeout(
            GNEWS_TIMEOUT_SECONDS,
        )

        try:
            async with httpx.AsyncClient(
                timeout=timeout,
                follow_redirects=True,
            ) as client:
                response = await client.get(
                    GNEWS_API_URL,
                    params=parameters,
                    headers=headers,
                )

                response.raise_for_status()

        except httpx.TimeoutException as error:
            raise RuntimeError(
                "GNews timed out while retrieving location intelligence.",
            ) from error

        except httpx.HTTPStatusError as error:
            provider_message = None

            try:
                error_payload = error.response.json()

                if isinstance(error_payload, dict):
                    provider_message = clean_optional_text(
                        error_payload.get("errors"),
                    )

                    if not provider_message:
                        provider_message = clean_optional_text(
                            error_payload.get("message"),
                        )

            except ValueError:
                provider_message = None

            if not provider_message:
                provider_message = (
                    f"GNews returned HTTP "
                    f"{error.response.status_code}."
                )

            raise RuntimeError(
                provider_message,
            ) from error

        except httpx.RequestError as error:
            raise RuntimeError(
                "JARVIS Core could not connect to GNews.",
            ) from error

        try:
            payload: dict[str, Any] = response.json()

        except ValueError as error:
            raise RuntimeError(
                "GNews returned an invalid JSON response.",
            ) from error

        raw_articles = payload.get(
            "articles",
            [],
        )

        if not isinstance(raw_articles, list):
            return []

        reports: list[IntelligenceReport] = []

        for article in raw_articles:
            if not isinstance(article, dict):
                continue

            title = clean_optional_text(
                article.get("title"),
            )

            url = clean_optional_text(
                article.get("url"),
            )

            source_data = article.get(
                "source",
                {},
            )

            source = None

            if isinstance(source_data, dict):
                source = clean_optional_text(
                    source_data.get("name"),
                )

            # Reports require a title, source and destination URL
            if not title or not url or not source:
                continue

            reports.append(
                IntelligenceReport(
                    title=title,
                    source=source,
                    url=url,
                    publishedAt=parse_published_at(
                        article.get("publishedAt"),
                    ),
                    summary=clean_optional_text(
                        article.get("description"),
                    ),
                    author=None,
                    imageUrl=clean_optional_text(
                        article.get("image"),
                    ),
                ),
            )

        return reports


# Shared provider instance
gnews_provider = GNewsProvider()