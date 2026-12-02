# Ultron and hologram storage: numbering, notes cache, restart recovery,
# refresh scheduling.

from ultron import storage


def _profile(profile_id="p1", **extra):
    storage.create_profile(
        id=profile_id, subject="Turbos", goal="Learn", depth="standard",
        created_at="2026-01-01T00:00:00+00:00", **extra,
    )


def _source(source_id, profile_id="p1", url=None, subtopic_id=None):
    return storage.create_source(
        id=source_id, profile_id=profile_id, subtopic_id=subtopic_id,
        url=url or f"https://example.org/{source_id}", domain="example.org",
        title=source_id, fetched_at="2026-01-01T00:00:00+00:00",
        relevance_score=0.5, content_char_count=100,
    )


def test_sources_are_numbered_per_profile_and_duplicates_ignored():
    _profile("p1")
    _profile("p2")

    assert _source("a", "p1")
    assert _source("b", "p1")
    assert _source("c", "p2")
    assert not _source("dup", "p1", url="https://example.org/a")

    assert storage.get_source("a")["number"] == 1
    assert storage.get_source("b")["number"] == 2
    assert storage.get_source("c")["number"] == 1


def test_notes_cache_finds_digest_from_any_profile():
    _profile("p1")
    _source("a", "p1", url="https://shared.org/page")
    storage.update_source("a", digest="cached notes")

    assert storage.find_digest_by_url("https://shared.org/page") == "cached notes"
    assert storage.find_digest_by_url("https://other.org/") is None


def test_recover_interrupted_jobs_settles_running_work():
    _profile("done-some")
    _profile("done-none")
    _profile("reviewing")

    for profile_id in ("done-some", "done-none", "reviewing"):
        storage.update_profile(profile_id, status="researching")
        storage.create_job(id=f"job-{profile_id}", profile_id=profile_id,
                           created_at="2026-01-01T00:00:00+00:00")
        storage.update_job(f"job-{profile_id}", status="running")

    storage.update_job("job-reviewing", awaiting_review=1)

    storage.create_subtopic(id="s1", profile_id="done-some", ordinal=0,
                            title="A", search_query="a")
    storage.create_subtopic(id="s2", profile_id="done-some", ordinal=1,
                            title="B", search_query="b")
    storage.update_subtopic("s1", status="done")
    storage.update_subtopic("s2", status="summarizing")

    recovered = storage.recover_interrupted_jobs("2026-01-02T00:00:00+00:00")

    assert recovered == 2
    assert storage.get_job("job-done-some")["status"] == "failed"
    assert storage.get_profile("done-some")["status"] == "ready"
    assert storage.get_profile("done-none")["status"] == "failed"
    # Half-read subtopic goes back to the queue for Resume
    assert storage.list_pending_subtopics("done-some")[0]["id"] == "s2"
    # A plan waiting for review isn't "interrupted"
    assert storage.get_job("job-reviewing")["status"] == "running"


def test_profiles_due_refresh():
    _profile("due")
    _profile("recent")
    _profile("off")

    storage.update_profile("due", status="ready", refresh_days=7,
                           completed_at="2026-01-01T00:00:00+00:00")
    storage.update_profile("recent", status="ready", refresh_days=7,
                           completed_at="2026-01-09T00:00:00+00:00")
    storage.update_profile("off", status="ready", refresh_days=0,
                           completed_at="2025-01-01T00:00:00+00:00")

    due = storage.list_profiles_due_refresh("2026-01-10T00:00:00+00:00")

    assert [profile["id"] for profile in due] == ["due"]


def test_hologram_recovery_fails_in_flight_generations():
    from holograms import storage as hologram_storage

    hologram_storage.create_hologram(
        id="h1", description="a car", created_at="2026-01-01T00:00:00+00:00",
    )
    hologram_storage.update_hologram("h1", status="generating")

    assert hologram_storage.recover_interrupted("2026-01-02T00:00:00+00:00") == 1
    assert hologram_storage.get_hologram("h1")["status"] == "failed"
