# Standard library imports
import os


# HTTP client
import httpx


# Research provider interface
from .base import ResearchProvider, SearchResult


class TavilyProvider(ResearchProvider):
    SEARCH_URL = "https://api.tavily.com/search"

    async def search(
        self,
        query: str,
        max_results: int,
        search_depth: str,
        *,
        include_raw_content: bool = True,
        exclude_domains: list[str] | None = None,
    ) -> list[SearchResult]:
        api_key = os.getenv(
            "TAVILY_API_KEY",
            "",
        ).strip()

        if not api_key:
            raise RuntimeError(
                "TAVILY_API_KEY is not configured.",
            )

        # "advanced" search_depth is meaningfully slower than a geocode
        # or news lookup, hence the longer timeout than other providers
        timeout = httpx.Timeout(30.0, connect=5.0)

        body: dict[str, object] = {
            "query": query,
            "search_depth": search_depth,
            "max_results": max_results,
            "include_raw_content": include_raw_content,
            "topic": "general",
        }

        if exclude_domains:
            body["exclude_domains"] = exclude_domains

        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                self.SEARCH_URL,
                headers={
                    "Authorization": f"Bearer {api_key}",
                },
                json=body,
            )

        response.raise_for_status()

        payload = response.json()

        results: list[SearchResult] = []

        for item in payload.get("results", []):
            title = item.get("title")
            url = item.get("url")

            if not title or not url:
                continue

            results.append(
                SearchResult(
                    title=title,
                    url=url,
                    content=item.get("content", ""),
                    raw_content=item.get("raw_content"),
                    score=item.get("score"),
                ),
            )

        return results
