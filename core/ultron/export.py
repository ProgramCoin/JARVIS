# Profile export: the whole profile — subtopic write-ups, curriculum
# (with quizzes and glossary) and numbered sources — as Markdown, or as a
# self-contained printable HTML page (Print → Save as PDF in the browser).
# Read-only, no LLM calls.

# Standard library imports
import asyncio
import html
import re
from datetime import datetime, timezone


# Ultron internals
from . import storage
from .curriculum import parse_stored_curriculum
from .errors import ProfileNotFoundError


async def _load(profile_id: str) -> dict:
    profile = await asyncio.to_thread(storage.get_profile, profile_id)

    if profile is None:
        raise ProfileNotFoundError(f"Profile {profile_id} was not found.")

    subtopics = await asyncio.to_thread(storage.list_subtopics, profile_id)
    sources = await asyncio.to_thread(storage.list_sources, profile_id)
    curriculum_row = await asyncio.to_thread(storage.get_curriculum, profile_id)

    modules, glossary = (
        parse_stored_curriculum(curriculum_row["content_json"])
        if curriculum_row
        else ([], [])
    )

    return {
        "profile": profile,
        "subtopics": [s for s in subtopics if s.get("finding")],
        "sources": sources,
        "modules": modules,
        "glossary": glossary,
    }


def _stamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


# --- Markdown ---------------------------------------------------------

async def export_markdown(profile_id: str) -> str:
    data = await _load(profile_id)
    profile = data["profile"]
    lines: list[str] = [
        f"# {profile['subject']}",
        "",
        f"*Goal:* {profile['goal']}  ",
        f"*Depth:* {profile['depth']} · *Sources:* {len(data['sources'])} · "
        f"*Exported:* {_stamp()}",
        "",
        "Numbers in square brackets, like [3], refer to the numbered "
        "sources at the end.",
        "",
    ]

    if data["subtopics"]:
        lines += ["## Research", ""]

        for subtopic in data["subtopics"]:
            lines += [
                f"### {subtopic['ordinal'] + 1:02d}. {subtopic['title']}",
                "",
                subtopic["finding"].strip(),
                "",
            ]

    if data["modules"]:
        lines += ["## Curriculum", ""]

        for index, module in enumerate(data["modules"], start=1):
            lines += [f"### Module {index}: {module['title']}", ""]

            if module.get("objective"):
                lines += [f"**Objective:** {module['objective']}", ""]

            lines += [module.get("summary", ""), ""]
            lines += [f"- {point}" for point in module.get("keyPoints", [])]
            lines.append("")

            if module.get("quiz"):
                lines += ["**Check your understanding**", ""]

                for number, item in enumerate(module["quiz"], start=1):
                    lines += [
                        f"{number}. {item['question']}",
                        f"   - *Answer:* {item['answer']}",
                    ]

                lines.append("")

    if data["glossary"]:
        lines += ["## Glossary", ""]
        lines += [
            f"- **{entry['term']}** — {entry['definition']}"
            for entry in data["glossary"]
        ]
        lines.append("")

    lines += ["## Sources", ""]
    lines += [
        f"{source['number']}. [{source['title']}]({source['url']}) — {source['domain']}"
        for source in data["sources"]
    ]
    lines.append("")

    return "\n".join(lines)


# --- printable HTML -------------------------------------------------------

_CITATION = re.compile(r"\[(\d+)\]")


def _cited_html(text: str) -> str:
    escaped = html.escape(text)

    return _CITATION.sub(r'<a class="cite" href="#source-\1">[\1]</a>', escaped)


def _paragraphs(text: str) -> str:
    return "".join(
        f"<p>{_cited_html(paragraph.strip())}</p>"
        for paragraph in re.split(r"\n\s*\n", text)
        if paragraph.strip()
    )


