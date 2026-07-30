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


# A synthesized overview of the collected intelligence
class IntelligenceSummary(BaseModel):
    brief: str

    activityLevel: Literal[
        "low",
        "moderate",
        "high",
    ]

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