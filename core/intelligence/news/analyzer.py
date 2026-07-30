# Standard library imports
from collections import Counter
from datetime import datetime


# Intelligence schemas
from .schemas import (
    IntelligenceReport,
    IntelligenceSummary,
)


# Well-known sources receive a slight display priority
PRIORITY_SOURCES = (
    "Reuters",
    "Associated Press",
    "AP News",
    "BBC",
    "BBC News",
    "CNN",
    "NPR",
    "The Guardian",
    "The New York Times",
    "The Washington Post",
    "Bloomberg",
    "Financial Times",
    "Al Jazeera English",
)


# Keywords used to classify intelligence reports
CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "Technology": (
        "artificial intelligence",
        " ai ",
        "software",
        "technology",
        " tech ",
        "cybersecurity",
        "cyberattack",
        "computer",
        "semiconductor",
        "microchip",
        "chipmaker",
        "robotics",
        "data center",
        "startup",
    ),
    "Business": (
        "business",
        "company",
        "market",
        "economy",
        "economic",
        "investment",
        "revenue",
        "earnings",
        "industry",
        "jobs",
        "employment",
        "bank",
        "merger",
    ),
    "Government": (
        "government",
        "governor",
        "mayor",
        "city council",
        "legislation",
        "lawmakers",
        "senate",
        "congress",
        "policy",
        "election",
        "state officials",
        "ministry",
    ),
    "Public Safety": (
        "police",
        "fire department",
        "emergency",
        "crime",
        "shooting",
        "arrest",
        "accident",
        "warning",
        "evacuation",
        "investigation",
        "explosion",
        "casualties",
    ),
    "Transportation": (
        "traffic",
        "transportation",
        "airport",
        "flight",
        "rail",
        "train",
        "road",
        "highway",
        "transit",
        "vehicle",
        "construction",
        "bridge",
    ),
    "Weather": (
        "weather",
        "storm",
        "rain",
        "flood",
        "snow",
        "heat wave",
        "temperature",
        "hurricane",
        "tornado",
        "forecast",
        "cyclone",
    ),
    "Health": (
        "health",
        "hospital",
        "medical",
        "disease",
        "virus",
        "patient",
        "public health",
        "clinic",
        "outbreak",
    ),
    "Education": (
        "school",
        "university",
        "college",
        "student",
        "education",
        "campus",
        "teacher",
    ),
    "Energy": (
        "energy",
        "electric",
        "power grid",
        "oil",
        "natural gas",
        "solar",
        "wind power",
        "utility",
        "electricity",
    ),
    "Sports": (
        "sports",
        "football",
        "basketball",
        "baseball",
        "soccer",
        "team",
        "game",
        "tournament",
        "championship",
    ),
}


# Keywords that indicate potentially serious intelligence
HIGH_SEVERITY_KEYWORDS = (
    "active shooter",
    "airstrike",
    "assassination",
    "bombing",
    "catastrophic",
    "chemical leak",
    "critical emergency",
    "deadly attack",
    "earthquake",
    "evacuation order",
    "explosion",
    "fatal shooting",
    "hostage",
    "hurricane warning",
    "major cyberattack",
    "mass casualty",
    "missile",
    "state of emergency",
    "terrorist attack",
    "tornado warning",
    "tsunami warning",
)


# Keywords that indicate elevated concern
MEDIUM_SEVERITY_KEYWORDS = (
    "accident",
    "advisory",
    "arrest",
    "cyberattack",
    "disruption",
    "emergency",
    "flood",
    "investigation",
    "outage",
    "protest",
    "road closure",
    "severe weather",
    "storm",
    "strike",
    "traffic delay",
    "warning",
)


# Convert report fields into searchable text
def report_search_text(
    report: IntelligenceReport,
) -> str:
    return f" {report.title} {report.summary or ''} ".casefold()


# Calculate source priority
def source_priority(
    source: str,
) -> int:
    lowered_source = source.casefold()

    for index, preferred_source in enumerate(
        PRIORITY_SOURCES,
    ):
        if preferred_source.casefold() in lowered_source:
            return index

    return len(
        PRIORITY_SOURCES,
    )


# Determine the categories represented in a report
def classify_report(
    report: IntelligenceReport,
) -> list[str]:
    searchable_text = report_search_text(
        report,
    )

    matched_categories: list[str] = []

    for category, keywords in CATEGORY_KEYWORDS.items():
        if any(
            keyword.casefold() in searchable_text
            for keyword in keywords
        ):
            matched_categories.append(
                category,
            )

    if not matched_categories:
        matched_categories.append(
            "General",
        )

    return matched_categories


# Determine the severity of an individual report
def calculate_report_severity(
    report: IntelligenceReport,
) -> str:
    searchable_text = report_search_text(
        report,
    )

    if any(
        keyword.casefold() in searchable_text
        for keyword in HIGH_SEVERITY_KEYWORDS
    ):
        return "critical"

    if any(
        keyword.casefold() in searchable_text
        for keyword in MEDIUM_SEVERITY_KEYWORDS
    ):
        return "important"

    if source_priority(report.source) < len(
        PRIORITY_SOURCES,
    ):
        return "advisory"

    return "informational"


