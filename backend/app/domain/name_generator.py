"""Random realistic names for a Document (ticket #494, D-55, FR-D18): the
closed list of cultures, how each one builds a first or a full name from the
open-source Faker library, the transliteration of Russian and Greek names into
Latin letters, and the per-user throttle. Nothing is stored and no third party
is called: Faker's data ships inside the backend."""

import random
import re
import time
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass
from enum import StrEnum
from functools import cache
from typing import Protocol

from faker import Faker

from app.domain import throttle
from app.domain.errors import DomainError

# Names in one batch (design decision 4).
NAMES_PER_BATCH = 6
# Draws allowed per batch before giving up on finding more distinct names, so
# a culture with a short list returns what it has instead of looping.
MAX_DRAWS = NAMES_PER_BATCH * 20
# Batches one user may ask for per `THROTTLE_WINDOW_SECONDS`, as for the
# image search (spec 29).
THROTTLE_LIMIT = 60
THROTTLE_WINDOW_SECONDS = 60.0


class NameGeneratorError(DomainError):
    """The names can't be generated: an unknown culture or the throttle. The
    key is safe to translate and show."""


class Gender(StrEnum):
    """Whose names to draw. `any` mixes female and male names (Decisions 3)."""

    ANY = "any"
    FEMALE = "female"
    MALE = "male"


class Latin(StrEnum):
    """How a culture written in another script gets Latin letters."""

    FAKER = "faker"  # Faker's own romanized names (Japanese, Chinese)
    RUSSIAN = "russian"  # our Cyrillic table
    GREEK = "greek"  # our Greek table


@dataclass(frozen=True)
class Culture:
    """One nationality of the picker. `family_first` and `separator` give the
    order a full name is written in that culture; `surnames` is 2 where a
    full name carries two (Spain, Mexico). `latin` is None for a culture
    already in Latin letters or shown only in its script (`original_only`)."""

    locale: str
    family_first: bool = False
    separator: str = " "
    surnames: int = 1
    latin: Latin | None = None
    original_only: bool = False

    @property
    def has_latin_option(self) -> bool:
        """Whether the picker offers "Latin letters / original script"."""
        return self.latin is not None

    @property
    def original_script_only(self) -> bool:
        """Whether names come only in a non-Latin script (Korean, Arabic)."""
        return self.original_only


# The closed list (Decisions 2), in the picker's order: the 13 cultures of
# the 12 UI languages, then the others. Ids are part of the API: the
# frontend's list (`frontend/src/lib/nameCultures.ts`) uses the same ones.
CULTURES: dict[str, Culture] = {
    "american": Culture("en_US"),
    "british": Culture("en_GB"),
    "italian": Culture("it_IT"),
    "german": Culture("de_DE"),
    "spanish": Culture("es_ES", surnames=2),
    "french": Culture("fr_FR"),
    "dutch": Culture("nl_NL"),
    "polish": Culture("pl_PL"),
    "portuguese": Culture("pt_PT"),
    "russian": Culture("ru_RU", latin=Latin.RUSSIAN),
    "japanese": Culture("ja_JP", family_first=True, latin=Latin.FAKER),
    "korean": Culture("ko_KR", family_first=True, separator="", original_only=True),
    "chinese": Culture("zh_CN", family_first=True, separator="", latin=Latin.FAKER),
    # Irish-language names (Ó Briain, Mac Conaonaigh): `en_IE` is mostly
    # the English lists again.
    "irish": Culture("ga_IE"),
    "swedish": Culture("sv_SE"),
    "norwegian": Culture("no_NO"),
    "danish": Culture("da_DK"),
    "finnish": Culture("fi_FI"),
    "czech": Culture("cs_CZ"),
    "hungarian": Culture("hu_HU", family_first=True),
    "greek": Culture("el_GR", latin=Latin.GREEK),
    "turkish": Culture("tr_TR"),
    "arabic": Culture("ar_AA", original_only=True),
    # Faker's Indian names, already in Latin letters (Decisions 2).
    "indian": Culture("en_IN"),
    "mexican": Culture("es_MX", surnames=2),
    "brazilian": Culture("pt_BR"),
}


