# End-to-end research flows against the fake LLM and fake search:
# research → curriculum, notes reuse, plan review, refresh, export, and
# JARVIS's research tool.

import asyncio
import json
import uuid

import pytest

from ultron import orchestrator, storage
from ultron.schemas import PlanApprovalRequest, PlanSubtopic
from ultron.service import ultron_service


def _create(depth="standard", review_plan=False, context=None):
    profile_id, job_id = str(uuid.uuid4()), str(uuid.uuid4())

    storage.create_profile(
        id=profile_id, subject="Turbochargers", goal="Understand boost",
        depth=depth, created_at="2026-01-01T00:00:00+00:00",
        context=context, review_plan=review_plan,
    )
    storage.create_job(id=job_id, profile_id=profile_id,
                       created_at="2026-01-01T00:00:00+00:00")

    return profile_id, job_id


async def _drain():
    # Let spawned background jobs (approve → resume) finish
    while orchestrator._running_jobs:
        await asyncio.gather(*orchestrator._running_jobs.values())


def test_full_research_builds_cited_findings_and_curriculum(fake_llm, fake_search):
    profile_id, job_id = _create(depth="overview")

    asyncio.run(orchestrator.run_research_job(job_id))

    job = storage.get_job(job_id)
    assert job["status"] == "completed"
    assert job["progress_percent"] == 100

    subtopics = storage.list_subtopics(profile_id)
    assert len(subtopics) == 3
    assert all(subtopic["status"] == "done" for subtopic in subtopics)

    # Unknown citation [999] is stripped; real ones kept
    finding = subtopics[0]["finding"]
    assert "[999]" not in finding
    assert "[1]" in finding

    curriculum = json.loads(storage.get_curriculum(profile_id)["content_json"])
    module = curriculum["modules"][0]
    assert len(module["quiz"]) == 3
    assert "[999]" not in module["quiz"][0]["answer"]
    # Glossary sorted alphabetically
    assert [entry["term"] for entry in curriculum["glossary"]] == ["Alpha", "Zeta"]


def test_learner_context_reaches_the_planner(fake_llm, fake_search, monkeypatch):
    seen = []
    original = fake_llm.complete

    async def spy(messages, **kwargs):
        seen.append(messages[-1]["content"])
        return await original(messages, **kwargs)

    monkeypatch.setattr(orchestrator, "complete", spy)

    _profile_id, job_id = _create(depth="overview", context="Level: beginner")
    asyncio.run(orchestrator.run_research_job(job_id))

    assert any("Learner context: Level: beginner" in text for text in seen)


def test_notes_are_reused_for_pages_already_read(fake_llm, fake_search):
    # Every search returns the same few pages, so the second profile
    # finds pages the first one already read
    fake_search["fixed_urls"] = [f"https://shared{n}.org/page" for n in range(9)]

    _first, first_job = _create(depth="overview")
    asyncio.run(orchestrator.run_research_job(first_job))
    digests_first = fake_llm.calls.count(
        "You are extracting the substantive content from one passage of a web",
    )

    fake_llm.calls.clear()
    _second, second_job = _create(depth="overview")
    asyncio.run(orchestrator.run_research_job(second_job))
    digests_second = fake_llm.calls.count(
        "You are extracting the substantive content from one passage of a web",
    )

    assert digests_first > 0
    assert digests_second < digests_first
    events = [event["message"] for event in storage.list_job_events(second_job)]
    assert any(message.startswith("Reused notes") for message in events)