# Add categories and severity to one report
def enrich_report(
    report: IntelligenceReport,
) -> IntelligenceReport:
    return report.model_copy(
        update={
            "categories": classify_report(
                report,
            ),
            "severity": calculate_report_severity(
                report,
            ),
        },
    )


# Add categories and severity to all reports
def enrich_reports(
    reports: list[IntelligenceReport],
) -> list[IntelligenceReport]:
    return [
        enrich_report(
            report,
        )
        for report in reports
    ]


# Determine the overall reporting activity level
def calculate_activity_level(
    reports: list[IntelligenceReport],
) -> str:
    report_count = len(
        reports,
    )

    severity_scores = {
        "informational": 1,
        "advisory": 2,
        "important": 3,
        "critical": 5,
    }

    total_activity_score = sum(
        severity_scores.get(
            report.severity,
            1,
        )
        for report in reports
    )

    if (
        report_count >= 7 or
        total_activity_score >= 18
    ):
        return "high"

    if (
        report_count >= 3 or
        total_activity_score >= 7
    ):
        return "moderate"

    return "low"


# Calculate confidence from volume, diversity and source quality
def calculate_confidence(
    reports: list[IntelligenceReport],
) -> int:
    if not reports:
        return 0

    unique_sources = {
        report.source.casefold()
        for report in reports
    }

    priority_sources = {
        report.source.casefold()
        for report in reports
        if source_priority(report.source) <
        len(PRIORITY_SOURCES)
    }

    report_score = min(
        len(reports) * 6,
        42,
    )

    diversity_score = min(
        len(unique_sources) * 6,
        30,
    )

    quality_score = min(
        len(priority_sources) * 6,
        18,
    )

    return min(
        96,
        20 +
        report_score +
        diversity_score +
        quality_score,
    )


# Return the most frequently represented sources
def calculate_top_sources(
    reports: list[IntelligenceReport],
    limit: int = 3,
) -> list[str]:
    source_counts = Counter(
        report.source
        for report in reports
    )

    return [
        source
        for source, _ in source_counts.most_common(
            limit,
        )
    ]


# Return the most frequently represented categories
def calculate_categories(
    reports: list[IntelligenceReport],
    limit: int = 4,
) -> list[str]:
    category_counts: Counter[str] = Counter()

    for report in reports:
        category_counts.update(
            report.categories or [
                "General",
            ],
        )

    return [
        category
        for category, _ in category_counts.most_common(
            limit,
        )
    ]


# Count each report severity
def calculate_severity_counts(
    reports: list[IntelligenceReport],
) -> Counter[str]:
    return Counter(
        report.severity
        for report in reports
    )


# Build the initial rule-based intelligence briefing
def build_brief(
    location: str,
    reports: list[IntelligenceReport],
    categories: list[str],
    activity_level: str,
) -> str:
    if not reports:
        return (
            f"No current intelligence reports were found for "
            f"{location}. Monitoring remains active."
        )

    severity_counts = calculate_severity_counts(
        reports,
    )

    category_text = ""

    if len(categories) == 1:
        category_text = categories[0]

    elif len(categories) == 2:
        category_text = (
            f"{categories[0]} and {categories[1]}"
        )

    elif categories:
        category_text = (
            ", ".join(categories[:-1]) +
            f", and {categories[-1]}"
        )

    activity_description = {
        "low": "limited",
        "moderate": "moderate",
        "high": "elevated",
    }.get(
        activity_level,
        "moderate",
    )

    risk_statement = (
        "No critical developments were detected in the current feed."
    )

    if severity_counts["critical"] > 0:
        critical_count = severity_counts[
            "critical"
        ]

        risk_statement = (
            f"{critical_count} potentially critical development"
            f"{'s were' if critical_count != 1 else ' was'} "
            f"detected and may require immediate review."
        )

    elif severity_counts["important"] > 0:
        important_count = severity_counts[
            "important"
        ]

        risk_statement = (
            f"{important_count} important development"
            f"{'s were' if important_count != 1 else ' was'} "
            f"identified for further assessment."
        )

    if category_text:
        return (
            f"{location} is showing {activity_description} reporting "
            f"activity. Current intelligence is primarily focused on "
            f"{category_text}. {risk_statement}"
        )

    return (
        f"{location} is showing {activity_description} reporting "
        f"activity across {len(reports)} current reports. "
        f"{risk_statement}"
    )


# Build the complete intelligence summary
def build_intelligence_summary(
    location: str,
    reports: list[IntelligenceReport],
    updated_at: datetime,
) -> IntelligenceSummary:
    categories = calculate_categories(
        reports,
    )

    activity_level = calculate_activity_level(
        reports,
    )

    return IntelligenceSummary(
        brief=build_brief(
            location=location,
            reports=reports,
            categories=categories,
            activity_level=activity_level,
        ),
        activityLevel=activity_level,
        confidence=calculate_confidence(
            reports,
        ),
        categories=categories,
        topSources=calculate_top_sources(
            reports,
        ),
        lastUpdated=updated_at,
    )