import random
import re
import unicodedata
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
    honorifics,
    lithuanian_female_surname,
    romanize_korean_given_name,
    romanize_korean_surname,
    transliterate_armenian,
    transliterate_bulgarian,
    transliterate_georgian,
    transliterate_greek,
    transliterate_macedonian,
    transliterate_russian,
    transliterate_ukrainian,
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

# Ticket #496: the 55 new nationalities from 56 Faker locales, by area
# (Pakistani, `en_PK`, left out: its list holds only boys' names).
NEW_LOCALES = {
    "austrian": "de_AT",
    "swiss_german": "de_CH",
    "liechtensteiner": "de_LI",
    "luxembourgish": "de_LU",
    "belgian_french": "fr_BE",
    "swiss_french": "fr_CH",
    "flemish": "nl_BE",
    "irish_english": "en_IE",
    "catalan": "es_CA",
    "icelandic": "is_IS",
    "estonian": "et_EE",
    "latvian": "lv_LV",
    "lithuanian": "lt_LT",
    "slovak": "sk_SK",
    "slovenian": "sl_SI",
    "croatian": "hr_HR",
    "romanian": "ro_RO",
    "bulgarian": "bg_BG",
    "macedonian": "mk_MK",
    "ukrainian": "uk_UA",
    "armenian": "hy_AM",
    "georgian": "ka_GE",
    "azerbaijani": "az_AZ",
    "uzbek": "uz_UZ",
    "algerian_arabic": "ar_DZ",
    "algerian_french": "fr_DZ",
    "palestinian": "ar_PS",
    "saudi": "ar_SA",
    "persian": "fa_IR",
    "israeli": "he_IL",
    "hindi": "hi_IN",
    "marathi": "mr_IN",
    "gujarati": "gu_IN",
    "odia": "or_IN",
    "tamil": "ta_IN",
    "nepali": "ne_NP",
    "sinhalese": "si_LK",
    "bangladeshi": "bn_BD",
    "taiwanese": "zh_TW",
    "thai": "th_TH",
    "vietnamese": "vi_VN",
    "indonesian": "id_ID",
    "kenyan": "en_KE",
    "nigerian": "en_NG",
    "hausa": "ha_NG",
    "igbo": "ig_NG",
    "yoruba": "yo_NG",
    "ghanaian": "tw_GH",
    "swahili": "sw",
    "zulu": "zu_ZA",
    "canadian_french": "fr_CA",
    "argentinian": "es_AR",
    "chilean": "es_CL",
    "colombian": "es_CO",
    "new_zealander": "en_NZ",
}
ALL_IDS = EXPECTED_IDS + list(NEW_LOCALES)

WITH_BOTH_SCRIPTS = {
    "japanese",
    "korean",
    "chinese",
    "russian",
    "greek",
    "bulgarian",
    "ukrainian",
    "macedonian",
    "armenian",
    "georgian",
    "taiwanese",
    "thai",
}
ORIGINAL_ONLY = {
    "arabic",
    "algerian_arabic",
    "palestinian",
    "saudi",
    "persian",
    "israeli",
    "hindi",
    "marathi",
    "gujarati",
    "odia",
    "tamil",
    "nepali",
    "sinhalese",
    "bangladeshi",
}
FAMILY_FIRST = {"japanese", "chinese", "korean", "hungarian", "taiwanese", "vietnamese"}


def _is_latin(name: str) -> bool:
    """Every letter of `name` is a Latin one."""
    return all(unicodedata.name(c).startswith("LATIN") for c in name if c.isalpha())


def _has_latin(name: str) -> bool:
    return any(unicodedata.name(c).startswith("LATIN") for c in name if c.isalpha())


def test_the_closed_list_of_cultures() -> None:
    # AC1: 81, and the four left out (es, fr_QC, en, en_PK) are not offered.
    assert list(CULTURES) == ALL_IDS
    assert len(CULTURES) == 81
    assert CULTURES["indian"].locale == "en_IN"
    assert CULTURES["italian"].locale == "it_IT"
    assert {cid: CULTURES[cid].locale for cid in NEW_LOCALES} == NEW_LOCALES
    assert CULTURES["thai"].latin_locale == "en_TH"
    locales = {c.locale for c in CULTURES.values()} | {"en_TH"}
    assert not locales & {"es", "fr_QC", "en", "en_PK"}


