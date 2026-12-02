# Standard library imports
import time
from datetime import datetime, timezone
from urllib.parse import urlsplit, urlunsplit


# Intelligence analysis
from .analyzer import (
    build_intelligence_summary,
    enrich_reports,
    source_priority,
)


# Intelligence provider
from .newsdata import news_provider


# Intelligence schemas
from .schemas import (
    IntelligenceReport,
    IntelligenceSeverity,
    LocationIntelligenceResponse,
)


# Remove URL fragments and common tracking parameters
def normalize_url(
    url: str,
) -> str:
    parts = urlsplit(
        url,
    )

    clean_query_parts: list[str] = []

    for query_part in parts.query.split("&"):
        lowered = query_part.lower()

        if not query_part:
            continue

        if lowered.startswith(
            (
                "utm_",
                "fbclid=",
                "gclid=",
            ),
        ):
            continue

        clean_query_parts.append(
            query_part,
        )

    return urlunsplit(
        (
            parts.scheme,
            parts.netloc.lower(),
            parts.path.rstrip("/"),
            "&".join(clean_query_parts),
            "",
        ),
    )


# Normalize text for duplicate comparison
def normalize_title(
    title: str,
) -> str:
    return " ".join(
        title.lower().split(),
    )


# How long a location's intelligence response stays cached before a
# fresh provider lookup is made again. Repeated or auto-refreshed lookups
# for the same target within this window are served from memory instead
# of spending the provider's (often tightly limited) daily request quota.
CACHE_TTL_SECONDS = 15 * 60


# Build the cache key for one location/region/limit combination
def build_cache_key(
    location: str,
    region: str | None,
    limit: int,
) -> tuple[str, str | None, int]:
    normalized_region = (
        region.strip().casefold()
        if region
        else None
    )

    return (
        location.strip().casefold(),
        normalized_region,
        limit,
    )


# Rank used to order reports from most to least severe
SEVERITY_RANK: dict[IntelligenceSeverity, int] = {
    "critical": 0,
    "important": 1,
    "advisory": 2,
    "informational": 3,
}


# Sort enriched reports by severity first (most severe on top), then
# slightly prioritize major sources and more recent reports as tiebreakers
# within the same severity level
def report_sort_key(
    report: IntelligenceReport,
) -> tuple[int, int, float]:
    published_timestamp = (
        report.publishedAt.timestamp()
        if report.publishedAt
        else 0.0
    )

    return (
        SEVERITY_RANK[report.severity],
        source_priority(
            report.source,
        ),
        -published_timestamp,
    )


# Location intelligence service
class NewsIntelligenceService:
    def __init__(self) -> None:
        self._cache: dict[
            tuple[str, str | None, int],
            tuple[float, LocationIntelligenceResponse],
        ] = {}

    # Gather, normalize, prioritize and analyze reports
    async def get_location_intelligence(
        self,
        location: str,
        region: str | None = None,
        limit: int = 8,
    ) -> LocationIntelligenceResponse:
        cleaned_location = " ".join(
            location.split(),
        )

        cache_key = build_cache_key(
            cleaned_location,
            region,
            limit,
        )

        cached_entry = self._cache.get(
            cache_key,
        )

        if cached_entry is not None:
            cached_at, cached_response = cached_entry

            if (
                time.monotonic() - cached_at
                < CACHE_TTL_SECONDS
            ):
                return cached_response

        raw_reports = await news_provider.search_location(
            location=cleaned_location,
            region=region,
            limit=limit,
        )

        unique_reports: list[IntelligenceReport] = []

        seen_urls: set[str] = set()
        seen_titles: set[str] = set()

        for report in raw_reports:
            normalized_url = normalize_url(
                report.url,
            )

            normalized_title = normalize_title(
                report.title,
            )

            if (
                normalized_url in seen_urls or
                normalized_title in seen_titles
            ):
                continue

            seen_urls.add(
                normalized_url,
            )

            seen_titles.add(
                normalized_title,
            )

            unique_reports.append(
                report.model_copy(
                    update={
                        "url": normalized_url,
                    },
                ),
            )

        # Severity is only known once a report has been enriched, so
        # scoring runs before the severity-based sort/truncation below
        # rather than after it
        enriched_reports = enrich_reports(
            unique_reports,
        )

        enriched_reports.sort(
            key=report_sort_key,
        )

        enriched_reports = enriched_reports[
            :limit
        ]

        updated_at = datetime.now(
            timezone.utc,
        )

        summary = build_intelligence_summary(
            location=cleaned_location,
            reports=enriched_reports,
            updated_at=updated_at,
        )

        response = LocationIntelligenceResponse(
            location=cleaned_location,
            status=(
                "ready"
                if enriched_reports
                else "empty"
            ),
            reportCount=len(
                enriched_reports,
            ),
            updatedAt=updated_at,
            summary=summary,
            reports=enriched_reports,
        )

        # Only successful responses are cached — a failed lookup (e.g. a
        # transient provider error) is never remembered, so the next
        # request always retries against the live provider.
        self._cache[cache_key] = (
            time.monotonic(),
            response,
        )

        return response


# Shared service instance
news_intelligence_service = (
    NewsIntelligenceService()
)