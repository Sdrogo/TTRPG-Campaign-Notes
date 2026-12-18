"""The one way the backend orders names (#473), matching the screen's
`compareNames`: case ignored, numbers in reading order."""

import re

_NUMBER_RUNS = re.compile(r"(\d+)")


def natural_key(name: str) -> tuple[str | int, ...]:
    """`name` for ordering: text runs casefolded, digit runs as numbers, so
    "Capitolo 2" comes before "Capitolo 10" and "Capitolo 02" equals
    "Capitolo 2" (ties fall to the caller's next key). Text and number runs
    alternate from a text run, so any two keys compare."""
    parts = _NUMBER_RUNS.split(name.casefold())
    return tuple(int(part) if index % 2 else part for index, part in enumerate(parts))
