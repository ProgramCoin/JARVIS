# Thin, orchestration-agnostic facade the routes call. Translates between
# storage's snake_case rows and the API's camelCase Pydantic schemas;
# owns nothing else — the actual work lives in orchestrator/retrieval/
# curriculum/storage.

# Standard library imports
import asyncio
import json
import os
import uuid
from datetime import datetime, timezone


# Ultron internals
from . import orchestrator, retrieval, storage
from .errors import ProfileNotFoundError, ResearchInProgressError
from .schemas import (
    AnswerResponse,
    Citation,
    CurriculumModule,
    CurriculumResponse,
    JobEvent,
    JobStatusResponse,
    ProfileCreateRequest,
    ProfileDetail,
    ProfileSummary,
    QuestionRequest,
    SourceMeta,
    SubtopicResult,
    ClarifyQuestion,
    ClarifyRequest,
    GlossaryEntry,
    PlanApprovalRequest,
    ProfileUpdateRequest,
)
from .curriculum import parse_stored_curriculum
from .json_utils import parse_json_array
from .prompts import CLARIFY_SYSTEM_PROMPT
from app.llm import complete


def _require_tavily_api_key() -> None:
    if not os.getenv("TAVILY_API_KEY", "").strip():
        raise RuntimeError("TAVILY_API_KEY is not configured.")


def _profile_row_to_summary(row: dict) -> ProfileSummary:
    return ProfileSummary(
        id=row["id"],
        subject=row["subject"],
        goal=row["goal"],
        depth=row["depth"],
        status=row["status"],
        createdAt=row["created_at"],
        completedAt=row["completed_at"],
        sourceCount=row["source_count"],
        subtopicCount=row["subtopic_count"],
        pendingSubtopicCount=row.get("pending_subtopic_count", 0) or 0,
        refreshDays=row.get("refresh_days") or 0,
        lastRefreshedAt=row.get("last_refreshed_at"),
    )


