# Test setup for the Core backend. Runs entirely offline:
#   - app.llm is replaced by a scripted fake LLM (see FakeLLM), so no
#     llama.cpp server is needed
#   - web search goes through a fake provider (see fake_search)
#   - every test gets fresh SQLite databases in a temp directory
#
# Run from core/:   python -m pytest

import json
import re
import sys
import types
from pathlib import Path

import pytest


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class FakeLLM:
    """Answers each pipeline prompt with a plausible, well-formed reply,
    picked by the system prompt's wording. Records every call."""

    def __init__(self) -> None:
        self.calls: list[str] = []

    async def complete(self, messages, temperature=0.7, max_tokens=500):
        system = messages[0]["content"]
        user = messages[-1]["content"] if len(messages) > 1 else ""
        self.calls.append(system.strip().split("\n")[0])

        if "research planner" in system:
            count = int(re.search(r"Number of subtopics: (\d+)", user).group(1))
            return json.dumps(
                [
                    {"title": f"Subtopic {i}", "searchQueries": [f"q{i} a", f"q{i} b"]}
                    for i in range(count)
                ],
            )

        if "what it is missing" in system:
            return '["gap query"]'

        if "extracting the substantive content" in system:
            return "fact one\nfact two"

        if "briefing note" in system or "fact-checking" in system:
            numbers = re.findall(r"^\[(\d+)\]", user, re.M)
            first = numbers[0] if numbers else "1"
            last = numbers[-1] if numbers else "1"
            return f"Claim A [{first}]. Claim B [{last}, 999]. Claim C uncited."

        # Before the curriculum check: the glossary prompt also says
        # "study curriculum"
        if "building a glossary" in system:
            return json.dumps(
                [
                    {"term": "Zeta", "definition": "Last."},
                    {"term": "Alpha", "definition": "First."},
                ],
            )

        if "study curriculum" in system and "check-your-understanding" not in system:
            return json.dumps(
                [
                    {
                        "title": "Module one",
                        "objective": "Learn it",
                        "summary": "Summary [1].",
                        "keyPoints": ["Point [1]", "Point [2]"],
                        "subtopicRefs": [1],
                    },
                ],
            )

        if "check-your-understanding" in system:
            return json.dumps(
                [{"question": f"Q{i}?", "answer": f"A{i} [1] [999]"} for i in range(3)],
            )

        if "preparing a research plan" in system:
            return json.dumps(
                [{"question": "Your level?", "options": ["New", "Some", "Expert"]}],
            )

        return "ok"


FAKE_LLM = FakeLLM()

# Stub the LLM client before anything imports it
_llm_module = types.ModuleType("app.llm")
_llm_module.complete = FAKE_LLM.complete
sys.modules["app.llm"] = _llm_module


@pytest.fixture
def fake_llm():
    FAKE_LLM.calls.clear()
    return FAKE_LLM


@pytest.fixture(autouse=True)
def databases(tmp_path, monkeypatch):
    from holograms import storage as hologram_storage
    from ultron import storage as ultron_storage

    monkeypatch.setattr(ultron_storage, "DB_PATH", str(tmp_path / "ultron.db"))
    monkeypatch.setattr(hologram_storage, "DATA_DIR", str(tmp_path / "holograms"))
    monkeypatch.setattr(
        hologram_storage, "DB_PATH", str(tmp_path / "holograms" / "holograms.db"),
    )

    ultron_storage.init_schema()
    hologram_storage.init_schema()

    yield


@pytest.fixture
def fake_search(monkeypatch):
    """Deterministic web search: each call returns fresh, well-formed
    results (unique URLs across a handful of domains). Records queries."""
    from ultron import orchestrator
    from ultron.providers.base import SearchResult

    state = {"counter": 0, "queries": [], "fixed_urls": None}

    async def search(self, query, max_results, search_depth, *,
                     include_raw_content=True, exclude_domains=None):
        state["queries"].append(query)
        results = []

        for _ in range(max_results):
            state["counter"] += 1
            n = state["counter"]
            url = (
                state["fixed_urls"][n % len(state["fixed_urls"])]
                if state["fixed_urls"]
                else f"https://site{n % 9}.org/page{n}"
            )
            results.append(
                SearchResult(
                    title=f"Page {n}",
                    url=url,
                    content="Turbochargers spool up as exhaust drives the turbine. " * 30,
                    raw_content=(
                        f"Page {n}. Turbochargers spool up as exhaust drives the "
                        "turbine, raising boost pressure.\n\n" * 40
                    ) if include_raw_content else None,
                    score=0.5,
                ),
            )

        return results

    monkeypatch.setattr(orchestrator.TavilyProvider, "search", search)

    return state