@pytest.mark.parametrize("culture_id", ALL_IDS)
def test_every_culture_builds_and_gives_six_distinct_names(culture_id: str) -> None:
    # AC4: each locale has its own person data, not Faker's en_US fallback,
    # and gives 6 distinct names with and without surname, for every gender,
    # in the scripts it declares (AC5: no letter of the original script in
    # Latin letters), without a title (AC8) or Faker's brackets.
    culture = CULTURES[culture_id]
    locales = [culture.locale] + ([culture.latin_locale] if culture.latin_locale else [])
    for locale in locales:
        provider = name_generator.faker_for(locale).provider("faker.providers.person")
        assert type(provider).__module__ == f"faker.providers.person.{locale}"
    titles = honorifics(culture.locale) | honorifics(locales[-1]) | {"Ông", "Chị", "пан"}
    for latin in (True, False):
        for gender in Gender:
            for full in (True, False):
                names = generate(culture_id, gender, full=full, latin=latin, fakers=_seeded())
                assert len(set(names)) == len(names) == NAMES_PER_BATCH, (gender, full, latin)
                for name in names:
                    assert name and name.strip() == name and "  " not in name
                    assert "(" not in name and ")" not in name
                    assert not titles & set(name.split()), name
                    if culture.original_only:
                        assert not _has_latin(name), name
                    elif latin or not culture.latin:
                        assert _is_latin(name), name
                    else:
                        assert not _is_latin(name), name


def test_which_cultures_have_a_latin_option_or_only_their_script() -> None:
    with_option = {cid for cid, c in CULTURES.items() if c.has_latin_option}
    assert with_option == WITH_BOTH_SCRIPTS
    original_only = {cid for cid, c in CULTURES.items() if c.original_script_only}
    assert original_only == ORIGINAL_ONLY
    family_first = {cid for cid, c in CULTURES.items() if c.family_first}
    assert family_first == FAMILY_FIRST


@pytest.mark.parametrize("culture_id", ["klingon", "pakistani"])
def test_unknown_culture_is_refused(culture_id: str) -> None:
    with pytest.raises(NameGeneratorError, match="errors.nameGenerator.unknownCulture"):
        generate(culture_id, Gender.ANY, full=True, latin=True)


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


def test_japanese_in_latin_letters_is_surname_then_given_name() -> None:
    # AC11 (fix of #494): "Sato Mai", as in the original script.
    names = generate("japanese", Gender.FEMALE, full=True, latin=True, fakers=_seeded())
    given = _list("ja_JP", "first_romanized_names_female")
    surnames = _list("ja_JP", "last_romanized_names")
    for name in names:
        last, first = name.split(" ")
        assert last in surnames
        assert first in given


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


def test_chinese_in_latin_letters_is_surname_then_given_name() -> None:
    # AC11: "Qiu Qiang".
    names = generate("chinese", Gender.ANY, full=True, latin=True, fakers=_seeded())
    surnames = _list("zh_CN", "last_romanized_names")
    given = _list("zh_CN", "first_romanized_names")
    for name in names:
        assert name.isascii()
        last, first = name.split(" ")
        assert last in surnames
        assert first in given


@pytest.mark.parametrize("culture_id", sorted(FAMILY_FIRST))
def test_family_first_cultures_start_with_the_surname_in_both_scripts(culture_id: str) -> None:
    # AC7 and AC11: Japanese, Chinese, Korean, Hungarian, Taiwanese and
    # Vietnamese write the family name first, in Latin letters too.
    culture = CULTURES[culture_id]
    person = _person(culture.locale)
    for latin in (True, False):
        roman = latin and culture.latin is not None
        if roman and culture_id == "korean":
            # #537: no romanized list in Faker, our own spellings.
            surnames = {romanize_korean_surname(s) for s in person.last_names}  # type: ignore[attr-defined]
        else:
            surnames = {
                s.capitalize() if roman else s
                for s in getattr(person, "last_romanized_names" if roman else "last_names")
            }
        names = generate(culture_id, Gender.ANY, full=True, latin=latin, fakers=_seeded())
        for name in names:
            if roman or culture.separator:
                assert name.split(" ")[0] in surnames, name
            else:
                assert any(name.startswith(s) for s in surnames), name


