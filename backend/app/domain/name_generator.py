"""Random realistic names for a Document (ticket #494, D-55, FR-D18): the
closed list of cultures (81 since ticket #496), how each one builds a first or
a full name from the open-source Faker library, the transliteration of
Cyrillic, Greek, Armenian, Georgian and Korean (#537) names into Latin
letters, and the per-user throttle. Nothing is stored and no third party
is called: Faker's data ships inside the backend."""

import random
import re
import time
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass, field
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

    FAKER = "faker"  # Faker's own romanized names (Japanese, Chinese, Taiwanese)
    LOCALE = "locale"  # another Faker locale already in Latin letters (Thai)
    RUSSIAN = "russian"  # our Cyrillic tables, one per language
    UKRAINIAN = "ukrainian"
    BULGARIAN = "bulgarian"
    MACEDONIAN = "macedonian"
    GREEK = "greek"  # our Greek table
    ARMENIAN = "armenian"
    GEORGIAN = "georgian"
    KOREAN = "korean"  # our surname list and syllable table (#537)


@dataclass(frozen=True)
class Culture:
    """One nationality of the picker. `family_first` and `separator` give the
    order a full name is written in that culture; `surnames` is 2 where a
    full name carries two (Spain, Mexico). `latin` is None for a culture
    already in Latin letters or shown only in its script (`original_only`);
    `latin_locale` is the Faker locale of the Latin names when `latin` is
    `LOCALE`. `recase` capitalizes each part of a hyphenated name (Faker's
    Bulgarian list has "Божидара-силвестра", "ЛЕА-МАРИЯ"). `lithuanian` marks
    the one locale whose first names aren't split by gender and whose
    surnames are only the male forms (see `_lithuanian_first`)."""

    locale: str
    family_first: bool = False
    separator: str = " "
    surnames: int = 1
    latin: Latin | None = None
    original_only: bool = False
    latin_locale: str | None = None
    recase: bool = False
    lithuanian: bool = False

    @property
    def has_latin_option(self) -> bool:
        """Whether the picker offers "Latin letters / original script"."""
        return self.latin is not None

    @property
    def original_script_only(self) -> bool:
        """Whether names come only in a non-Latin script (Arabic, Hindi)."""
        return self.original_only