_PRINT_CSS = """
body { font: 11pt/1.55 Georgia, 'Times New Roman', serif; color: #1c1f22;
       max-width: 780px; margin: 32px auto; padding: 0 20px; }
h1 { font: 700 24pt 'Segoe UI', Arial, sans-serif; margin: 0 0 4px; }
h2 { font: 700 15pt 'Segoe UI', Arial, sans-serif; margin: 28px 0 8px;
     padding-bottom: 4px; border-bottom: 2px solid #ff8c09; }
h3 { font: 600 12pt 'Segoe UI', Arial, sans-serif; margin: 18px 0 6px; }
.meta { color: #5b6268; font: 9.5pt 'Segoe UI', Arial, sans-serif; }
.cite { color: #b35f00; text-decoration: none; font-size: 0.85em; }
.quiz { background: #f4f5f7; padding: 8px 12px; border-left: 3px solid #ff8c09; }
.quiz p { margin: 4px 0; }
ol.sources li { margin-bottom: 4px; word-break: break-word; }
@media print { body { margin: 0; } a { color: inherit; } }
"""


async def export_html(profile_id: str) -> str:
    data = await _load(profile_id)
    profile = data["profile"]
    title = html.escape(profile["subject"])
    parts: list[str] = [
        "<!doctype html><html lang='en'><head><meta charset='utf-8'>",
        f"<title>{title} — Ultron research</title>",
        f"<style>{_PRINT_CSS}</style></head><body>",
        f"<h1>{title}</h1>",
        f"<p class='meta'>Goal: {html.escape(profile['goal'])}<br>"
        f"Depth: {html.escape(profile['depth'])} · Sources: {len(data['sources'])}"
        f" · Exported {_stamp()}</p>",
    ]

    if data["subtopics"]:
        parts.append("<h2>Research</h2>")

        for subtopic in data["subtopics"]:
            parts.append(
                f"<h3>{subtopic['ordinal'] + 1:02d}. {html.escape(subtopic['title'])}</h3>"
                f"{_paragraphs(subtopic['finding'])}",
            )

    if data["modules"]:
        parts.append("<h2>Curriculum</h2>")

        for index, module in enumerate(data["modules"], start=1):
            parts.append(f"<h3>Module {index}: {html.escape(module['title'])}</h3>")

            if module.get("objective"):
                parts.append(
                    f"<p><strong>Objective:</strong> {html.escape(module['objective'])}</p>",
                )

            parts.append(f"<p>{_cited_html(module.get('summary', ''))}</p>")
            parts.append(
                "<ul>"
                + "".join(
                    f"<li>{_cited_html(point)}</li>"
                    for point in module.get("keyPoints", [])
                )
                + "</ul>",
            )

            if module.get("quiz"):
                parts.append(
                    "<div class='quiz'><p><strong>Check your understanding</strong></p>"
                    + "".join(
                        f"<p>{number}. {html.escape(item['question'])}<br>"
                        f"<em>Answer:</em> {_cited_html(item['answer'])}</p>"
                        for number, item in enumerate(module["quiz"], start=1)
                    )
                    + "</div>",
                )

    if data["glossary"]:
        parts.append(
            "<h2>Glossary</h2><dl>"
            + "".join(
                f"<dt><strong>{html.escape(entry['term'])}</strong></dt>"
                f"<dd>{html.escape(entry['definition'])}</dd>"
                for entry in data["glossary"]
            )
            + "</dl>",
        )

    parts.append(
        "<h2>Sources</h2><ol class='sources'>"
        + "".join(
            f"<li id='source-{source['number']}' value='{source['number']}'>"
            f"<a href='{html.escape(source['url'])}'>{html.escape(source['title'])}</a>"
            f" — {html.escape(source['domain'])}</li>"
            for source in data["sources"]
        )
        + "</ol>",
    )

    # Opens the browser's print dialog (Save as PDF) once loaded
    parts.append("<script>window.addEventListener('load', () => window.print());</script>")
    parts.append("</body></html>")

    return "".join(parts)