def test_first_names_alone_are_unchanged_in_latin_letters() -> None:
    # AC11: a first name alone is the given name only.
    names = generate("japanese", Gender.MALE, full=False, latin=True, fakers=_seeded())
    given = _list("ja_JP", "first_romanized_names_male")
    assert all(name in given for name in names)


def test_taiwanese_latin_names_are_written_as_in_prose() -> None:
    # Faker's zh_TW romanized names are in capitals ("CHEN MEI-LING").
    names = generate("taiwanese", Gender.FEMALE, full=True, latin=True, fakers=_seeded())
    for name in names:
        last, first = name.split(" ")
        assert last == last.capitalize() and first == first.capitalize(), name
    assert "Lin Mei-lan" in generate("taiwanese", Gender.FEMALE, True, True, fakers=_seeded(1))


def test_thai_takes_latin_names_from_en_th_and_its_script_from_th_th() -> None:
    latin = generate("thai", Gender.ANY, full=True, latin=True, fakers=_seeded())
    first_names = _list("en_TH", "first_names")
    assert all(name.split(" ")[0] in first_names for name in latin)
    original = generate("thai", Gender.FEMALE, full=True, latin=False, fakers=_seeded())
    females = _list("th_TH", "first_names_female")
    assert all(name.split(" ")[0] in females for name in original)


def test_thai_in_latin_letters_ignores_the_gender() -> None:
    # #496 answer: `en_TH` has one list for both, so female and male draw the
    # same names (the picker hides the gender there); the Thai script keeps it.
    female = generate("thai", Gender.FEMALE, full=False, latin=True, fakers=_seeded())
    male = generate("thai", Gender.MALE, full=False, latin=True, fakers=_seeded())
    assert female == male
    assert set(female) <= _list("en_TH", "first_names")
    original = generate("thai", Gender.MALE, full=False, latin=False, fakers=_seeded())
    assert set(original) <= _list("th_TH", "first_names_male")


def test_catalan_chilean_and_colombian_full_names_carry_two_surnames() -> None:
    # AC7, as Spanish and Mexican; Argentinian keeps one.
    for culture_id in ("catalan", "chilean", "colombian"):
        surnames = _list(CULTURES[culture_id].locale, "last_names")
        for name in generate(culture_id, Gender.ANY, full=True, latin=True, fakers=_seeded()):
            words = name.split(" ")
            assert words[-1] in surnames and words[-2] in surnames, name
    assert CULTURES["argentinian"].surnames == 1


def test_icelandic_surnames_are_patronymics_of_the_gender() -> None:
    # AC7: -dóttir for a woman, -son for a man.
    female = generate("icelandic", Gender.FEMALE, full=True, latin=True, fakers=_seeded())
    male = generate("icelandic", Gender.MALE, full=True, latin=True, fakers=_seeded())
    assert all(name.endswith("dóttir") for name in female)
    assert all(name.endswith("son") for name in male)


@pytest.mark.parametrize(
    "culture_id",
    ["latvian", "slovak", "bulgarian", "macedonian", "ukrainian", "azerbaijani"],
)
def test_gendered_surnames_of_the_new_cultures(culture_id: str) -> None:
    # Where Faker keeps female and male surnames apart, each follows the name.
    locale = CULTURES[culture_id].locale
    # Azerbaijani also has surnames for both ("Nəzərli").
    unisex = set(getattr(_person(locale), "last_names_unisex", ()))
    females = {s.capitalize() for s in _list(locale, "last_names_female") | unisex}
    males = {s.capitalize() for s in _list(locale, "last_names_male") | unisex}
    female = generate(culture_id, Gender.FEMALE, full=True, latin=False, fakers=_seeded())
    male = generate(culture_id, Gender.MALE, full=True, latin=False, fakers=_seeded())
    assert all(name.split(" ")[-1].capitalize() in females for name in female)
    assert all(name.split(" ")[-1].capitalize() in males for name in male)


def test_lithuanian_names_follow_the_gender() -> None:
    # Faker's lt_LT has one list of first names and male surnames only: a
    # woman's first name ends in -a or -ė, her surname is a female form.
    female = generate("lithuanian", Gender.FEMALE, full=True, latin=True, fakers=_seeded())
    male = generate("lithuanian", Gender.MALE, full=True, latin=True, fakers=_seeded())
    surnames = _list("lt_LT", "last_names")
    for name in female:
        first, last = name.split(" ")
        assert first.endswith(("a", "ė")), name
        assert last.endswith(("aitė", "ytė", "utė", "iūtė", "ienė")), name
    for name in male:
        first, last = name.split(" ")
        assert first.endswith("s"), name
        assert last in surnames
    alone = generate("lithuanian", Gender.FEMALE, full=False, latin=True, fakers=_seeded())
    assert all(name.endswith(("a", "ė")) for name in alone)