# The closed list (Decisions 2 of #494, then #496): the 13 cultures of the 12
# UI languages, the other 13 of #494, then the 55 of #496 by area
# (Pakistani `en_PK` left out: Faker's list holds only boys' names). Thai in
# Latin letters (`en_TH`) has one list for both genders: gender is ignored. Ids are
# part of the API: the frontend's list (`frontend/src/lib/nameCultures.ts`)
# uses the same ones and groups them by area.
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
    "korean": Culture("ko_KR", family_first=True, separator="", latin=Latin.KOREAN),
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
    # Ticket #496. Europe.
    "austrian": Culture("de_AT"),
    "swiss_german": Culture("de_CH"),
    "liechtensteiner": Culture("de_LI"),
    "luxembourgish": Culture("de_LU"),
    "belgian_french": Culture("fr_BE"),
    "swiss_french": Culture("fr_CH"),
    "flemish": Culture("nl_BE"),
    "irish_english": Culture("en_IE"),
    "catalan": Culture("es_CA", surnames=2),
    # Patronymics: Faker's female surnames end in -dóttir, the male in -son.
    "icelandic": Culture("is_IS"),
    "estonian": Culture("et_EE"),
    "latvian": Culture("lv_LV"),
    "lithuanian": Culture("lt_LT", lithuanian=True),
    "slovak": Culture("sk_SK"),
    "slovenian": Culture("sl_SI"),
    "croatian": Culture("hr_HR"),
    "romanian": Culture("ro_RO"),
    "bulgarian": Culture("bg_BG", latin=Latin.BULGARIAN, recase=True),
    "macedonian": Culture("mk_MK", latin=Latin.MACEDONIAN),
    "ukrainian": Culture("uk_UA", latin=Latin.UKRAINIAN),
    # Caucasus and Central Asia.
    "armenian": Culture("hy_AM", latin=Latin.ARMENIAN),
    "georgian": Culture("ka_GE", latin=Latin.GEORGIAN),
    "azerbaijani": Culture("az_AZ"),
    "uzbek": Culture("uz_UZ"),
    # Middle East and North Africa.
    "algerian_arabic": Culture("ar_DZ", original_only=True),
    "algerian_french": Culture("fr_DZ"),
    "palestinian": Culture("ar_PS", original_only=True),
    "saudi": Culture("ar_SA", original_only=True),
    "persian": Culture("fa_IR", original_only=True),
    "israeli": Culture("he_IL", original_only=True),
    # South Asia.
    "hindi": Culture("hi_IN", original_only=True),
    "marathi": Culture("mr_IN", original_only=True),
    "gujarati": Culture("gu_IN", original_only=True),
    "odia": Culture("or_IN", original_only=True),
    "tamil": Culture("ta_IN", original_only=True),
    "nepali": Culture("ne_NP", original_only=True),
    "sinhalese": Culture("si_LK", original_only=True),
    "bangladeshi": Culture("bn_BD", original_only=True),
    # East and Southeast Asia.
    "taiwanese": Culture("zh_TW", family_first=True, separator="", latin=Latin.FAKER),
    "thai": Culture("th_TH", latin=Latin.LOCALE, latin_locale="en_TH"),
    "vietnamese": Culture("vi_VN", family_first=True),
    "indonesian": Culture("id_ID"),
    # Sub-Saharan Africa.
    "kenyan": Culture("en_KE"),
    "nigerian": Culture("en_NG"),
    "hausa": Culture("ha_NG"),
    "igbo": Culture("ig_NG"),
    "yoruba": Culture("yo_NG"),
    "ghanaian": Culture("tw_GH"),
    "swahili": Culture("sw"),
    "zulu": Culture("zu_ZA"),
    # Americas and Oceania.
    "canadian_french": Culture("fr_CA"),
    "argentinian": Culture("es_AR"),
    "chilean": Culture("es_CL", surnames=2),
    "colombian": Culture("es_CO", surnames=2),
    "new_zealander": Culture("en_NZ"),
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


def _clean(name: str, recase: bool = False) -> str:
    """A name as Faker gives it, without the variant some lists add in
    brackets (`ar_AA`: "عجرمة (العجارمة)") and with single spaces (`es_MX`
    has "Alta  Gracia"). A name that is only brackets (`ne_NP`: "(अमात्य)")
    keeps what is inside. A comma is an index form: a particle after it goes
    back in front (`nl_NL`: "Werl-Arnsberg, van" -> "van Werl-Arnsberg"),
    anything else after it is dropped (`ta_IN`: "அகுல்,", "ஆதர்ஷ்,ஆதேஷ்").
    `recase` writes each hyphenated part capitalized."""
    stripped = _BRACKETS.sub("", name)
    if not stripped.strip():
        stripped = name.replace("(", " ").replace(")", " ")
    head, comma, tail = stripped.partition(",")
    if comma:
        tail = tail.strip()
        stripped = f"{tail} {head}" if tail.islower() else head
    cleaned = " ".join(stripped.split())
    if recase:
        cleaned = " ".join(
            "-".join(part[:1].upper() + part[1:].lower() for part in word.split("-"))
            for word in cleaned.split(" ")
        )
    return cleaned


# Words some Faker lists carry as a name that are titles (Thai "นาย" Mr,
# Nepali "डा." Dr, "श्रीमती" Mrs): a name holding one of the locale's
# prefixes, or of these, is drawn again (#496 AC8). Not titles: Vietnamese
# "Anh" is also a common given name, French "Le", "de", "du" are particles.
_EXTRA_HONORIFICS = frozenset({"डा."})
_NOT_HONORIFICS = frozenset({"Anh", "Le", "de", "du"})


@cache
def honorifics(locale: str) -> frozenset[str]:
    """The titles of a locale that may never appear in a generated name:
    Faker's prefixes for it ("Ông", "пан", "Dr.") and `_EXTRA_HONORIFICS`."""
    person = faker_for(locale).provider("faker.providers.person")
    titles: set[str] = set(_EXTRA_HONORIFICS)
    for attribute in ("prefixes", "prefixes_female", "prefixes_male"):
        titles.update(getattr(person, attribute, ()))
    return frozenset(titles - _NOT_HONORIFICS)