def test_plan_review_pauses_then_continues_with_the_edited_plan(fake_llm, fake_search):
    profile_id, job_id = _create(depth="overview", review_plan=True)

    async def flow():
        await orchestrator.run_research_job(job_id)

        job = storage.get_job(job_id)
        assert job["awaiting_review"] == 1
        assert job["status"] == "running"

        planned = storage.list_subtopics(profile_id)
        assert len(planned) == 3

        # Keep the second, rename it, drop the rest, add a new one first
        await ultron_service.approve_plan(
            profile_id,
            PlanApprovalRequest(
                subtopics=[
                    PlanSubtopic(title="Brand new", searchQueries=["new query"]),
                    PlanSubtopic(id=planned[1]["id"], title="Renamed",
                                 searchQueries=["renamed query"]),
                ],
            ),
        )

        await _drain()

    asyncio.run(flow())

    job = storage.get_job(job_id)
    assert job["status"] == "completed"
    assert job["awaiting_review"] == 0

    titles = [subtopic["title"] for subtopic in storage.list_subtopics(profile_id)]
    assert titles == ["Brand new", "Renamed"]
    assert "new query" in fake_search["queries"]


def test_refresh_adds_new_sources_and_keeps_the_previous_finding(fake_llm, fake_search):
    profile_id, job_id = _create(depth="overview")
    asyncio.run(orchestrator.run_research_job(job_id))

    before_sources = storage.count_sources(profile_id)
    refresh_job = str(uuid.uuid4())
    storage.create_job(id=refresh_job, profile_id=profile_id,
                       created_at="2026-02-01T00:00:00+00:00", kind="refresh")

    asyncio.run(orchestrator.run_refresh_job(refresh_job))

    assert storage.get_job(refresh_job)["status"] == "completed"
    assert storage.count_sources(profile_id) > before_sources

    subtopic = storage.list_subtopics(profile_id)[0]
    assert subtopic["previous_finding"]
    assert subtopic["refreshed_at"]
    assert storage.get_profile(profile_id)["last_refreshed_at"]


def test_export_markdown_and_html(fake_llm, fake_search):
    from ultron.export import export_html, export_markdown

    profile_id, job_id = _create(depth="overview")
    asyncio.run(orchestrator.run_research_job(job_id))

    markdown = asyncio.run(export_markdown(profile_id))
    page = asyncio.run(export_html(profile_id))

    assert markdown.startswith("# Turbochargers")
    assert "## Sources" in markdown
    assert "**Check your understanding**" in markdown
    assert "## Glossary" in markdown

    assert 'href="#source-1"' in page
    assert "window.print()" in page


def test_clarify_returns_questions(fake_llm):
    from ultron.schemas import ClarifyRequest

    questions = asyncio.run(
        ultron_service.clarify(ClarifyRequest(subject="Turbos", goal="Learn")),
    )

    assert questions[0].question == "Your level?"
    assert questions[0].options == ["New", "Some", "Expert"]


def test_research_tool_answers_from_matching_profile(fake_llm, fake_search):
    from app.tools.ultron_research import search_research

    profile_id, job_id = _create(depth="overview")
    asyncio.run(orchestrator.run_research_job(job_id))

    found = asyncio.run(search_research("how do turbochargers spool", "turbochargers"))
    assert found["research_used"] == ["Turbochargers"]
    assert found["excerpts"]

    missing = asyncio.run(search_research("what is the capital of peru"))
    assert "error" in missing
    assert missing["available_research"] == ["Turbochargers"]


def test_event_bus_replays_state_and_delivers_events():
    from app import events

    events.publish("tasks", [{"id": "t1"}])

    async def first_events():
        stream = events.stream()
        hello = await anext(stream)
        replay = await anext(stream)

        events.publish("notification", {"title": "Done"})
        delivered = await anext(stream)

        await stream.aclose()
        return hello, replay, delivered

    hello, replay, delivered = asyncio.run(first_events())

    assert hello.startswith("event: hello")
    assert replay.startswith("event: tasks") and '"t1"' in replay
    assert delivered.startswith("event: notification")
    assert events.subscriber_count() == 0


@pytest.mark.parametrize("stored", [
    '[{"title": "Old", "objective": "", "summary": "", "keyPoints": []}]',
    '{"modules": [{"title": "New"}], "glossary": [{"term": "T", "definition": "D"}]}',
])
def test_stored_curriculum_formats_both_load(stored):
    from ultron.curriculum import parse_stored_curriculum

    modules, glossary = parse_stored_curriculum(stored)

    assert modules
    assert isinstance(glossary, list)