@pytest.mark.parametrize(
    ("male", "maiden", "married"),
    [
        ("Kazlauskas", "Kazlauskaitė", "Kazlauskienė"),
        ("Pocius", "Pociūtė", "Pocienė"),
        ("Butkus", "Butkutė", "Butkienė"),
        ("Akelis", "Akelytė", "Akelienė"),
        ("Kairys", "Kairytė", "Kairienė"),
        ("Nausėda", "Nausėdaitė", "Nausėdienė"),
        ("Smith", "Smith", "Smith"),
    ],
)
def test_lithuanian_female_surnames(male: str, maiden: str, married: str) -> None:
    assert lithuanian_female_surname(male, married=False) == maiden
    assert lithuanian_female_surname(male, married=True) == married


def test_titles_are_never_part_of_a_name() -> None:
    # AC8: Faker's Thai, Nepali, Odia and Hindi lists carry a few titles as
    # first names ("นาย", "डा.", "श्रीमती"); Vietnamese "Anh" stays a name.
    assert {"นาย"} <= honorifics("th_TH")
    assert {"डा.", "श्रीमती"} <= honorifics("ne_NP")
    assert {"Ông", "Chị"} <= honorifics("vi_VN")
    assert "пан" in honorifics("uk_UA")
    assert "Anh" not in honorifics("vi_VN")
    for seed in range(5):
        for culture_id in ("thai", "nepali", "odia", "hindi"):
            names = generate(culture_id, Gender.ANY, False, False, fakers=_seeded(seed))
            assert not {"นาย", "डा.", "श्रीमती", "ଶ୍ରୀମତୀ", "श्री"} & set(names)


class _Drawn:
    """A stand-in giving these first names in turn."""

    def __init__(self, *first: str) -> None:
        self.random = random.Random(1)
        self.first = iter(first)

    def first_name_male(self) -> str:
        return next(self.first)


def test_a_title_is_drawn_again() -> None:
    thai = _Drawn("นาย", "สมชาย")
    names = generate("thai", Gender.MALE, False, False, count=1, fakers=lambda _: thai)  # type: ignore[arg-type,return-value]
    assert names == ["สมชาย"]


def test_a_latin_letter_in_a_script_only_culture_is_drawn_again() -> None:
    tamil = _Drawn("வருண்குமாH", "வருண்")
    names = generate("tamil", Gender.MALE, False, False, count=1, fakers=lambda _: tamil)  # type: ignore[arg-type,return-value]
    assert names == ["வருண்"]


def test_a_greek_epsilon_in_a_latin_name_is_the_latin_open_e() -> None:
    twi = _Drawn("Akyerεko")
    names = generate("ghanaian", Gender.MALE, False, True, count=1, fakers=lambda _: twi)  # type: ignore[arg-type,return-value]
    assert names == ["Akyerɛko"]


def test_a_first_name_that_is_also_the_surname_is_drawn_again() -> None:
    class Same:
        """A Vietnamese stand-in drawing "Hoàng" twice, then "Lan"."""

        random = random.Random(1)
        first = iter(["Hoàng", "Lan"])

        def first_name_female(self) -> str:
            return next(self.first)

        def last_name_female(self) -> str:
            return "Hoàng"

    names = generate("vietnamese", Gender.FEMALE, True, True, count=1, fakers=lambda _: Same())  # type: ignore[arg-type,return-value]
    assert names == ["Hoàng Lan"]


def test_a_surname_only_in_brackets_keeps_its_text() -> None:
    # ne_NP lists "(अमात्य)" as a surname.
    assert name_generator._clean("(अमात्य)") == "अमात्य"
    assert name_generator._clean("عجرمة (العجارمة)") == "عجرمة"


