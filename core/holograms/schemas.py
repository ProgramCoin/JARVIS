# Standard library imports
from datetime import datetime
from typing import Literal


# Pydantic imports
from pydantic import BaseModel, Field


# Lifecycle of a hologram
HologramStatus = Literal["pending", "generating", "ready", "failed"]

# Lifecycle of the background generation job
JobStatus = Literal["queued", "running", "completed", "failed"]


# Request body to generate a new hologram
class HologramCreateRequest(BaseModel):
    description: str = Field(min_length=1, max_length=500)


# One hologram as shown in the library
class HologramSummary(BaseModel):
    id: str
    description: str
    status: HologramStatus
    createdAt: datetime
    completedAt: datetime | None = None
    # A stand-in shape: the generator was offline when this was made
    isPlaceholder: bool = False


# A single hologram with its job reference
class HologramDetail(HologramSummary):
    jobId: str


# Current status of a background generation job
class JobStatusResponse(BaseModel):
    id: str
    hologramId: str
    status: JobStatus
    startedAt: datetime | None = None
    finishedAt: datetime | None = None
    error: str | None = None