class UltronService:
    async def create_profile(
        self,
        request: ProfileCreateRequest,
    ) -> ProfileDetail:
        _require_tavily_api_key()

        profile_id = str(uuid.uuid4())
        job_id = str(uuid.uuid4())
        created_at = datetime.now(timezone.utc).isoformat()

        await asyncio.to_thread(
            storage.create_profile,
            id=profile_id,
            subject=request.subject.strip(),
            goal=request.goal.strip(),
            depth=request.depth,
            created_at=created_at,
            context=(request.context or "").strip() or None,
            review_plan=request.reviewPlan,
        )

        await asyncio.to_thread(
            storage.create_job,
            id=job_id,
            profile_id=profile_id,
            created_at=created_at,
        )

        orchestrator.start_job(job_id)

        return await self.get_profile(profile_id)

    async def list_profiles(self) -> list[ProfileSummary]:
        rows = await asyncio.to_thread(storage.list_profiles)
        return [_profile_row_to_summary(row) for row in rows]

    async def get_profile(self, profile_id: str) -> ProfileDetail:
        row = await asyncio.to_thread(storage.get_profile, profile_id)

        if row is None:
            raise ProfileNotFoundError(
                f"Profile {profile_id} was not found.",
            )

        job = await asyncio.to_thread(
            storage.get_job_for_profile,
            profile_id,
        )

        curriculum = await asyncio.to_thread(
            storage.get_curriculum,
            profile_id,
        )

        summary = _profile_row_to_summary(row)

        return ProfileDetail(
            **summary.model_dump(),
            jobId=job["id"] if job else "",
            hasCurriculum=curriculum is not None,
        )

    async def delete_profile(self, profile_id: str) -> bool:
        return await asyncio.to_thread(storage.delete_profile, profile_id)

    # Signal a running job to stop at its next safe point (between
    # subtopics). Returns False if there's no such job.
    async def stop_research(self, job_id: str) -> bool:
        job = await asyncio.to_thread(storage.get_job, job_id)

        if job is None or job["status"] not in ("queued", "running"):
            return False

        if job["awaiting_review"]:
            now = datetime.now(timezone.utc).isoformat()

            await asyncio.to_thread(
                storage.update_job,
                job_id,
                status="failed",
                awaiting_review=0,
                finished_at=now,
                error="Plan discarded.",
            )
            await asyncio.to_thread(
                storage.update_profile, job["profile_id"], status="failed",
            )
            return True

        await asyncio.to_thread(
            storage.update_job, job_id, cancel_requested=1,
        )
        await asyncio.to_thread(
            storage.append_job_event,
            job_id=job_id,
            at=datetime.now(timezone.utc).isoformat(),
            level="info",
            message="Stop requested — finishing the current subtopic.",
        )

        return True

    # Continue a stopped/partial profile: finish the subtopics that were
    # never researched, or — if none remain — plan and research a few
    # more. Starts a new job and returns the profile with its id.
    async def resume_research(self, profile_id: str) -> ProfileDetail:
        profile = await asyncio.to_thread(storage.get_profile, profile_id)

        if profile is None:
            raise ProfileNotFoundError(
                f"Profile {profile_id} was not found.",
            )

        existing_job = await asyncio.to_thread(
            storage.get_job_for_profile, profile_id,
        )

        if existing_job and existing_job["status"] in ("queued", "running"):
            raise ResearchInProgressError(
                "This profile already has research running.",
            )

        job_id = str(uuid.uuid4())

        await asyncio.to_thread(
            storage.create_job,
            id=job_id,
            profile_id=profile_id,
            created_at=datetime.now(timezone.utc).isoformat(),
            kind="resume",
        )

        orchestrator.start_resume_job(job_id)

        return await self.get_profile(profile_id)

    # Re-search a finished profile's subtopics for new sources now,
    # rather than waiting for its refresh schedule
    async def refresh_research(self, profile_id: str) -> ProfileDetail:
        _require_tavily_api_key()

        profile = await asyncio.to_thread(storage.get_profile, profile_id)

        if profile is None:
            raise ProfileNotFoundError(
                f"Profile {profile_id} was not found.",
            )

        existing_job = await asyncio.to_thread(
            storage.get_job_for_profile, profile_id,
        )

        if existing_job and existing_job["status"] in ("queued", "running"):
            raise ResearchInProgressError(
                "This profile already has research running.",
            )

        job_id = str(uuid.uuid4())

        await asyncio.to_thread(
            storage.create_job,
            id=job_id,
            profile_id=profile_id,
            created_at=datetime.now(timezone.utc).isoformat(),
            kind="refresh",
        )

        orchestrator.start_refresh_job(job_id)

        return await self.get_profile(profile_id)

    async def update_profile(
        self,
        profile_id: str,
        request: ProfileUpdateRequest,
    ) -> ProfileDetail:
        profile = await asyncio.to_thread(storage.get_profile, profile_id)

        if profile is None:
            raise ProfileNotFoundError(
                f"Profile {profile_id} was not found.",
            )

        await asyncio.to_thread(
            storage.update_profile,
            profile_id,
            refresh_days=request.refreshDays,
        )

        return await self.get_profile(profile_id)

    # The 2-3 questions worth asking before research starts
    async def clarify(self, request: ClarifyRequest) -> list[ClarifyQuestion]:
        messages = [
            {"role": "system", "content": CLARIFY_SYSTEM_PROMPT},
            {
                "role": "user",
                "content": (
                    f"Subject: {request.subject.strip()}\n"
                    f"Learning goal: {request.goal.strip()}"
                ),
            },
        ]

        raw = await complete(messages, temperature=0.4, max_tokens=500)

        questions = []

        for item in parse_json_array(raw):
            if isinstance(item, dict) and isinstance(item.get("question"), str):
                options = [
                    str(option).strip()
                    for option in item.get("options", [])
                    if isinstance(option, str) and option.strip()
                ]

                questions.append(
                    ClarifyQuestion(
                        question=item["question"].strip(),
                        options=options[:4],
                    ),
                )

        return questions[:3]

    # Apply the reviewed plan (renames, removals, reordering, additions)
    # and continue the paused job's research
    async def approve_plan(
        self,
        profile_id: str,
        request: PlanApprovalRequest,
    ) -> ProfileDetail:
        job = await asyncio.to_thread(storage.get_job_for_profile, profile_id)

        if job is None or not job["awaiting_review"]:
            raise ResearchInProgressError(
                "This profile has no plan waiting for review.",
            )

        existing = {
            row["id"]: row
            for row in await asyncio.to_thread(storage.list_subtopics, profile_id)
            if row["status"] == "pending"
        }

        kept_ids = {item.id for item in request.subtopics if item.id}

        for subtopic_id in existing:
            if subtopic_id not in kept_ids:
                await asyncio.to_thread(storage.delete_subtopic, subtopic_id)

        for ordinal, item in enumerate(request.subtopics):
            queries = "\n".join(
                " ".join(query.split())
                for query in item.searchQueries
                if query.strip()
            ) or item.title

            if item.id and item.id in existing:
                await asyncio.to_thread(
                    storage.update_subtopic,
                    item.id,
                    title=item.title.strip(),
                    search_query=queries,
                    ordinal=ordinal,
                )
            else:
                await asyncio.to_thread(
                    storage.create_subtopic,
                    id=str(uuid.uuid4()),
                    profile_id=profile_id,
                    ordinal=ordinal,
                    title=item.title.strip(),
                    search_query=queries,
                )

        await asyncio.to_thread(
            storage.update_job, job["id"], awaiting_review=0,
        )
        await asyncio.to_thread(
            storage.append_job_event,
            job_id=job["id"],
            at=datetime.now(timezone.utc).isoformat(),
            level="info",
            message=f"Plan approved — researching {len(request.subtopics)} subtopics.",
        )

        # Continues with the pending subtopics on the same job
        orchestrator.start_resume_job(job["id"])

        return await self.get_profile(profile_id)

    async def get_job(self, job_id: str) -> JobStatusResponse | None:
        row = await asyncio.to_thread(storage.get_job, job_id)

        if row is None:
            return None

        events = await asyncio.to_thread(storage.list_job_events, job_id)

        return JobStatusResponse(
            id=row["id"],
            profileId=row["profile_id"],
            status=row["status"],
            stage=row["stage"],
            progressPercent=row["progress_percent"],
            sourceCount=row["source_count"],
            subtopicsTotal=row["subtopics_total"],
            subtopicsCompleted=row["subtopics_completed"],
            startedAt=row["started_at"],
            deadlineAt=row["deadline_at"],
            finishedAt=row["finished_at"],
            error=row["error"],
            cancelRequested=bool(row["cancel_requested"]),
            awaitingReview=bool(row.get("awaiting_review")),
            kind=row.get("kind") or "research",
            events=[
                JobEvent(
                    at=event["at"],
                    level=event["level"],
                    message=event["message"],
                )
                for event in events
            ],
        )

    async def list_subtopics(self, profile_id: str) -> list[SubtopicResult]:
        row = await asyncio.to_thread(storage.get_profile, profile_id)

        if row is None:
            raise ProfileNotFoundError(
                f"Profile {profile_id} was not found.",
            )

        subtopics = await asyncio.to_thread(storage.list_subtopics, profile_id)
        sources = await asyncio.to_thread(storage.list_sources, profile_id)

        source_ids_by_subtopic: dict[str, list[str]] = {}

        for source in sources:
            if source["subtopic_id"]:
                source_ids_by_subtopic.setdefault(
                    source["subtopic_id"], [],
                ).append(source["id"])

        return [
            SubtopicResult(
                id=subtopic["id"],
                ordinal=subtopic["ordinal"],
                title=subtopic["title"],
                status=subtopic["status"],
                finding=subtopic["finding"],
                sourceIds=source_ids_by_subtopic.get(subtopic["id"], []),
                searchQueries=[
                    line.strip()
                    for line in (subtopic["search_query"] or "").splitlines()
                    if line.strip()
                ],
                previousFinding=subtopic.get("previous_finding"),
                refreshedAt=subtopic.get("refreshed_at"),
            )
            for subtopic in subtopics
        ]

    async def list_sources(self, profile_id: str) -> list[SourceMeta]:
        row = await asyncio.to_thread(storage.get_profile, profile_id)

        if row is None:
            raise ProfileNotFoundError(
                f"Profile {profile_id} was not found.",
            )

        sources = await asyncio.to_thread(storage.list_sources, profile_id)
        refreshed_at = row.get("last_refreshed_at")

        return [
            SourceMeta(
                id=source["id"],
                number=source.get("number"),
                isNew=bool(refreshed_at and source["fetched_at"] >= refreshed_at),
                subtopicId=source["subtopic_id"],
                title=source["title"],
                url=source["url"],
                domain=source["domain"],
                fetchedAt=source["fetched_at"],
                relevanceScore=source["relevance_score"],
            )
            for source in sources
        ]

    async def ask(
        self,
        profile_id: str,
        request: QuestionRequest,
    ) -> AnswerResponse:
        result = await retrieval.answer_question(
            profile_id,
            request.question.strip(),
        )

        return AnswerResponse(
            answer=result["answer"],
            citations=[
                Citation(**citation) for citation in result["citations"]
            ],
        )

    async def get_curriculum(
        self,
        profile_id: str,
    ) -> CurriculumResponse | None:
        row = await asyncio.to_thread(storage.get_profile, profile_id)

        if row is None:
            raise ProfileNotFoundError(
                f"Profile {profile_id} was not found.",
            )

        curriculum_row = await asyncio.to_thread(
            storage.get_curriculum,
            profile_id,
        )

        if curriculum_row is None:
            return None

        modules, glossary = parse_stored_curriculum(
            curriculum_row["content_json"],
        )

        return CurriculumResponse(
            profileId=profile_id,
            generatedAt=curriculum_row["generated_at"],
            modules=[CurriculumModule(**module) for module in modules],
            glossary=[GlossaryEntry(**entry) for entry in glossary],
        )


ultron_service = UltronService()
