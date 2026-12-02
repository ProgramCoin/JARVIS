# Standard library imports
from abc import ABC, abstractmethod
from dataclasses import dataclass


# One result returned by a research provider's web search. Internal only —
# never crosses the API boundary, so this is a plain dataclass rather than
# a schemas.py Pydantic model (mirrors intelligence/providers/base.py's
# ABC-plus-concrete-implementation shape, not its exact return type).
@dataclass
class SearchResult:
    title: str
    url: str
    content: str
    raw_content: str | None
    score: float | None


class ResearchProvider(ABC):
    @abstractmethod
    async def search(
        self,
        query: str,
        max_results: int,
        search_depth: str,
        *,
        include_raw_content: bool = True,
        exclude_domains: list[str] | None = None,
    ) -> list[SearchResult]:
        """Search the web for a query, returning ranked results with
        full extracted page content where available (skip it with
        include_raw_content=False for cheap scouting searches)."""
        raise NotImplementedError