@pytest.mark.parametrize(
    ("faker", "clean"),
    [
        ("Werl-Arnsberg, van", "van Werl-Arnsberg"),
        ("Bourgondië, van", "van Bourgondië"),
        ("Bourgondië, van der ", "van der Bourgondië"),
        ("அகுல்,", "அகுல்"),
        ("ஆதர்ஷ்,ஆதேஷ்", "ஆதர்ஷ்"),
        ("Smith, Jr", "Smith"),
    ],
)
def test_a_comma_index_form_is_written_as_a_name(faker: str, clean: str) -> None:
    # #496 fix round: Faker's nl_NL has "Werl-Arnsberg, van", ta_IN "அகுல்,".
    assert name_generator._clean(faker) == clean


def test_no_generated_name_holds_a_comma() -> None:
    for culture_id in ("dutch", "tamil"):
        for seed in range(10):
            for full in (True, False):
                names = generate(culture_id, Gender.ANY, full, True, fakers=_seeded(seed))
                assert not any("," in name for name in names), names


def test_bulgarian_hyphenated_names_are_capitalized() -> None:
    assert name_generator._clean("Божидара-силвестра", recase=True) == "Божидара-Силвестра"
    assert name_generator._clean("ЛЕА-МАРИЯ", recase=True) == "Леа-Мария"


def test_hungarian_puts_the_surname_first() -> None:
    surnames = _list("hu_HU", "last_names")
    names = generate("hungarian", Gender.FEMALE, full=True, latin=True, fakers=_seeded())
    assert all(name.split(" ")[0] in surnames for name in names)


TABLES: dict[str, Callable[[str], str]] = {
    "russian": transliterate_russian,
    "greek": transliterate_greek,
    "ukrainian": transliterate_ukrainian,
    "bulgarian": transliterate_bulgarian,
    "macedonian": transliterate_macedonian,
    "armenian": transliterate_armenian,
    "georgian": transliterate_georgian,
}


@pytest.mark.parametrize("culture_id", list(TABLES))
def test_latin_names_are_transliterated_with_our_tables(culture_id: str) -> None:
    latin = generate(culture_id, Gender.ANY, full=True, latin=True, fakers=_seeded(3))
    original = generate(culture_id, Gender.ANY, full=True, latin=False, fakers=_seeded(3))
    assert all(name.isascii() for name in latin)
    assert not any(name.isascii() for name in original)
    assert latin == [TABLES[culture_id](name) for name in original]


@pytest.mark.parametrize("culture_id", sorted(ORIGINAL_ONLY))
def test_original_script_only_cultures_ignore_the_latin_switch(culture_id: str) -> None:
    names = generate(culture_id, Gender.ANY, full=True, latin=True, fakers=_seeded())
    assert not any(_has_latin(name) for name in names)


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


@pytest.mark.parametrize("culture_id", list(TABLES))
def test_every_name_is_transliterable(culture_id: str) -> None:
    # Nothing outside the tables may slip through as a non-Latin letter.
    person = _person(CULTURES[culture_id].locale)
    for attribute in (
        "first_names_female",
        "first_names_male",
        "last_names",
        "last_names_female",
        "last_names_male",
    ):
        for name in getattr(person, attribute, ()):
            assert TABLES[culture_id](name).isascii(), name


def _has_hangul(name: str) -> bool:
    return any(unicodedata.name(c, "").startswith("HANGUL") for c in name)


# One capital, then small letters ("U-jin"), a hyphen between two syllables.
KOREAN_GIVEN = r"[A-Z][a-z]*(-[a-z]+)?"
KOREAN_FAMILY = r"[A-Z][a-z]+"


@pytest.mark.parametrize("gender", list(Gender))
def test_korean_names_in_latin_letters_have_no_hangul_and_the_agreed_shape(gender: Gender) -> None:
    # #537 AC2 and AC3: "Kim Min-jun" with a surname, "Min-jun" without.
    for seed in range(20):
        full = generate("korean", gender, full=True, latin=True, fakers=_seeded(seed))
        first = generate("korean", gender, full=False, latin=True, fakers=_seeded(seed))
        for names in (full, first):
            assert len(set(names)) == len(names) == NAMES_PER_BATCH
            assert not any(_has_hangul(name) for name in names)
        for name in full:
            assert re.fullmatch(f"{KOREAN_FAMILY} {KOREAN_GIVEN}", name), name
        for name in first:
            assert re.fullmatch(KOREAN_GIVEN, name), name