def _acceptable(name: str, culture: Culture, titles: frozenset[str]) -> bool:
    """Whether a drawn name may be shown: no title among its words, and no
    Latin letter in a culture written only in its own script (`ta_IN` has
    "வருண்குமாH")."""
    if any(word in titles for word in name.split()):
        return False
    return not (culture.original_only and re.search(r"[A-Za-z]", name))


# A Greek letter Faker's Twi list has in place of the Latin open e ("Akyerεko").
_LOOKALIKES = str.maketrans({"ε": "ɛ"})


@cache
def _person_list(locale: str, attribute: str) -> tuple[str, ...]:
    """One of Faker's name lists of a locale, as it ships."""
    return tuple(getattr(faker_for(locale).provider("faker.providers.person"), attribute))


@cache
def _lithuanian_first_names(female: bool) -> tuple[str, ...]:
    """Faker's `lt_LT` first names of one gender, split once: the list is one
    for both, and in Lithuanian female names end in -a or -ė, male ones in -s."""
    names = _person_list("lt_LT", "first_names")
    return tuple(n for n in names if n.endswith(("a", "ė")) == female)


def _lithuanian_first(faker: PersonNames, female: bool) -> str:
    """A Lithuanian first name of the gender."""
    return faker.random.choice(_lithuanian_first_names(female))


# Male surname ending -> (maiden form, married form) of the female surname,
# longest ending first: Kazlauskas -> Kazlauskaitė / Kazlauskienė, Pocius ->
# Pociūtė / Pocienė, Kairys -> Kairytė / Kairienė, Nausėda -> Nausėdaitė.
_LITHUANIAN_FEMALE = (
    ("ius", "iūtė", "ienė"),
    ("as", "aitė", "ienė"),
    ("is", "ytė", "ienė"),
    ("ys", "ytė", "ienė"),
    ("us", "utė", "ienė"),
    ("a", "aitė", "ienė"),
)


def lithuanian_female_surname(male: str, married: bool) -> str:
    """The female form of a Lithuanian surname, as a daughter's (maiden)
    or a wife's (married) name; one with another ending is kept."""
    for ending, maiden, wife in _LITHUANIAN_FEMALE:
        if male.endswith(ending):
            return male[: -len(ending)] + (wife if married else maiden)
    return male


def _draw(
    culture: Culture, female: bool, full: bool, latin: bool, faker: PersonNames
) -> str | None:
    """One name of `culture`, female or male, in Latin letters when `latin`
    and the culture has them; None for a full name whose first name is also
    its surname (Vietnamese "Hoàng Hoàng"), to draw again."""
    korean = latin and culture.latin is Latin.KOREAN
    if latin and culture.latin is Latin.FAKER:
        # The family name first, as in the original script ("Sato Mai", #496
        # AC11). `zh_TW` writes them in capitals ("CHEN MEI-LING"): written
        # as in prose, "Chen Mei-ling".
        given = getattr(faker, f"first_romanized_name_{'female' if female else 'male'}", None)
        first: str = given() if callable(given) else faker.first_romanized_name()  # type: ignore[attr-defined]
        if not full:
            return first.capitalize()
        last: str = faker.last_romanized_name()  # type: ignore[attr-defined]
        parts = [last, first] if culture.family_first else [first, last]
        return " ".join(part.capitalize() for part in parts)
    if culture.lithuanian:
        first = _lithuanian_first(faker, female)
    else:
        first = faker.first_name_female() if female else faker.first_name_male()
    first = _clean(first, culture.recase)
    if not full:
        return romanize_korean_given_name(first) if korean else first
    if culture.lithuanian:
        male = faker.last_name_male()
        married = faker.random.random() < 0.5
        surnames = [lithuanian_female_surname(male, married) if female else male]
    else:
        surname = faker.last_name_female if female else faker.last_name_male
        surnames = [surname() for _ in range(culture.surnames)]
    cleaned = [_clean(name, culture.recase) for name in surnames]
    if first in cleaned:
        return None
    if korean:
        # The two parts are romanized apart, with a space the Hangul form
        # doesn't have: "김민준" is "Kim Min-jun" (#537).
        family = " ".join(romanize_korean_surname(name) for name in cleaned)
        return f"{family} {romanize_korean_given_name(first)}"
    family = " ".join(cleaned)
    parts = [family, first] if culture.family_first else [first, family]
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
    locale = culture.locale
    if latin and culture.latin is Latin.LOCALE and culture.latin_locale:
        locale = culture.latin_locale
    faker = fakers(locale)
    convert = TRANSLITERATIONS.get(culture.latin) if latin and culture.latin else None
    titles = honorifics(locale)
    names: list[str] = []
    for _ in range(MAX_DRAWS):
        female = faker.random.random() < 0.5 if gender is Gender.ANY else gender is Gender.FEMALE
        name = _draw(culture, female, full, latin, faker)
        if name is None or not _acceptable(name, culture, titles):
            continue
        if convert:
            name = convert(name)
        elif culture.latin is None and not culture.original_only:
            name = name.translate(_LOOKALIKES)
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


