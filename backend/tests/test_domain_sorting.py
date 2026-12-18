"""The shared name order (#473): case ignored, numbers by value."""

from app.domain.sorting import natural_key


def _sorted(names: list[str]) -> list[str]:
    return sorted(names, key=natural_key)


def test_numbers_in_a_name_compare_by_value() -> None:
    names = ["Capitolo 10", "Capitolo 6", "Capitolo 2", "Capitolo 11", "Capitolo 9"]
    expected = ["Capitolo 2", "Capitolo 6", "Capitolo 9", "Capitolo 10", "Capitolo 11"]
    assert _sorted(names) == expected


def test_every_number_run_compares_by_value() -> None:
    names = ["Atto 10 - Capitolo 1", "Atto 2 - Capitolo 10", "Atto 2 - Capitolo 9"]
    assert _sorted(names) == ["Atto 2 - Capitolo 9", "Atto 2 - Capitolo 10", "Atto 10 - Capitolo 1"]


def test_leading_zeros_count_as_the_value_so_ties_fall_to_the_next_key() -> None:
    assert natural_key("Capitolo 02") == natural_key("Capitolo 2")
    assert natural_key("Capitolo 02") < natural_key("Capitolo 10")


def test_names_without_numbers_sort_case_ignored_as_before() -> None:
    assert _sorted(["zeta", "Beta", "alfa"]) == ["alfa", "Beta", "zeta"]
    assert natural_key("CASTLE") == natural_key("castle")


def test_a_name_starting_with_a_number_still_compares_with_any_other() -> None:
    assert _sorted(["b", "10 coins", "2 coins", ""]) == ["", "2 coins", "10 coins", "b"]
