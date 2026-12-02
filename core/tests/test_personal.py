# JARVIS's personal features: memory, reminders, calculator, units,
# places/telemetry history, and the cross-profile Ultron features.

import asyncio
from datetime import timedelta

import pytest

from app import personal_store
from app.tools import personal


@pytest.fixture(autouse=True)
def personal_db(tmp_path, monkeypatch):
    monkeypatch.setattr(personal_store, "DB_PATH", str(tmp_path / "jarvis.db"))
    personal_store.init_schema()


def test_remember_and_forget():
    asyncio.run(personal.remember_fact("The user drives a GR86"))
    asyncio.run(personal.remember_fact("The user lives in Austin"))

    forgotten = asyncio.run(personal.forget_fact("my car GR86"))

    assert forgotten == {"forgot": "The user drives a GR86"}
    assert [m["text"] for m in personal_store.list_memories()] == ["The user lives in Austin"]


def test_timer_fires_once_and_repeating_reminder_reschedules():
    asyncio.run(personal.set_reminder("check the oven", minutes_from_now=1))
    asyncio.run(personal.set_reminder("standup", time="09:00", repeat="weekdays"))

    later = personal_store.now_utc() + timedelta(days=3)
    fired = personal_store.pop_due_reminders(later)

    assert {item["text"] for item in fired} == {"check the oven", "standup"}

    remaining = personal_store.list_reminders()
    assert [r["text"] for r in remaining] == ["standup"]
    # Moved into the future, on a weekday
    from datetime import datetime
    next_due = datetime.fromisoformat(remaining[0]["due_at"])
    assert next_due > later
    assert next_due.astimezone(personal_store.LOCAL_TZ).weekday() < 5


def test_set_reminder_validates_input():
    assert "error" in asyncio.run(personal.set_reminder("x"))
    assert "error" in asyncio.run(personal.set_reminder("x", time="8am"))


@pytest.mark.parametrize("expression, expected", [
    ("2 + 3 * 4", 14),
    ("(250*1.15)/5", 57.5),
    ("2^10", 1024),
    ("sqrt(16)", 4),
])
def test_calculator(expression, expected):
    assert asyncio.run(personal.calculate(expression))["result"] == expected


def test_calculator_refuses_code():
    assert "error" in asyncio.run(personal.calculate("__import__('os').system('dir')"))
    assert "error" in asyncio.run(personal.calculate("1/0"))


def test_unit_conversion():
    assert asyncio.run(personal.convert_units(1, "mile", "km"))["result"] == pytest.approx(1.6093, 1e-3)
    assert asyncio.run(personal.convert_units(212, "F", "C"))["result"] == pytest.approx(100)
    assert asyncio.run(personal.convert_units(14.7, "psi", "bar"))["result"] == pytest.approx(1.0135, 1e-3)
    assert asyncio.run(personal.convert_units(300, "lb-ft", "nm"))["result"] == pytest.approx(406.7, 1e-2)
    assert "error" in asyncio.run(personal.convert_units(1, "kg", "mile"))


def test_places_home_and_find():
    personal_store.add_place("Work", 30.27, -97.74)
    home = personal_store.add_place("House", 30.4, -97.7, is_home=True)

    assert personal_store.find_place("home")["id"] == home["id"]
    assert personal_store.find_place("work")["name"] == "Work"
    assert personal.haversine_miles(30.27, -97.74, 30.4, -97.7) == pytest.approx(9.3, abs=0.3)


def test_telemetry_history_buckets_samples(monkeypatch):
    assert personal_store.add_telemetry_sample({"cpu": 40, "mem": 50})
    # Second sample within a minute is skipped
    assert not personal_store.add_telemetry_sample({"cpu": 90, "mem": 50})

    points = personal_store.telemetry_history(1, 12)

    assert len(points) == 12
    assert points[-1]["cpu"] == 40


def test_compare_and_ask_all(fake_llm, fake_search):
    import uuid
    from ultron import crossprofile, orchestrator, storage

    ids = []

    for subject in ("Turbochargers", "Superchargers"):
        profile_id, job_id = str(uuid.uuid4()), str(uuid.uuid4())
        storage.create_profile(id=profile_id, subject=subject, goal="Learn",
                               depth="overview", created_at="2026-01-01T00:00:00+00:00")
        storage.create_job(id=job_id, profile_id=profile_id, created_at="2026-01-01T00:00:00+00:00")
        asyncio.run(orchestrator.run_research_job(job_id))
        ids.append(profile_id)

    comparison = asyncio.run(crossprofile.compare_profiles(*ids))
    assert comparison["profileA"]["subject"] == "Turbochargers"
    assert comparison["sourcesA"] and comparison["sourcesB"]

    answer = asyncio.run(crossprofile.ask_all("how do turbochargers spool"))
    assert answer["citations"]
    assert {c["profileSubject"] for c in answer["citations"]} <= {"Turbochargers", "Superchargers"}


def test_add_document_joins_best_subtopic(fake_llm, fake_search):
    import uuid
    from ultron import documents, orchestrator, storage

    profile_id, job_id = str(uuid.uuid4()), str(uuid.uuid4())
    storage.create_profile(id=profile_id, subject="Turbos", goal="Learn",
                           depth="overview", created_at="2026-01-01T00:00:00+00:00")
    storage.create_job(id=job_id, profile_id=profile_id, created_at="2026-01-01T00:00:00+00:00")
    asyncio.run(orchestrator.run_research_job(job_id))

    before = storage.count_sources(profile_id)
    text = documents.extract_upload("manual.md", ("Subtopic 1 boost control notes. " * 40).encode())
    result = asyncio.run(documents.add_document(profile_id, title="manual.md", text=text))

    assert storage.count_sources(profile_id) == before + 1
    assert result["rewroteSubtopic"]
    assert storage.get_source(result["sourceId"])["domain"] == "your document"

    with pytest.raises(documents.DocumentError):
        documents.extract_upload("photo.jpg", b"x" * 500)
