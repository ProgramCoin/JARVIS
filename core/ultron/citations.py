# Source-citation markers ([n], where n is a source's per-profile
# number) as written by the LLM into findings and curriculum text.

# Standard library imports
import re


_CITATION_GROUP = re.compile(r"\[(\d+(?:\s*[,;]\s*\d+)*)\]")
_CITATION = re.compile(r"\[(\d+)\]")


# Normalize "[3, 5]" to "[3][5]" and drop citation numbers that don't
# belong to this profile, so every [n] the UI renders resolves to a source
def clean_citations(text: str, valid_numbers: set[int]) -> str:
    def replace(match: re.Match) -> str:
        numbers = [int(n) for n in re.split(r"\s*[,;]\s*", match.group(1))]

        return "".join(f"[{n}]" for n in numbers if n in valid_numbers)

    cleaned = _CITATION_GROUP.sub(replace, text)

    # Tidy the space a dropped citation can leave before punctuation
    return re.sub(r"[ \t]+([.,;:])", r"\1", cleaned)


# Distinct citation numbers in order of first appearance
def cited_numbers(*texts: str) -> list[int]:
    numbers: list[int] = []

    for text in texts:
        for match in _CITATION.findall(text):
            number = int(match)

            if number not in numbers:
                numbers.append(number)

    return numbers
