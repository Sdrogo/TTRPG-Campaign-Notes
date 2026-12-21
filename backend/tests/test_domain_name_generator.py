import random
from collections.abc import Callable

import pytest
from faker import Faker

from app.domain import name_generator
from app.domain.name_generator import (
    CULTURES,
    NAMES_PER_BATCH,
    THROTTLE_LIMIT,
    Gender,
    NameGeneratorError,
    Throttle,
    generate,
    transliterate_greek,
    transliterate_russian,
)


def _seeded(seed: int = 7) -> Callable[[str], Faker]:
    """A fresh, seeded Faker per locale, so a test doesn't depend on the
    shared instances' state."""
    cache: dict[str, Faker] = {}

    def make(locale: str) -> Faker:
        if locale not in cache:
            cache[locale] = Faker(locale)
            cache[locale].seed_instance(seed)
        return cache[locale]

    return make


def _person(locale: str) -> object:
    return Faker(locale).provider("faker.providers.person")


def _list(locale: str, attribute: str) -> set[str]:
    return set(getattr(_person(locale), attribute))


# The launch list (Decisions 2): the 13 cultures of the 12 UI languages, then
# the others. Ids are part of the API: the frontend keeps the same list.
EXPECTED_IDS = [
    "american",
    "british",
    "italian",
    "german",
    "spanish",
    "french",
    "dutch",
    "polish",
    "portuguese",
    "russian",
    "japanese",
    "korean",
    "chinese",
    "irish",
    "swedish",
    "norwegian",
    "danish",
    "finnish",
    "czech",
    "hungarian",
    "greek",
    "turkish",
    "arabic",
    "indian",
    "mexican",
    "brazilian",
]


def test_the_closed_list_of_cultures() -> None:
    assert list(CULTURES) == EXPECTED_IDS
    assert CULTURES["indian"].locale == "en_IN"
    assert CULTURES["italian"].locale == "it_IT"


@pytest.mark.parametrize("culture_id", EXPECTED_IDS)
def test_every_culture_builds_and_gives_six_distinct_names(culture_id: str) -> None:
    # Each locale must have its own person data, not Faker's en_US fallback.
    culture = CULTURES[culture_id]
    provider = name_generator.faker_for(culture.locale).provider("faker.providers.person")
    assert type(provider).__module__ == f"faker.providers.person.{culture.locale}"
    for latin in (True, False):
        names = generate(culture_id, Gender.ANY, full=True, latin=latin, fakers=_seeded())
        assert len(names) == NAMES_PER_BATCH
        assert len(set(names)) == NAMES_PER_BATCH
        assert all(name.strip() == name and name for name in names)


def test_only_japanese_chinese_russian_and_greek_have_a_latin_option() -> None:
    with_option = {cid for cid, c in CULTURES.items() if c.has_latin_option}
    assert with_option == {"japanese", "chinese", "russian", "greek"}
    original_only = {cid for cid, c in CULTURES.items() if c.original_script_only}
    assert original_only == {"korean", "arabic"}


def test_unknown_culture_is_refused() -> None:
    with pytest.raises(NameGeneratorError, match="errors.nameGenerator.unknownCulture"):
        generate("klingon", Gender.ANY, full=True, latin=True)


def test_italian_female_full_names_have_a_female_first_name_and_a_surname() -> None:
    females = _list("it_IT", "first_names_female")
    surnames = _list("it_IT", "last_names")
    names = generate("italian", Gender.FEMALE, full=True, latin=True, fakers=_seeded())
    for name in names:
        first, last = name.split(" ", 1)
        assert first in females
        assert last in surnames


def test_male_first_names_only() -> None:
    males = _list("de_DE", "first_names_male")
    names = generate("german", Gender.MALE, full=False, latin=True, fakers=_seeded())
    assert all(name in males for name in names)


