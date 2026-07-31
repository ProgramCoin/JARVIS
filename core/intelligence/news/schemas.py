# Standard library imports
from datetime import datetime
from typing import Literal


# Pydantic imports
from pydantic import BaseModel, Field


# Supported intelligence severity levels
IntelligenceSeverity = Literal[
    "informational",
    "advisory",
    "important",
    "critical",
]


# Supported intelligence activity levels
IntelligenceActivityLevel = Literal[
    "low",
    "moderate",
    "high",
]


# A normalized intelligence report returned to Cortex
class IntelligenceReport(BaseModel):
    title: str

    source: str

    url: str

    publishedAt: datetime | None = None

    summary: str | None = None

    author: str | None = None

    imageUrl: str | None = None

    categories: list[str] = Field(
        default_factory=list,
    )

    severity: IntelligenceSeverity = "informational"

    # Numeric evidence score used to determine severity
    severityScore: int = Field(
        default=0,
        ge=0,
    )

    # Human-readable explanation for the assigned severity
    analysisReason: str | None = None

    # Keywords or conditions that contributed to the analysis
    matchedIndicators: list[str] = Field(
        default_factory=list,
    )

    # Confidence in this individual report analysis
    analysisConfidence: int = Field(
        default=0,
        ge=0,
        le=100,
    )


# A synthesized overview of the collected intelligence
class IntelligenceSummary(BaseModel):
    brief: str

    activityLevel: IntelligenceActivityLevel

    confidence: int = Field(
        ge=0,
        le=100,
    )

    categories: list[str]

    topSources: list[str]

    lastUpdated: datetime


# Complete location intelligence response
class LocationIntelligenceResponse(BaseModel):
    location: str

    status: Literal[
        "ready",
        "empty",
    ]

    reportCount: int = Field(
        ge=0,
    )

    updatedAt: datetime

    summary: IntelligenceSummary

    reports: list[IntelligenceReport]