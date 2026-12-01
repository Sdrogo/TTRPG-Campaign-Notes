"""CI's backend shards (`PYTEST_SHARD=i/n`, tests/conftest.py): every test
runs in exactly one shard, and a malformed value stops the run."""

import pytest
from conftest import split_shard


@pytest.mark.parametrize("total", [0, 1, 3, 4, 5, 2103])
@pytest.mark.parametrize("count", [1, 2, 4, 7])
def test_the_shards_partition_the_tests(total: int, count: int) -> None:
    items = list(range(total))
    shards = [split_shard(items, f"{index}/{count}") for index in range(1, count + 1)]
    ran = sorted(item for kept, _ in shards for item in kept)
    assert ran == items  # each test once: none skipped, none twice
    for kept, deselected in shards:
        assert sorted(kept + deselected) == items
        assert len(kept) in {total // count, -(-total // count)}  # as even as can be


def test_slow_neighbours_go_to_different_shards() -> None:
    # The Room PDF's slow tests are consecutive (one per style).
    shards = [split_shard(list(range(8)), f"{index}/4")[0] for index in range(1, 5)]
    assert shards == [[0, 4], [1, 5], [2, 6], [3, 7]]


@pytest.mark.parametrize("shard", ["abc", "1", "1/2/3", "0/4", "5/4", "-1/4", "1/0", ""])
def test_a_malformed_shard_stops_the_run(shard: str) -> None:
    with pytest.raises(pytest.UsageError, match="PYTEST_SHARD"):
        split_shard([1, 2, 3], shard)
