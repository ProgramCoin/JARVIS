# Source selection for the research pipeline. Every subtopic search
# over-fetches from the provider, then this module picks which results
# are worth reading in full: it drops thin pages and URLs the profile
# already has, weights each result by how trustworthy its domain usually
# is, and spreads picks across sites so one domain can't dominate.
# Pure ranking logic — no network, no storage, no LLM calls.

# Standard library imports
from urllib.parse import urlparse


# Provider types
from .providers.base import SearchResult


# Never worth a search slot — social feeds, pin boards, paywalled
# homework sites. Passed to the provider so they aren't even returned.
EXCLUDED_DOMAINS = [
    "pinterest.com",
    "facebook.com",
    "instagram.com",
    "tiktok.com",
    "x.com",
    "twitter.com",
    "linkedin.com",
    "chegg.com",
    "coursehero.com",
    "studocu.com",
    "scribd.com",
    "slideshare.net",
]


# Multipliers on the provider's relevance score, matched against the
# end of the host name. Reference, academic, government and official
# documentation sites are favoured; Q&A farms and video pages (whose
# extracted text is usually just a description) are discounted.
# Forums like reddit stay neutral — for hands-on topics they often
# hold the most practical detail.
_DOMAIN_WEIGHTS: list[tuple[str, float]] = [
    (".gov", 1.35),
    (".mil", 1.3),
    (".edu", 1.35),
    ("wikipedia.org", 1.3),
    ("britannica.com", 1.25),
    ("arxiv.org", 1.25),
    ("nature.com", 1.25),
    ("science.org", 1.25),
    ("sciencedirect.com", 1.2),
    ("springer.com", 1.2),
    ("ieee.org", 1.2),
    ("acm.org", 1.2),
    ("ncbi.nlm.nih.gov", 1.35),
    ("who.int", 1.3),
    ("sae.org", 1.2),
    ("quora.com", 0.6),
    ("answers.com", 0.5),
    ("ehow.com", 0.6),
    ("wikihow.com", 0.75),
    ("medium.com", 0.85),
    ("youtube.com", 0.45),
]

# Subdomains that usually hold primary documentation
_DOC_PREFIXES = ("docs.", "developer.", "developers.", "learn.", "support.")

# Academic hosts in countries that use .ac.<cc> (ac.uk, ac.jp, ...)
_ACADEMIC_MARKER = ".ac."

# Extracted text shorter than this is almost always a stub, a cookie
# wall or a landing page rather than real content
MIN_CONTENT_CHARS = 800

# Most sources any one domain may contribute to a whole profile, and to
# a single subtopic
MAX_PER_DOMAIN_PROFILE = 4
MAX_PER_DOMAIN_SUBTOPIC = 1


def domain_of(url: str) -> str:
    host = urlparse(url).netloc.lower()

    return host[4:] if host.startswith("www.") else host


def domain_weight(domain: str) -> float:
    for suffix, weight in _DOMAIN_WEIGHTS:
        if domain == suffix.lstrip(".") or domain.endswith(suffix):
            return weight

    if domain.startswith(_DOC_PREFIXES):
        return 1.2

    if _ACADEMIC_MARKER in f".{domain}":
        return 1.3

    if domain.endswith(".org"):
        return 1.05

    return 1.0


def _content_length(result: SearchResult) -> int:
    return len((result.raw_content or result.content or "").strip())


def quality_score(result: SearchResult) -> float:
    base = result.score if result.score is not None else 0.5

    return base * domain_weight(domain_of(result.url))


# Pick up to `limit` results from a pooled, possibly duplicated list.
# `known_urls` / `profile_domain_counts` describe what the profile
# already holds, so later subtopics and gap searches favour new sites.
def select_sources(
    results: list[SearchResult],
    *,
    limit: int,
    known_urls: set[str],
    profile_domain_counts: dict[str, int],
) -> list[SearchResult]:
    seen_urls: set[str] = set()
    candidates: list[SearchResult] = []

    for result in results:
        if result.url in seen_urls or result.url in known_urls:
            continue

        seen_urls.add(result.url)

        if _content_length(result) < MIN_CONTENT_CHARS:
            continue

        candidates.append(result)

    candidates.sort(key=quality_score, reverse=True)

    picked: list[SearchResult] = []
    subtopic_domains: dict[str, int] = {}

    # First pass enforces the per-domain caps; a second, relaxed pass
    # fills any remaining slots so a narrow topic dominated by one or
    # two good sites still gets enough sources
    for enforce_caps in (True, False):
        for result in candidates:
            if len(picked) >= limit:
                return picked

            if result in picked:
                continue

            domain = domain_of(result.url)

            if enforce_caps and (
                subtopic_domains.get(domain, 0) >= MAX_PER_DOMAIN_SUBTOPIC
                or profile_domain_counts.get(domain, 0) >= MAX_PER_DOMAIN_PROFILE
            ):
                continue

            picked.append(result)
            subtopic_domains[domain] = subtopic_domains.get(domain, 0) + 1

    return picked