class PersonNames(Protocol):
    """The part of a Faker instance this module draws from: its random
    source too, so a seeded instance gives a repeatable batch."""

    random: random.Random

    def first_name_female(self) -> str: ...  # noqa: D102
    def first_name_male(self) -> str: ...  # noqa: D102
    def last_name_female(self) -> str: ...  # noqa: D102
    def last_name_male(self) -> str: ...  # noqa: D102


@cache
def faker_for(locale: str) -> Faker:
    """The one Faker instance of a locale, built on first use and kept for
    the life of the process."""
    return Faker(locale)


_BRACKETS = re.compile(r"\s*\([^)]*\)")


def _clean(name: str) -> str:
    """A name as Faker gives it, without the variant some lists add in
    brackets (`ar_AA`: "عجرمة (العجارمة)") and with single spaces (`es_MX`
    has "Alta  Gracia")."""
    return " ".join(_BRACKETS.sub("", name).split())


def _draw(culture: Culture, female: bool, full: bool, latin: bool, faker: PersonNames) -> str:
    """One name of `culture`, female or male, in Latin letters when `latin`
    and the culture has them."""
    romanized = latin and culture.latin is Latin.FAKER
    if romanized:
        # Faker's romanized names are given name first ("Mai Sato").
        given = getattr(faker, f"first_romanized_name_{'female' if female else 'male'}", None)
        first = given() if callable(given) else faker.first_romanized_name()  # type: ignore[attr-defined]
        last = faker.last_romanized_name() if full else ""  # type: ignore[attr-defined]
        return f"{first} {last}".strip()
    first = faker.first_name_female() if female else faker.first_name_male()
    if not full:
        return _clean(first)
    surname = faker.last_name_female if female else faker.last_name_male
    family = " ".join(_clean(surname()) for _ in range(culture.surnames))
    parts = [family, _clean(first)] if culture.family_first else [_clean(first), family]
    return culture.separator.join(parts)


def generate(
    culture_id: str,
    gender: Gender,
    full: bool,
    latin: bool,
    count: int = NAMES_PER_BATCH,
    fakers: Callable[[str], PersonNames] = faker_for,
) -> list[str]:
    """Up to `count` distinct names of a culture, or `NameGeneratorError`
    for one outside the closed list (the route answers 422). `latin` only
    matters for the cultures with both scripts; `gender` `any` picks female
    or male for each name. Fewer than `count` only if the culture's lists run
    out of distinct names."""
    culture = CULTURES.get(culture_id)
    if culture is None:
        raise NameGeneratorError("errors.nameGenerator.unknownCulture")
    faker = fakers(culture.locale)
    names: list[str] = []
    for _ in range(MAX_DRAWS):
        female = faker.random.random() < 0.5 if gender is Gender.ANY else gender is Gender.FEMALE
        name = _draw(culture, female, full, latin, faker)
        if latin and culture.latin is Latin.RUSSIAN:
            name = transliterate_russian(name)
        elif latin and culture.latin is Latin.GREEK:
            name = transliterate_greek(name)
        if name not in names:
            names.append(name)
            if len(names) == count:
                break
    return names


# Cyrillic to Latin, a simplified BGN/PCGN table (Decisions 1). `е` is `ye`
# at the start of a word and after a vowel or a hard/soft sign.
_RUSSIAN = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "yo",
    "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "shch",
    "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
}  # fmt: skip
_RUSSIAN_VOWELS = set("аеёиоуыэюяъь")


def _cased(latin: str, upper: bool) -> str:
    """`latin` with its first letter capitalized when the source was."""
    return latin[:1].upper() + latin[1:] if upper and latin else latin


