# Standard library imports
import asyncio
from typing import Literal


# Third-party imports
import httpx
from pydantic import BaseModel, Field


# FastAPI imports
from fastapi import APIRouter, HTTPException, UploadFile, status
from fastapi.responses import HTMLResponse, Response


# Ultron internals
from .errors import (
    ProfileNotFoundError,
    ProfileNotReadyError,
    ResearchInProgressError,
)
from .schemas import (
    AnswerResponse,
    CurriculumResponse,
    JobStatusResponse,
    ProfileCreateRequest,
    ProfileDetail,
    ProfileSummary,
    QuestionRequest,
    SourceMeta,
    SubtopicResult,
    ClarifyQuestion,
    ClarifyRequest,
    PlanApprovalRequest,
    ProfileUpdateRequest,
)
from . import crossprofile, documents
from .export import export_html, export_markdown
from .service import ultron_service


router = APIRouter(
    prefix="/ultron",
    tags=["ultron"],
)


# Create a new expertise profile and start its research job in the
# background. Most Ultron routes never call an external service
# synchronously — the only network/LLM work here happens inside the
# detached job, so failures surface through job status, not this response.
@router.post(
    "/profiles",
    response_model=ProfileDetail,
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_profile(
    request: ProfileCreateRequest,
) -> ProfileDetail:
    try:
        return await ultron_service.create_profile(request)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.get(
    "/profiles",
    response_model=list[ProfileSummary],
)
async def list_profiles() -> list[ProfileSummary]:
    return await ultron_service.list_profiles()


@router.get(
    "/profiles/{profile_id}",
    response_model=ProfileDetail,
)
async def get_profile(profile_id: str) -> ProfileDetail:
    try:
        return await ultron_service.get_profile(profile_id)
    except ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.delete(
    "/profiles/{profile_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_profile(profile_id: str) -> None:
    deleted = await ultron_service.delete_profile(profile_id)

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Profile {profile_id} was not found.",
        )


@router.get(
    "/jobs/{job_id}",
    response_model=JobStatusResponse,
)
async def get_job(job_id: str) -> JobStatusResponse:
    job = await ultron_service.get_job(job_id)

    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job {job_id} was not found.",
        )

    return job


# Ask a running research job to stop at its next safe point. The job
# still finishes the current subtopic, builds a curriculum from what it
# has, and marks the profile ready.
@router.post(
    "/jobs/{job_id}/stop",
    status_code=status.HTTP_202_ACCEPTED,
)
async def stop_job(job_id: str) -> dict[str, str]:
    stopped = await ultron_service.stop_research(job_id)

    if not stopped:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No running job {job_id} to stop.",
        )

    return {"status": "stopping"}


# Continue a stopped/partial profile — finish its remaining subtopics,
# or plan and research a few more if none remain.
@router.post(
    "/profiles/{profile_id}/resume",
    response_model=ProfileDetail,
    status_code=status.HTTP_202_ACCEPTED,
)
async def resume_research(profile_id: str) -> ProfileDetail:
    try:
        return await ultron_service.resume_research(profile_id)
    except ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except ResearchInProgressError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.get(
    "/profiles/{profile_id}/subtopics",
    response_model=list[SubtopicResult],
)
async def list_subtopics(profile_id: str) -> list[SubtopicResult]:
    try:
        return await ultron_service.list_subtopics(profile_id)
    except ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.get(
    "/profiles/{profile_id}/sources",
    response_model=list[SourceMeta],
)
async def list_sources(profile_id: str) -> list[SourceMeta]:
    try:
        return await ultron_service.list_sources(profile_id)
    except ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


# The one route that calls the LLM synchronously in the request/response
# cycle — translate failures the same way main.py's existing /chat does
@router.post(
    "/profiles/{profile_id}/ask",
    response_model=AnswerResponse,
)
async def ask_question(
    profile_id: str,
    request: QuestionRequest,
) -> AnswerResponse:
    try:
        return await ultron_service.ask(profile_id, request)
    except ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except ProfileNotReadyError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"JARVIS could not generate an answer: {exc}",
        ) from exc