def test_korean_latin_names_are_the_hangul_ones_romanized_part_by_part() -> None:
    # #537 AC3, AC6: the same draw in both scripts; Hangul is unchanged
    # (family name first, no space), the Latin form romanizes the surname
    # from the list and the given name syllable by syllable.
    surnames = _list("ko_KR", "last_names")
    given = _list("ko_KR", "first_names_female")
    latin = generate("korean", Gender.FEMALE, full=True, latin=True, fakers=_seeded(3))
    original = generate("korean", Gender.FEMALE, full=True, latin=False, fakers=_seeded(3))
    for name in original:
        assert " " not in name and all(_has_hangul(c) for c in name), name
        assert name[0] in surnames and name[1:] in given, name
    assert latin == [
        f"{romanize_korean_surname(name[0])} {romanize_korean_given_name(name[1:])}"
        for name in original
    ]
    first_latin = generate("korean", Gender.MALE, full=False, latin=True, fakers=_seeded(3))
    first_original = generate("korean", Gender.MALE, full=False, latin=False, fakers=_seeded(3))
    assert set(first_original) <= _list("ko_KR", "first_names_male")
    assert first_latin == [romanize_korean_given_name(name) for name in first_original]


@pytest.mark.parametrize(
    ("hangul", "latin"),
    [
        # #537 AC4: the Revised Romanization, syllable by syllable; sound
        # changes between syllables are not written (석민 is not "Seong-min").
        ("민준", "Min-jun"),
        ("서연", "Seo-yeon"),
        ("지우", "Ji-u"),
        ("현지", "Hyeon-ji"),
        ("석민", "Seok-min"),
        # A one-syllable given name has no hyphen (AC3).
        ("준", "Jun"),
        # The standard's own examples of names: 민용하 Min Yong-ha, 송나리 Song Na-ri,
        # 한복남 Han Bok-nam, 홍빛나 Hong Bit-na.
        ("용하", "Yong-ha"),
        ("나리", "Na-ri"),
        ("복남", "Bok-nam"),
        ("빛나", "Bit-na"),
        # Compound vowels, tense and aspirated consonants, compound finals.
        ("혜원", "Hye-won"),
        ("의찬", "Ui-chan"),
        ("예쁨", "Ye-ppeum"),
        ("태희", "Tae-hui"),
        ("괴짜", "Goe-jja"),
        ("밝음", "Bak-eum"),
        ("삶", "Sam"),
        ("춘자", "Chun-ja"),
        ("옥순", "Ok-sun"),
        ("", ""),
    ],
)
def test_korean_given_name_romanization(hangul: str, latin: str) -> None:
    assert romanize_korean_given_name(hangul) == latin


@pytest.mark.parametrize(
    ("hangul", "latin"),
    [
        # #537 AC5 and Decisions 2 (정 is "Jung").
        ("김", "Kim"),
        ("이", "Lee"),
        ("박", "Park"),
        ("최", "Choi"),
        ("정", "Jung"),
        ("강", "Kang"),
        ("조", "Cho"),
        ("윤", "Yoon"),
        # Not in the list: the Revised Romanization (제갈 Jegal, 선우 Seonu,
        # written as one word as the standard does for a two-syllable surname).
        ("제갈", "Jegal"),
        ("선우", "Seonu"),
        ("표", "Pyo"),
        # A character that isn't a Hangul syllable passes through.
        ("Kim", "Kim"),
    ],
)
def test_korean_surname_romanization(hangul: str, latin: str) -> None:
    assert romanize_korean_surname(hangul) == latin


def test_every_korean_name_of_faker_is_romanizable() -> None:
    # #537 AC5: every surname of Faker's `ko_KR` list has its own entry, and
    # no given name leaves a Hangul character behind.
    person = _person("ko_KR")
    surnames = set(person.last_names)  # type: ignore[attr-defined]
    assert surnames <= set(name_generator.KOREAN_SURNAMES)
    for surname in surnames:
        assert romanize_korean_surname(surname).isascii(), surname
    for attribute in ("first_names_female", "first_names_male"):
        for name in getattr(person, attribute):
            latin = romanize_korean_given_name(name)
            assert latin.isascii() and latin.count("-") == len(name) - 1, name


