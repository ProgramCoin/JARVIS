# Small shared helper for parsing JSON arrays out of LLM completions.
# Local models sometimes wrap JSON in a markdown code fence, add stray
# text around it, or — for long arrays — get cut off mid-object by the
# response's max_tokens limit. This tolerates all three rather than
# failing outright or showing raw truncated JSON to the user.

import json


def parse_json_array(raw: str) -> list:
    text = raw.strip()

    if text.startswith("```"):
        text = text.strip("`")

        if text.startswith("json"):
            text = text[4:]

        text = text.strip()

    # Fast path: the whole response parses cleanly as a JSON array
    try:
        parsed = json.loads(text)

        if isinstance(parsed, list):
            return parsed
    except json.JSONDecodeError:
        pass

    start = text.find("[")

    if start == -1:
        return []

    end = text.rfind("]")

    # Try the widest [...] slice next
    if end != -1 and end > start:
        try:
            parsed = json.loads(text[start : end + 1])

            if isinstance(parsed, list):
                return parsed
        except json.JSONDecodeError:
            pass

    # Truncated mid-array (e.g. cut off by max_tokens): recover whatever
    # complete top-level {...} objects appear before the cutoff, rather
    # than discarding the whole response or showing raw JSON to the user.
    return _extract_complete_objects(text[start + 1 :])


# Scan for balanced top-level {...} objects, tracking string state so
# braces inside string values don't confuse the depth count. An object
# left open at the end of the text (the truncated tail) is silently
# dropped rather than included incomplete.
def _extract_complete_objects(text: str) -> list:
    objects: list = []

    depth = 0
    in_string = False
    escape_next = False
    object_start: int | None = None

    for index, char in enumerate(text):
        if in_string:
            if escape_next:
                escape_next = False
            elif char == "\\":
                escape_next = True
            elif char == '"':
                in_string = False

            continue

        if char == '"':
            in_string = True
        elif char == "{":
            if depth == 0:
                object_start = index

            depth += 1
        elif char == "}":
            depth -= 1

            if depth == 0 and object_start is not None:
                candidate = text[object_start : index + 1]

                try:
                    objects.append(json.loads(candidate))
                except json.JSONDecodeError:
                    pass

                object_start = None

    return objects
