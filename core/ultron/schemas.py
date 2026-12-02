# Standard library imports
from datetime import datetime
from typing import Literal


# Pydantic imports
from pydantic import BaseModel, Field


# Supported research depth tiers — control subtopic/source breadth
Depth = Literal["overview", "standard", "deep"]

# Lifecycle of an expertise profile
ProfileStatus = Literal["pending", "researching", "ready", "failed"]

# Lifecycle of a background research job
JobStatus = Literal["queued", "running", "completed", "failed"]

# Pipeline stage a running job is currently in
JobStage = Literal[
    "planning",
    "researching",
    "curriculum",
    "done",
]

# Severity of one job progress-log entry
EventLevel = Literal["info", "warning", "error"]


# Request body to create a new expertise profile. No duration — research
# runs until it finishes or is stopped (see /jobs/{id}/stop).
class ProfileCreateRequest(BaseModel):
    subject: str = Field(min_length=1, max_length=200)
    goal: str = Field(min_length=1, max_length=500)
    depth: Depth
    # Answers to the clarifying questions (see /clarify), as plain text
    context: str | None = Field(default=None, max_length=2000)
    # Pause after planning so the subtopics can be reviewed and edited
    reviewPlan: bool = False


# Request body for the pre-research clarifying questions
class ClarifyRequest(BaseModel):
    subject: str = Field(min_length=1, max_length=200)
    goal: str = Field(min_length=1, max_length=500)


# One clarifying question with suggested answers
class ClarifyQuestion(BaseModel):
    question: str
    options: list[str] = Field(default_factory=list)


# One subtopic in a plan being approved: existing ones carry their id,
# new ones don't. Order in the list is the research order.
class PlanSubtopic(BaseModel):
    id: str | None = None
    title: str = Field(min_length=1, max_length=200)
    searchQueries: list[str] = Field(min_length=1, max_length=3)


class PlanApprovalRequest(BaseModel):
    subtopics: list[PlanSubtopic] = Field(min_length=1, max_length=15)


# Editable profile settings
class ProfileUpdateRequest(BaseModel):
    # Re-research every N days for new sources; 0 turns it off
    refreshDays: int = Field(ge=0, le=365)


# One expertise profile as shown in the library
class ProfileSummary(BaseModel):
    id: str
    subject: str
    goal: str
    depth: Depth
    status: ProfileStatus
    createdAt: datetime
    completedAt: datetime | None = None
    sourceCount: int
    subtopicCount: int
    # Planned subtopics not yet researched — > 0 means the profile can be
    # resumed to finish them
    pendingSubtopicCount: int = 0
    refreshDays: int = 0
    lastRefreshedAt: datetime | None = None


# A single expertise profile with its job reference
class ProfileDetail(ProfileSummary):
    jobId: str
    hasCurriculum: bool


# One entry in a job's progress/error log
class JobEvent(BaseModel):
    at: datetime
    level: EventLevel
    message: str


# Current status of a background research job
class JobStatusResponse(BaseModel):
    id: str
    profileId: str
    status: JobStatus
    stage: JobStage
    progressPercent: int = Field(ge=0, le=100)
    sourceCount: int
    subtopicsTotal: int
    subtopicsCompleted: int
    startedAt: datetime | None = None
    deadlineAt: datetime | None = None
    finishedAt: datetime | None = None
    error: str | None = None
    # True once a stop has been requested but the job hasn't wound down yet
    cancelRequested: bool = False
    # Planning finished and the plan is waiting for approval
    awaitingReview: bool = False
    # research | resume | refresh
    kind: str = "research"
    events: list[JobEvent] = Field(default_factory=list)


# One ingested web source, with reliability metadata
class SourceMeta(BaseModel):
    id: str
    # Per-profile citation number — what [n] in findings and the
    # curriculum refers to
    number: int | None = None
    subtopicId: str | None = None
    title: str
    url: str
    domain: str
    fetchedAt: datetime
    relevanceScore: float | None = None
    # Added by the most recent refresh
    isNew: bool = False


# Lifecycle of one planned subtopic within a profile's research
SubtopicStatus = Literal["pending", "searching", "summarizing", "done", "failed"]


# One researched subtopic: its cited write-up ([n] = source number) and
# the sources gathered for it
class SubtopicResult(BaseModel):
    id: str
    ordinal: int
    title: str
    status: SubtopicStatus
    finding: str | None = None
    sourceIds: list[str] = Field(default_factory=list)
    searchQueries: list[str] = Field(default_factory=list)
    # The write-up as it stood before the latest refresh changed it
    previousFinding: str | None = None
    refreshedAt: datetime | None = None


# Request body for asking a profile a question
class QuestionRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


# One citation backing part of an answer
class Citation(BaseModel):
    sourceId: str
    title: str
    url: str
    snippet: str


# A retrieval-grounded answer with citations
class AnswerResponse(BaseModel):
    answer: str
    citations: list[Citation]


# One module of a generated curriculum
class QuizItem(BaseModel):
    question: str
    answer: str


class GlossaryEntry(BaseModel):
    term: str
    definition: str


class CurriculumModule(BaseModel):
    title: str
    objective: str
    summary: str
    keyPoints: list[str] = Field(default_factory=list)
    sourceIds: list[str] = Field(default_factory=list)
    quiz: list[QuizItem] = Field(default_factory=list)


# The complete generated curriculum for a profile
class CurriculumResponse(BaseModel):
    profileId: str
    generatedAt: datetime
    modules: list[CurriculumModule]
    glossary: list[GlossaryEntry] = Field(default_factory=list)