def test_any_gender_mixes_female_and_male_names() -> None:
    females = _list("fr_FR", "first_names_female")
    males = _list("fr_FR", "first_names_male")
    seen_female = seen_male = False
    for seed in range(10):
        names = generate("french", Gender.ANY, full=False, latin=True, fakers=_seeded(seed))
        assert all(name in females | males for name in names)
        seen_female = seen_female or any(n in females and n not in males for n in names)
        seen_male = seen_male or any(n in males and n not in females for n in names)
    assert seen_female and seen_male


def test_regenerating_gives_a_new_batch() -> None:
    first = generate("italian", Gender.ANY, full=True, latin=True)
    second = generate("italian", Gender.ANY, full=True, latin=True)
    assert first != second


def test_gendered_surnames_follow_the_name() -> None:
    # Russian, Czech and Greek surnames have a female form (Иванова, Nováková).
    females = _list("cs_CZ", "last_names_female")
    names = generate("czech", Gender.FEMALE, full=True, latin=True, fakers=_seeded())
    assert all(name.split(" ")[-1] in females for name in names)
    males = _list("ru_RU", "last_names_male")
    names = generate("russian", Gender.MALE, full=True, latin=False, fakers=_seeded())
    assert all(name.split(" ")[-1] in males for name in names)


def test_spanish_and_mexican_full_names_carry_two_surnames() -> None:
    for culture_id in ("spanish", "mexican"):
        names = generate(culture_id, Gender.MALE, full=True, latin=True, fakers=_seeded())
        assert all(len(name.split(" ")) >= 3 for name in names)


def test_japanese_in_latin_letters_is_given_name_then_surname() -> None:
    names = generate("japanese", Gender.FEMALE, full=True, latin=True, fakers=_seeded())
    given = _list("ja_JP", "first_romanized_names_female")
    surnames = _list("ja_JP", "last_romanized_names")
    for name in names:
        first, last = name.split(" ")
        assert first in given
        assert last in surnames


def test_japanese_in_original_script_is_surname_then_given_name() -> None:
    surnames = _list("ja_JP", "last_names")
    given = _list("ja_JP", "first_names_male")
    names = generate("japanese", Gender.MALE, full=True, latin=False, fakers=_seeded())
    for name in names:
        last, first = name.split(" ")
        assert last in surnames
        assert first in given


def test_chinese_and_korean_original_names_have_no_space() -> None:
    for culture_id in ("chinese", "korean"):
        names = generate(culture_id, Gender.ANY, full=True, latin=False, fakers=_seeded())
        assert all(" " not in name and not name.isascii() for name in names)


def test_chinese_in_latin_letters() -> None:
    names = generate("chinese", Gender.ANY, full=True, latin=True, fakers=_seeded())
    assert all(name.isascii() and len(name.split(" ")) == 2 for name in names)


def test_hungarian_puts_the_surname_first() -> None:
    surnames = _list("hu_HU", "last_names")
    names = generate("hungarian", Gender.FEMALE, full=True, latin=True, fakers=_seeded())
    assert all(name.split(" ")[0] in surnames for name in names)


def test_russian_and_greek_latin_names_are_transliterated() -> None:
    for culture_id in ("russian", "greek"):
        latin = generate(culture_id, Gender.ANY, full=True, latin=True, fakers=_seeded(3))
        original = generate(culture_id, Gender.ANY, full=True, latin=False, fakers=_seeded(3))
        assert all(name.isascii() for name in latin)
        assert not any(name.isascii() for name in original)
        convert = transliterate_russian if culture_id == "russian" else transliterate_greek
        assert latin == [convert(name) for name in original]


def test_korean_and_arabic_ignore_the_latin_switch() -> None:
    for culture_id in ("korean", "arabic"):
        names = generate(culture_id, Gender.ANY, full=True, latin=True, fakers=_seeded())
        assert not any(name.isascii() for name in names)


def test_latin_script_cultures_ignore_the_switch() -> None:
    assert generate("italian", Gender.ANY, True, True, fakers=_seeded()) == generate(
        "italian", Gender.ANY, True, False, fakers=_seeded()
    )