@dataclass(frozen=True)
class _Scheme:
    """A letter-by-letter transliteration: `letters` for each lowercase
    letter; `initial` where a letter reads otherwise at the start of a word;
    `after_vowel` after one of `vowels`; `pairs` for two letters read as one
    sound; `final_pairs` for two letters at the end of a word. `capitalize`
    writes each word capitalized, for a script with no capitals (Georgian)."""

    letters: dict[str, str]
    initial: dict[str, str] = field(default_factory=dict)
    after_vowel: dict[str, str] = field(default_factory=dict)
    vowels: frozenset[str] = frozenset()
    pairs: dict[str, str] = field(default_factory=dict)
    final_pairs: dict[str, str] = field(default_factory=dict)
    capitalize: bool = False


# An apostrophe inside a word (Ukrainian "Демʼян") isn't written in Latin
# letters and doesn't start a new word.
_APOSTROPHES = "'’ʼ"


def _transliterate(text: str, scheme: _Scheme) -> str:
    """`text` in Latin letters after `scheme`; characters outside it
    (spaces, hyphens) pass through."""
    lower = [char.lower() for char in text]
    out: list[str] = []
    i = 0
    while i < len(text):
        previous = lower[i - 1] if i else ""
        start = i == 0 or (not previous.isalpha() and previous not in _APOSTROPHES)
        upper = text[i] != lower[i] or (scheme.capitalize and start)
        pair = lower[i] + lower[i + 1] if i + 1 < len(text) else ""
        ends = i + 2 >= len(text) or not lower[i + 2].isalpha()
        if pair and ends and pair in scheme.final_pairs:
            out.append(_cased(scheme.final_pairs[pair], upper))
            i += 2
            continue
        if pair in scheme.pairs:
            out.append(_cased(scheme.pairs[pair], upper))
            i += 2
            continue
        if start and lower[i] in scheme.initial:
            latin: str | None = scheme.initial[lower[i]]
        elif previous in scheme.vowels and lower[i] in scheme.after_vowel:
            latin = scheme.after_vowel[lower[i]]
        else:
            latin = scheme.letters.get(lower[i])
        out.append(text[i] if latin is None else _cased(latin, upper))
        i += 1
    return "".join(out)


_NO_APOSTROPHE = dict.fromkeys(_APOSTROPHES, "")

# Ukrainian, the national system of 2010 (Cabinet of Ministers resolution
# 55), as Ukrainian passports use it: є ї й ю я are ye yi y yu ya at the
# start of a word and ie i i iu ia elsewhere; зг is zgh.
UKRAINIAN = _Scheme(
    letters={
        **_RUSSIAN, **_NO_APOSTROPHE,
        "г": "h", "ґ": "g", "е": "e", "є": "ie", "и": "y", "і": "i", "ї": "i",
        "й": "i", "ю": "iu", "я": "ia", "ь": "",
    },
    initial={"є": "ye", "ї": "yi", "й": "y", "ю": "yu", "я": "ya"},
    pairs={"зг": "zgh"},
)  # fmt: skip