# Pairs from each standard's own examples where it gives them.
@pytest.mark.parametrize(
    ("ukrainian", "latin"),
    [
        ("Згорани", "Zghorany"),
        ("Розгон", "Rozghon"),
        ("Єнакієве", "Yenakiieve"),
        ("Гаєвич", "Haievych"),
        ("Короп'є", "Koropie"),
        ("Їжакевич", "Yizhakevych"),
        ("Кадиївка", "Kadyivka"),
        ("Йосипівка", "Yosypivka"),
        ("Стрий", "Stryi"),
        ("Олексій", "Oleksii"),
        ("Юрій", "Yurii"),
        ("Корюківка", "Koriukivka"),
        ("Яготин", "Yahotyn"),
        ("Костянтин", "Kostiantyn"),
        ("Знам'янка", "Znamianka"),
        ("Феодосія", "Feodosiia"),
        ("Щербухи", "Shcherbukhy"),
        ("Гоща", "Hoshcha"),
        ("Ґалаґан", "Galagan"),
        ("Демʼян Харків", "Demian Kharkiv"),
        ("Гоголь-Яновська", "Hohol-Yanovska"),
    ],
)
def test_ukrainian_transliteration(ukrainian: str, latin: str) -> None:
    assert transliterate_ukrainian(ukrainian) == latin


@pytest.mark.parametrize(
    ("bulgarian", "latin"),
    [
        ("София", "Sofia"),
        ("Юлия", "Yulia"),
        ("Мария Илиева", "Maria Ilieva"),
        ("Тодор Живков", "Todor Zhivkov"),
        ("Щастливец", "Shtastlivets"),
        ("Ъглен", "Aglen"),
        ("Йордан", "Yordan"),
        ("Христо Ботев", "Hristo Botev"),
        ("Ючбунар", "Yuchbunar"),
        ("Кесьов", "Kesyov"),
        ("Евгени", "Evgeni"),
    ],
)
def test_bulgarian_transliteration(bulgarian: str, latin: str) -> None:
    assert transliterate_bulgarian(bulgarian) == latin


@pytest.mark.parametrize(
    ("macedonian", "latin"),
    [
        ("Ѓорѓе Иванов", "Gjorgje Ivanov"),
        ("Ќиро", "Kjiro"),
        ("Бранко Црвенковски", "Branko Crvenkovski"),
        ("Љубица", "Ljubica"),
        ("Њего", "Njego"),
        ("Џемаил", "Djemail"),
        ("Ѕвездан", "Dzvezdan"),
        ("Јован Христов", "Jovan Hristov"),
        ("Чучуков Шишков", "Chuchukov Shishkov"),
        ("Елена", "Elena"),
    ],
)
def test_macedonian_transliteration(macedonian: str, latin: str) -> None:
    assert transliterate_macedonian(macedonian) == latin


@pytest.mark.parametrize(
    ("armenian", "latin"),
    [
        ("Հովհաննես", "Hovhannes"),
        ("Երևան", "Yerevan"),
        ("Ոսկան", "Voskan"),
        ("Ուրարտու", "Urartu"),
        ("Տեր-Գևորգյան", "Ter-Gevorgyan"),
        ("Ղազարյան", "Ghazaryan"),
        ("Խաչատրյան", "Khachatryan"),
        ("Ծատուրյան", "Tsaturyan"),
        ("Ժաննա Ջհանգիրյան", "Zhanna Jhangiryan"),
        ("Թադևոս", "Tadevos"),
        ("Մարիետա", "Mariyeta"),
        ("Շահնազարյան", "Shahnazaryan"),
        ("Ռուբեն Ֆարմանյան", "Ruben Farmanyan"),
    ],
)
def test_armenian_transliteration(armenian: str, latin: str) -> None:
    assert transliterate_armenian(armenian) == latin


@pytest.mark.parametrize(
    ("georgian", "latin"),
    [
        ("თბილისი", "Tbilisi"),
        ("ნესტან მგელაძე", "Nestan Mgeladze"),
        ("წერეთელი", "Tsereteli"),
        ("ჭავჭავაძე", "Chavchavadze"),
        ("ყაზბეგი", "Qazbegi"),
        ("ჟორჟოლიანი", "Zhorzholiani"),
        ("ხიმშიაშვილი", "Khimshiashvili"),
        ("ღვინიაშვილი", "Ghviniashvili"),
        ("ფიქრია ქობულაძე", "Pikria Kobuladze"),
        ("ჯაბა-ძიძიგური", "Jaba-Dzidziguri"),
    ],
)
def test_georgian_transliteration(georgian: str, latin: str) -> None:
    assert transliterate_georgian(georgian) == latin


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