def test_composite_first_names_keep_single_spaces() -> None:
    class Doubled:
        """`es_MX` lists "Alta  Gracia" with two spaces."""

        random = random.Random(1)

        def first_name_female(self) -> str:
            return "Alta  Gracia"

        def last_name_female(self) -> str:
            return " Ruiz "

    names = generate("mexican", Gender.FEMALE, full=True, latin=True, fakers=lambda _: Doubled())  # type: ignore[arg-type,return-value]
    assert names == ["Alta Gracia Ruiz Ruiz"]


def test_arabic_surnames_drop_faker_variant_in_brackets() -> None:
    for seed in range(20):
        names = generate("arabic", Gender.ANY, full=True, latin=False, fakers=_seeded(seed))
        assert not any("(" in name or ")" in name for name in names)


def test_a_culture_with_few_names_returns_what_it_has() -> None:
    class Tiny:
        """A Faker stand-in with only two first names."""

        random = random.Random(1)

        def first_name_female(self) -> str:
            return "Ada"

        def first_name_male(self) -> str:
            return "Bo"

    names = generate("italian", Gender.ANY, full=False, latin=True, fakers=lambda _: Tiny())  # type: ignore[arg-type,return-value]
    assert sorted(names) == ["Ada", "Bo"]


@pytest.mark.parametrize(
    ("cyrillic", "latin"),
    [
        ("Жанна Капустина", "Zhanna Kapustina"),
        ("Тихон Титов", "Tikhon Titov"),
        ("Щукина Юлия", "Shchukina Yuliya"),
        ("Хрущёв", "Khrushchyov"),
        ("Объедков", "Obyedkov"),
        ("Цой Эдуард", "Tsoy Eduard"),
        ("Чайковский", "Chaykovskiy"),
        ("Мышь", "Mysh"),
    ],
)
def test_russian_transliteration(cyrillic: str, latin: str) -> None:
    assert transliterate_russian(cyrillic) == latin


@pytest.mark.parametrize(
    ("greek", "latin"),
    [
        ("Ειρήνη Φιδάνη", "Eirini Fidani"),
        ("Περικλής Γκουτζαμάνης", "Periklis Goutzamanis"),
        ("Αθανάσιος", "Athanasios"),
        ("Ευάγγελος", "Evangelos"),
        ("Ευθύμιος", "Efthymios"),
        ("Χρυσούλα", "Chrysoula"),
        ("Μπάμπης", "Bampis"),
        ("Ντίνος Ψαλίδας", "Dinos Psalidas"),
        ("Αλέξης", "Alexis"),
        ("Σταύρος", "Stavros"),
        ("Ναύπλιος", "Nafplios"),
        ("Παναγιώτης", "Panagiotis"),
        ("Ϊ", "I"),
    ],
)
def test_greek_transliteration(greek: str, latin: str) -> None:
    assert transliterate_greek(greek) == latin


def test_every_name_is_transliterable() -> None:
    # Nothing outside the tables may slip through as a non-Latin letter.
    ru = _person("ru_RU")
    for attribute in (
        "first_names_female",
        "first_names_male",
        "last_names_female",
        "last_names_male",
    ):
        for name in getattr(ru, attribute):
            assert transliterate_russian(name).isascii(), name
    el = _person("el_GR")
    for attribute in (
        "first_names_female",
        "first_names_male",
        "last_names_female",
        "last_names_male",
    ):
        for name in getattr(el, attribute):
            assert transliterate_greek(name).isascii(), name


def test_throttle_refuses_the_61st_request_in_a_minute() -> None:
    now = [0.0]
    throttle = Throttle(clock=lambda: now[0])
    assert THROTTLE_LIMIT == 60
    for _ in range(60):
        throttle.check("user")
    with pytest.raises(NameGeneratorError, match="errors.nameGenerator.throttled"):
        throttle.check("user")
    throttle.check("someone else")
    now[0] = 60.0
    throttle.check("user")