# Bulgarian, the Streamlined System of the Transliteration Act (2009): щ is
# sht, ъ is a, and -ия at the end of a word is -ia ("София" -> "Sofia").
BULGARIAN = _Scheme(
    letters={**_RUSSIAN, "е": "e", "х": "h", "щ": "sht", "ъ": "a", "ь": "y"},
    final_pairs={"ия": "ia"},
)

# Macedonian, the government's romanization (2008) as passports use it, the
# Russian table with ѓ gj, ѕ dz, ј j, љ lj, њ nj, ќ kj, џ dj, ц c, х h.
MACEDONIAN = _Scheme(
    letters={
        **_RUSSIAN, "е": "e", "ѓ": "gj", "ѕ": "dz", "ј": "j", "љ": "lj", "њ": "nj",
        "ќ": "kj", "џ": "dj", "ц": "c", "х": "h",
    },
)  # fmt: skip

# Eastern Armenian, BGN/PCGN (1981) without the apostrophes of the
# aspirated letters, as Armenian passports write names: ե is ye and ո vo at
# the start of a word, ու is u, և is yev / ev.
ARMENIAN = _Scheme(
    letters={
        "ա": "a", "բ": "b", "գ": "g", "դ": "d", "ե": "e", "զ": "z", "է": "e",
        "ը": "y", "թ": "t", "ժ": "zh", "ի": "i", "լ": "l", "խ": "kh", "ծ": "ts",
        "կ": "k", "հ": "h", "ձ": "dz", "ղ": "gh", "ճ": "ch", "մ": "m", "յ": "y",
        "ն": "n", "շ": "sh", "ո": "o", "չ": "ch", "պ": "p", "ջ": "j", "ռ": "r",
        "ս": "s", "վ": "v", "տ": "t", "ր": "r", "ց": "ts", "ւ": "v", "փ": "p",
        "ք": "k", "օ": "o", "ֆ": "f", "և": "ev",
    },
    initial={"ե": "ye", "ո": "vo", "և": "yev"},
    after_vowel={"ե": "ye"},
    vowels=frozenset("աեէըիոօւ"),
    pairs={"ու": "u"},
)  # fmt: skip

# Georgian, the national system (2002) without the optional apostrophes of
# the ejectives, as Georgian passports write names.
GEORGIAN = _Scheme(
    letters={
        "ა": "a", "ბ": "b", "გ": "g", "დ": "d", "ე": "e", "ვ": "v", "ზ": "z",
        "თ": "t", "ი": "i", "კ": "k", "ლ": "l", "მ": "m", "ნ": "n", "ო": "o",
        "პ": "p", "ჟ": "zh", "რ": "r", "ს": "s", "ტ": "t", "უ": "u", "ფ": "p",
        "ქ": "k", "ღ": "gh", "ყ": "q", "შ": "sh", "ჩ": "ch", "ც": "ts", "ძ": "dz",
        "წ": "ts", "ჭ": "ch", "ხ": "kh", "ჯ": "j", "ჰ": "h",
    },
    capitalize=True,
)  # fmt: skip


def transliterate_ukrainian(text: str) -> str:
    """A Ukrainian name in Latin letters ("Юрій Гоща" -> "Yurii Hoshcha")."""
    return _transliterate(text, UKRAINIAN)


def transliterate_bulgarian(text: str) -> str:
    """A Bulgarian name in Latin letters ("Юлия Щерева" -> "Yulia Shtereva")."""
    return _transliterate(text, BULGARIAN)


def transliterate_macedonian(text: str) -> str:
    """A Macedonian name in Latin letters ("Ѓорѓе" -> "Gjorgje")."""
    return _transliterate(text, MACEDONIAN)


def transliterate_armenian(text: str) -> str:
    """An Armenian name in Latin letters ("Հովհաննես" -> "Hovhannes")."""
    return _transliterate(text, ARMENIAN)


def transliterate_georgian(text: str) -> str:
    """A Georgian name in Latin letters ("ნესტან" -> "Nestan")."""
    return _transliterate(text, GEORGIAN)


