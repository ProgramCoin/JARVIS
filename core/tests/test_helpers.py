# Pure helpers: citation cleanup and source selection.

from ultron.citations import cited_numbers, clean_citations
from ultron.providers.base import SearchResult
from ultron.source_quality import domain_of, domain_weight, select_sources


def test_clean_citations_normalizes_and_drops_unknown_numbers():
    text = "Torque rises [3, 5] and falls [99] ."

    assert clean_citations(text, {3, 5}) == "Torque rises [3][5] and falls."


def test_cited_numbers_keeps_first_appearance_order():
    assert cited_numbers("a [2] b [7][2]", "c [4]") == [2, 7, 4]


def test_domain_weights_favour_reference_sites():
    assert domain_of("https://www.example.com/x") == "example.com"
    assert domain_weight("nasa.gov") > domain_weight("example.com")
    assert domain_weight("quora.com") < domain_weight("example.com")
    assert domain_weight("docs.python.org") > 1


def _result(url, score, length=2000):
    return SearchResult(title=url, url=url, content="x" * length,
                        raw_content="x" * length, score=score)


def test_select_sources_drops_thin_known_and_spreads_domains():
    pool = [
        _result("https://en.wikipedia.org/a", 0.6),
        _result("https://en.wikipedia.org/b", 0.6),
        _result("https://blog.example.com/p", 0.7),
        _result("https://thin.com/p", 0.99, length=100),
        _result("https://known.org/p", 0.9),
    ]

    picked = select_sources(
        pool, limit=2, known_urls={"https://known.org/p"}, profile_domain_counts={},
    )

    urls = [result.url for result in picked]

    assert "https://thin.com/p" not in urls
    assert "https://known.org/p" not in urls
    # One per domain while other sites are available
    assert len({domain_of(url) for url in urls}) == 2
