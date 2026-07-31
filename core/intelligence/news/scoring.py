# Standard library imports
from dataclasses import dataclass


# Intelligence schemas
from .schemas import (
    IntelligenceReport,
    IntelligenceSeverity,
)


# A single matched intelligence indicator
@dataclass(frozen=True)
class MatchedIndicator:
    phrase: str

    label: str

    score: int

    location: str


# Weighted indicators used to evaluate report severity
SEVERITY_INDICATORS: dict[str, tuple[tuple[str, int], ...]] = {
    "critical": (
        ("active shooter", 18),
        ("mass casualty", 18),
        ("terrorist attack", 18),
        ("tsunami warning", 18),
        ("evacuation order", 16),
        ("state of emergency", 16),
        ("deadly attack", 16),
        ("fatal shooting", 16),
        ("chemical leak", 15),
        ("major cyberattack", 15),
        ("hurricane warning", 15),
        ("tornado warning", 15),
        ("assassination", 15),
        ("airstrike", 14),
        ("bombing", 14),
        ("hostage", 14),
        ("missile", 14),
        ("explosion", 12),
        ("earthquake", 12),
        ("catastrophic", 12),
        ("critical emergency", 12),
    ),
    "important": (
        ("severe weather", 9),
        ("road closure", 8),
        ("cyberattack", 8),
        ("power outage", 8),
        ("emergency", 7),
        ("flood", 7),
        ("protest", 7),
        ("strike", 7),
        ("disruption", 6),
        ("warning", 6),
        ("investigation", 5),
        ("traffic delay", 5),
        ("accident", 5),
        ("arrest", 4),
        ("storm", 4),
        ("advisory", 3),
        ("outage", 3),
    ),
}


# Trusted sources receive a modest scoring and confidence boost
TRUSTED_SOURCES = (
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


# Normalize text before matching indicators
def normalize_text(
    value: str | None,
) -> str:
    return f" {value or ''} ".casefold()


# Determine whether the report came from a trusted source
def is_trusted_source(
    source: str,
) -> bool:
    normalized_source = source.casefold()

    return any(
        trusted_source.casefold() in normalized_source
        for trusted_source in TRUSTED_SOURCES
    )


# Find weighted indicators in a block of text
def find_indicators(
    text: str,
    location: str,
    multiplier: float,
) -> list[MatchedIndicator]:
    matched: list[MatchedIndicator] = []

    for severity_label, indicators in SEVERITY_INDICATORS.items():
        for phrase, base_score in indicators:
            if phrase.casefold() not in text:
                continue

            weighted_score = round(
                base_score * multiplier,
            )

            matched.append(
                MatchedIndicator(
                    phrase=phrase,
                    label=severity_label,
                    score=weighted_score,
                    location=location,
                ),
            )

    return matched


# Remove repeated indicators while preserving the strongest match
def deduplicate_indicators(
    indicators: list[MatchedIndicator],
) -> list[MatchedIndicator]:
    strongest_matches: dict[str, MatchedIndicator] = {}

    for indicator in indicators:
        existing = strongest_matches.get(
            indicator.phrase,
        )

        if (
            existing is None or
            indicator.score > existing.score
        ):
            strongest_matches[indicator.phrase] = indicator

    return sorted(
        strongest_matches.values(),
        key=lambda indicator: indicator.score,
        reverse=True,
    )


# Convert the numeric evidence score into a severity level
def severity_from_score(
    score: int,
    indicators: list[MatchedIndicator],
) -> IntelligenceSeverity:
    has_critical_indicator = any(
        indicator.label == "critical"
        for indicator in indicators
    )

    if score >= 18 or (
        has_critical_indicator and
        score >= 14
    ):
        return "critical"

    if score >= 8:
        return "important"

    if score >= 3:
        return "advisory"

    return "informational"


# Calculate confidence in the report-level analysis
def calculate_analysis_confidence(
    report: IntelligenceReport,
    indicators: list[MatchedIndicator],
    score: int,
) -> int:
    confidence = 25

    if report.title.strip():
        confidence += 10

    if report.summary and report.summary.strip():
        confidence += 10

    if report.publishedAt is not None:
        confidence += 5

    if is_trusted_source(
        report.source,
    ):
        confidence += 15

    confidence += min(
        len(indicators) * 8,
        24,
    )

    confidence += min(
        score // 3,
        10,
    )

    return min(
        confidence,
        96,
    )


# Build a readable explanation of the analysis
def build_analysis_reason(
    severity: IntelligenceSeverity,
    indicators: list[MatchedIndicator],
    trusted_source: bool,
) -> str:
    if not indicators:
        if trusted_source:
            return (
                "No significant threat indicators were detected. "
                "The report was retained as an advisory because it "
                "originated from a recognized source."
            )

        return (
            "No significant threat indicators were detected in the "
            "current headline or summary."
        )

    strongest_indicators = indicators[:3]

    indicator_descriptions = [
        (
            f'"{indicator.phrase}" in the '
            f"{indicator.location}"
        )
        for indicator in strongest_indicators
    ]

    if len(indicator_descriptions) == 1:
        matched_text = indicator_descriptions[0]

    elif len(indicator_descriptions) == 2:
        matched_text = (
            f"{indicator_descriptions[0]} and "
            f"{indicator_descriptions[1]}"
        )

    else:
        matched_text = (
            ", ".join(
                indicator_descriptions[:-1],
            ) +
            f", and {indicator_descriptions[-1]}"
        )

    severity_text = {
        "informational": "informational",
        "advisory": "advisory",
        "important": "important",
        "critical": "critical",
    }[severity]

    source_text = ""

    if trusted_source:
        source_text = (
            " The source is also recognized as a higher-priority "
            "news provider."
        )

    return (
        f"The report was classified as {severity_text} after detecting "
        f"{matched_text}.{source_text}"
    )


# Score and enrich a single intelligence report
def score_report(
    report: IntelligenceReport,
) -> IntelligenceReport:
    title_text = normalize_text(
        report.title,
    )

    summary_text = normalize_text(
        report.summary,
    )

    # Headline indicators receive more weight
    title_indicators = find_indicators(
        text=title_text,
        location="headline",
        multiplier=1.5,
    )

    # Summary indicators receive their base weight
    summary_indicators = find_indicators(
        text=summary_text,
        location="summary",
        multiplier=1.0,
    )

    indicators = deduplicate_indicators(
        title_indicators +
        summary_indicators,
    )

    trusted_source = is_trusted_source(
        report.source,
    )

    severity_score = sum(
        indicator.score
        for indicator in indicators
    )

    # Source quality provides a small boost but cannot create a crisis
    if trusted_source and indicators:
        severity_score += 2

    severity = severity_from_score(
        score=severity_score,
        indicators=indicators,
    )

    # Trusted reports without threat indicators remain advisory
    if (
        severity == "informational" and
        trusted_source
    ):
        severity = "advisory"

    analysis_confidence = calculate_analysis_confidence(
        report=report,
        indicators=indicators,
        score=severity_score,
    )

    analysis_reason = build_analysis_reason(
        severity=severity,
        indicators=indicators,
        trusted_source=trusted_source,
    )

    return report.model_copy(
        update={
            "severity": severity,
            "severityScore": severity_score,
            "analysisReason": analysis_reason,
            "matchedIndicators": [
                indicator.phrase
                for indicator in indicators
            ],
            "analysisConfidence": analysis_confidence,
        },
    )