# Korean (#537). A Hangul syllable is one code point built from an initial
# consonant, a vowel and an optional final consonant: its offset from "가" is
# (initial * 21 + vowel) * 28 + final, so the three parts come by arithmetic.
# The tables are the Revised Romanization of Korean (South Korea's official
# system, 2000), in the order Unicode lists the parts. As the system
# prescribes for personal names, each syllable is romanized on its own: sound
# changes between syllables are not written ("석민" is "Seok-min").
_HANGUL_FIRST = ord("가")
_HANGUL_LAST = ord("힣")
_KOREAN_INITIALS = (
    "g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj",
    "ch", "k", "t", "p", "h",
)  # fmt: skip
_KOREAN_VOWELS = (
    "a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe",
    "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i",
)  # fmt: skip
# A final consonant as it sounds at the end of a syllable (ㅅ, ㅈ, ㅊ, ㅌ, ㅎ are
# "t"; of two consonants, the one that is pronounced).
_KOREAN_FINALS = (
    "", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "l", "l", "l", "p",
    "l", "m", "p", "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t",
)  # fmt: skip

# Surnames as Koreans most often write them abroad, not as the Revised
# Romanization would ("Gim", "I", "Bak"): every surname of Faker's `ko_KR`
# list (a test keeps the two in step). 정 is "Jung" (Decisions 2 of #537).
KOREAN_SURNAMES = {
    "김": "Kim", "이": "Lee", "박": "Park", "정": "Jung", "최": "Choi", "조": "Cho",
    "강": "Kang", "윤": "Yoon", "장": "Jang", "임": "Lim", "한": "Han", "오": "Oh",
    "서": "Seo", "신": "Shin", "권": "Kwon", "황": "Hwang", "안": "Ahn", "송": "Song",
    "류": "Ryu", "전": "Jeon", "홍": "Hong", "고": "Ko", "문": "Moon", "양": "Yang",
    "손": "Son", "배": "Bae", "백": "Baek", "허": "Heo", "유": "Yoo", "남": "Nam",
    "심": "Shim", "노": "Noh", "하": "Ha", "곽": "Kwak", "성": "Sung", "차": "Cha",
    "주": "Joo", "우": "Woo", "구": "Koo", "나": "Na", "민": "Min", "진": "Jin",
    "지": "Ji", "엄": "Um",
}  # fmt: skip


def _romanize_hangul_syllable(char: str) -> str:
    """One Hangul syllable in small Latin letters ("현" -> "hyeon"); any
    other character as it is."""
    if not _HANGUL_FIRST <= ord(char) <= _HANGUL_LAST:
        return char
    rest, final = divmod(ord(char) - _HANGUL_FIRST, len(_KOREAN_FINALS))
    initial, vowel = divmod(rest, len(_KOREAN_VOWELS))
    return _KOREAN_INITIALS[initial] + _KOREAN_VOWELS[vowel] + _KOREAN_FINALS[final]


def romanize_korean_given_name(text: str) -> str:
    """A Korean given name in Latin letters, a hyphen between its syllables
    and one capital ("민준" -> "Min-jun", "준" -> "Jun")."""
    return "-".join(_romanize_hangul_syllable(char) for char in text).capitalize()


def romanize_korean_surname(text: str) -> str:
    """A Korean surname in its common spelling ("김" -> "Kim"); one outside
    `KOREAN_SURNAMES` in the Revised Romanization, as one word ("제갈" ->
    "Jegal")."""
    common = KOREAN_SURNAMES.get(text)
    if common is not None:
        return common
    return "".join(_romanize_hangul_syllable(char) for char in text).capitalize()


# How each culture with our own table gets Latin letters. Korean isn't here:
# its surname and given name are romanized apart, in `_draw`.
TRANSLITERATIONS: dict[Latin, Callable[[str], str]] = {
    Latin.RUSSIAN: transliterate_russian,
    Latin.UKRAINIAN: transliterate_ukrainian,
    Latin.BULGARIAN: transliterate_bulgarian,
    Latin.MACEDONIAN: transliterate_macedonian,
    Latin.GREEK: transliterate_greek,
    Latin.ARMENIAN: transliterate_armenian,
    Latin.GEORGIAN: transliterate_georgian,
}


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
