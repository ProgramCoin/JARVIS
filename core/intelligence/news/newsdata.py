# Standard library imports
import os
from datetime import datetime, timezone
from typing import Any


# HTTP client
import httpx


# Intelligence schemas
from .schemas import IntelligenceReport


# NewsData.io latest-news endpoint
NEWSDATA_API_URL = "https://newsdata.io/api/1/latest"


# Maximum time allowed for the external provider
NEWSDATA_TIMEOUT_SECONDS = 12.0


# NewsData.io free plans return up to 10 articles per request
NEWSDATA_MAX_RESULTS = 10


# Convert an optional NewsData.io date into a datetime
def parse_published_at(
    value: object,
) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None

    # ISO 8601, in case it is ever returned this way
    try:
        return datetime.fromisoformat(
            value.replace(
                "Z",
                "+00:00",
            ),
        )

    except ValueError:
        pass

    # NewsData.io's usual "YYYY-MM-DD HH:MM:SS", always UTC
    try:
        return datetime.strptime(
            value,
            "%Y-%m-%d %H:%M:%S",
        ).replace(
            tzinfo=timezone.utc,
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


# Return the first usable name from a creator list or string
def clean_creator(
    value: object,
) -> str | None:
    if isinstance(value, list):
        for entry in value:
            cleaned = clean_optional_text(
                entry,
            )

            if cleaned:
                return cleaned

        return None

    return clean_optional_text(
        value,
    )


# Extract a human-readable error message from a decoded JSON payload
def extract_error_message(
    payload: object,
) -> str | None:
    if not isinstance(payload, dict):
        return None

    results = payload.get("results")

    if isinstance(results, dict):
        message = clean_optional_text(
            results.get("message"),
        )

        if message:
            return message

    return clean_optional_text(
        payload.get("message"),
    )


# Create a safe NewsData.io query for a selected location
def build_location_query(
    location: str,
    region: str | None = None,
) -> str:
    cleaned_location = " ".join(
        location.split(),
    )

    escaped_location = cleaned_location.replace(
        '"',
        "",
    )

    quoted_location = f'"{escaped_location}"'

    if not region:
        return quoted_location

    cleaned_region = " ".join(
        region.split(),
    ).replace(
        '"',
        "",
    )

    if not cleaned_region:
        return quoted_location

    # AND the region in as a separate term rather than folding it into
    # one exact phrase — requiring literal adjacency silently starves
    # the feed, while AND still disambiguates same-named places (e.g.
    # Katy, Texas vs. Katy Perry) without requiring exact adjacency.
    return f"{quoted_location} AND {cleaned_region}"


# NewsData.io provider
class NewsDataProvider:
    # Collect recent news reports for a selected location
    async def search_location(
        self,
        location: str,
        limit: int,
        region: str | None = None,
    ) -> list[IntelligenceReport]:
        api_key = os.getenv(
            "NEWSDATA_API_KEY",
            "",
        ).strip()

        if not api_key:
            raise RuntimeError(
                "NEWSDATA_API_KEY is not configured.",
            )

        cleaned_location = " ".join(
            location.split(),
        )

        if not cleaned_location:
            return []

        requested_results = min(
            max(limit, 1),
            NEWSDATA_MAX_RESULTS,
        )

        parameters = {
            "apikey": api_key,
            "q": build_location_query(
                cleaned_location,
                region,
            ),
            "language": "en",
            "size": requested_results,
            "removeduplicate": 1,
        }

        timeout = httpx.Timeout(
            NEWSDATA_TIMEOUT_SECONDS,
        )

        try:
            async with httpx.AsyncClient(
                timeout=timeout,
                follow_redirects=True,
            ) as client:
                response = await client.get(
                    NEWSDATA_API_URL,
                    params=parameters,
                )

                response.raise_for_status()

        except httpx.TimeoutException as error:
            raise RuntimeError(
                "NewsData.io timed out while retrieving location intelligence.",
            ) from error

        except httpx.HTTPStatusError as error:
            provider_message = None

            try:
                provider_message = extract_error_message(
                    error.response.json(),
                )

            except ValueError:
                provider_message = None

            if not provider_message:
                provider_message = (
                    f"NewsData.io returned HTTP "
                    f"{error.response.status_code}."
                )

            raise RuntimeError(
                provider_message,
            ) from error

        except httpx.RequestError as error:
            raise RuntimeError(
                "JARVIS Core could not connect to NewsData.io.",
            ) from error

        try:
            payload: dict[str, Any] = response.json()

        except ValueError as error:
            raise RuntimeError(
                "NewsData.io returned an invalid JSON response.",
            ) from error

        if payload.get("status") != "success":
            raise RuntimeError(
                extract_error_message(payload) or
                "NewsData.io returned an error response.",
            )

        raw_articles = payload.get(
            "results",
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
                article.get("link"),
            )

            source = (
                clean_optional_text(
                    article.get("source_name"),
                ) or
                clean_optional_text(
                    article.get("source_id"),
                )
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
                        article.get("pubDate"),
                    ),
                    summary=clean_optional_text(
                        article.get("description"),
                    ),
                    author=clean_creator(
                        article.get("creator"),
                    ),
                    imageUrl=clean_optional_text(
                        article.get("image_url"),
                    ),
                ),
            )

        return reports


# Shared provider instance
news_provider = NewsDataProvider()
