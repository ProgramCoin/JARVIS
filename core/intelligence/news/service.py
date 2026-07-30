# Standard library imports
from datetime import datetime, timezone
from urllib.parse import urlsplit, urlunsplit


# Intelligence analysis
from .analyzer import (
    build_intelligence_summary,
    source_priority,
)


# Intelligence provider
from .provider import gnews_provider


# Intelligence schemas
from .schemas import (
    IntelligenceReport,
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


# Sort recent reports while slightly prioritizing major sources
def report_sort_key(
    report: IntelligenceReport,
) -> tuple[int, float]:
    published_timestamp = (
        report.publishedAt.timestamp()
        if report.publishedAt
        else 0.0
    )

    return (
        source_priority(
            report.source,
        ),
        -published_timestamp,
    )


# Location intelligence service
class NewsIntelligenceService:
    # Gather, normalize, prioritize and analyze reports
    async def get_location_intelligence(
        self,
        location: str,
        limit: int = 8,
    ) -> LocationIntelligenceResponse:
        cleaned_location = " ".join(
            location.split(),
        )

        raw_reports = await gnews_provider.search_location(
            location=cleaned_location,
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

        unique_reports.sort(
            key=report_sort_key,
        )

        selected_reports = unique_reports[
            :limit
        ]

        updated_at = datetime.now(
            timezone.utc,
        )

        summary = build_intelligence_summary(
            location=cleaned_location,
            reports=selected_reports,
            updated_at=updated_at,
        )

        return LocationIntelligenceResponse(
            location=cleaned_location,
            status=(
                "ready"
                if selected_reports
                else "empty"
            ),
            reportCount=len(
                selected_reports,
            ),
            updatedAt=updated_at,
            summary=summary,
            reports=selected_reports,
        )


# Shared service instance
news_intelligence_service = (
    NewsIntelligenceService()
)