@router.get(
    "/profiles/{profile_id}/curriculum",
    response_model=CurriculumResponse,
)
async def get_curriculum(profile_id: str) -> CurriculumResponse:
    try:
        curriculum = await ultron_service.get_curriculum(profile_id)
    except ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    if curriculum is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Curriculum not yet available for this profile.",
        )

    return curriculum


# --- clarifying questions, plan review, settings, refresh, export ------

def _translate(exc: Exception) -> HTTPException:
    if isinstance(exc, ProfileNotFoundError):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))

    if isinstance(exc, ResearchInProgressError):
        return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))

    if isinstance(exc, RuntimeError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc),
        )

    raise exc


# The 2-3 questions worth answering before research starts. Calls the LLM
# synchronously, like /ask.
@router.post("/clarify", response_model=list[ClarifyQuestion])
async def clarify(request: ClarifyRequest) -> list[ClarifyQuestion]:
    try:
        return await ultron_service.clarify(request)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"JARVIS could not prepare questions: {exc}",
        ) from exc


@router.post("/profiles/{profile_id}/plan", response_model=ProfileDetail)
async def approve_plan(
    profile_id: str,
    request: PlanApprovalRequest,
) -> ProfileDetail:
    try:
        return await ultron_service.approve_plan(profile_id, request)
    except Exception as exc:
        raise _translate(exc) from exc


@router.patch("/profiles/{profile_id}", response_model=ProfileDetail)
async def update_profile(
    profile_id: str,
    request: ProfileUpdateRequest,
) -> ProfileDetail:
    try:
        return await ultron_service.update_profile(profile_id, request)
    except Exception as exc:
        raise _translate(exc) from exc


@router.post(
    "/profiles/{profile_id}/refresh",
    response_model=ProfileDetail,
    status_code=status.HTTP_202_ACCEPTED,
)
async def refresh_profile(profile_id: str) -> ProfileDetail:
    try:
        return await ultron_service.refresh_research(profile_id)
    except Exception as exc:
        raise _translate(exc) from exc


# format=md downloads Markdown; format=html opens a printable page that
# triggers the browser's print dialog (Save as PDF)
@router.get("/profiles/{profile_id}/export")
async def export_profile(
    profile_id: str,
    format: Literal["md", "html"] = "md",
) -> Response:
    try:
        if format == "html":
            return HTMLResponse(await export_html(profile_id))

        markdown = await export_markdown(profile_id)
    except ProfileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    return Response(
        content=markdown,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="ultron-research.md"'},
    )


# --- across profiles: compare, ask all; your own documents ---------------

class CompareRequest(BaseModel):
    profileA: str
    profileB: str


class AskAllRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


class LinkRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2000)


@router.post("/compare")
async def compare(request: CompareRequest) -> dict:
    try:
        return await crossprofile.compare_profiles(request.profileA, request.profileB)
    except ProfileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"JARVIS could not compare those: {exc}",
        ) from exc


@router.post("/ask-all")
async def ask_all(request: AskAllRequest) -> dict:
    try:
        return await crossprofile.ask_all(request.question.strip())
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"JARVIS could not answer: {exc}",
        ) from exc


@router.post("/profiles/{profile_id}/documents")
async def upload_document(profile_id: str, file: UploadFile) -> dict:
    data = await file.read()

    try:
        text = await asyncio.to_thread(documents.extract_upload, file.filename or "upload", data)
        return await documents.add_document(
            profile_id, title=file.filename or "Uploaded document", text=text,
        )
    except documents.DocumentError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ProfileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/profiles/{profile_id}/links")
async def add_link(profile_id: str, request: LinkRequest) -> dict:
    try:
        title, text = await documents.fetch_link(request.url.strip())
        return await documents.add_document(
            profile_id, title=title, text=text, url=request.url.strip(),
        )
    except documents.DocumentError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ProfileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Couldn't fetch that link: {exc}",
        ) from exc