def transliterate_russian(text: str) -> str:
    """A Russian name in Latin letters ("Жанна" -> "Zhanna"). Characters
    outside the table (spaces, hyphens) pass through."""
    out: list[str] = []
    previous = ""
    for char in text:
        lower = char.lower()
        latin = _RUSSIAN.get(lower)
        if latin is None:
            out.append(char)
        else:
            if lower == "е" and (not previous.isalpha() or previous in _RUSSIAN_VOWELS):
                latin = "ye"
            out.append(_cased(latin, char != lower))
        previous = lower
    return "".join(out)


# Greek to Latin, after ELOT 743 as Greek passports use it (Decisions 2).
_GREEK = {
    "α": "a", "β": "v", "γ": "g", "δ": "d", "ε": "e", "ζ": "z", "η": "i",
    "θ": "th", "ι": "i", "κ": "k", "λ": "l", "μ": "m", "ν": "n", "ξ": "x",
    "ο": "o", "π": "p", "ρ": "r", "σ": "s", "ς": "s", "τ": "t", "υ": "y",
    "φ": "f", "χ": "ch", "ψ": "ps", "ω": "o",
}  # fmt: skip
_GREEK_PAIRS = {"ου": "ou", "ει": "ei", "οι": "oi", "αι": "ai", "γγ": "ng", "γξ": "nx", "γχ": "nch"}
# At the start of a word these read as one voiced consonant.
_GREEK_INITIAL = {"μπ": "b", "ντ": "d", "γκ": "g"}
# `αυ`/`ευ`/`ηυ` read `v` before a vowel or a voiced consonant, `f` before a
# voiceless one or at the end.
_GREEK_VOICELESS = set("θκξπστφχψ")
_DIALYTIKA = "\u0308"


def _greek_letters(text: str) -> list[tuple[str, bool, bool]]:
    """Each character of `text` as (lowercase base letter, was uppercase,
    had a dialytika), accents dropped."""
    letters: list[tuple[str, bool, bool]] = []
    for char in text:
        decomposed = unicodedata.normalize("NFD", char)
        base = decomposed[0]
        letters.append((base.lower(), base != base.lower(), _DIALYTIKA in decomposed))
    return letters


def transliterate_greek(text: str) -> str:
    """A Greek name in Latin letters ("Ειρήνη" -> "Eirini"). A dialytika
    splits a pair ("Αϊ" -> "Ai" read as two vowels); characters outside the
    table pass through."""
    letters = _greek_letters(text)
    out: list[str] = []
    i = 0
    while i < len(letters):
        base, upper, _ = letters[i]
        nxt = letters[i + 1] if i + 1 < len(letters) else None
        pair = base + nxt[0] if nxt else ""
        start = i == 0 or not letters[i - 1][0].isalpha()
        if nxt and not nxt[2]:
            if start and pair in _GREEK_INITIAL:
                out.append(_cased(_GREEK_INITIAL[pair], upper))
                i += 2
                continue
            if pair in _GREEK_PAIRS:
                out.append(_cased(_GREEK_PAIRS[pair], upper))
                i += 2
                continue
            if base in "αεη" and nxt[0] == "υ":
                after = letters[i + 2][0] if i + 2 < len(letters) else ""
                sound = "f" if not after.isalpha() or after in _GREEK_VOICELESS else "v"
                out.append(_cased(_GREEK[base] + sound, upper))
                i += 2
                continue
        latin = _GREEK.get(base)
        out.append(text[i] if latin is None else _cased(latin, upper))
        i += 1
    return "".join(out)


class Throttle(throttle.Throttle):
    """At most `limit` batches per `window` seconds for each user, refused
    with the generator's own message. The window is the shared one of spec 72
    (`app/domain/throttle.py`)."""

    def __init__(
        self,
        limit: int = THROTTLE_LIMIT,
        window: float = THROTTLE_WINDOW_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        super().__init__(limit, window, clock)

    def _refusal(self, retry_after: int) -> DomainError:
        return NameGeneratorError("errors.nameGenerator.throttled")
