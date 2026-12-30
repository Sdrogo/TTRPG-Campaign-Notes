"""app/db/storage_cleanup.py's own functions (record_pending_upload,
schedule_removal, sweep, ...) are already exercised through the image API
tests, and with a slow Storage in test_storage_removal.py. This file covers only
run_sweeper's own orchestration - the retry loop started from app/main.py's
lifespan - which nothing else reaches."""

import asyncio

import pytest

from app.db import storage_cleanup


class _StopLoop(Exception):
    """Raised from a faked `asyncio.sleep` to end the otherwise-infinite loop."""


async def test_run_sweeper_sweeps_then_waits(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []

    async def fake_sweep() -> None:
        calls.append("sweep")

    async def stop_sleep(seconds: float) -> None:
        raise _StopLoop

    monkeypatch.setattr(storage_cleanup, "sweep", fake_sweep)
    monkeypatch.setattr(asyncio, "sleep", stop_sleep)

    with pytest.raises(_StopLoop):
        await storage_cleanup.run_sweeper()

    assert len(calls) == 1


async def test_run_sweeper_logs_and_keeps_going_after_a_failed_sweep(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    async def failing_sweep() -> None:
        raise RuntimeError("db hiccup")

    async def stop_sleep(seconds: float) -> None:
        raise _StopLoop

    monkeypatch.setattr(storage_cleanup, "sweep", failing_sweep)
    monkeypatch.setattr(asyncio, "sleep", stop_sleep)

    # Reaching the (faked) sleep at all proves the failed sweep didn't crash the loop.
    with pytest.raises(_StopLoop):
        await storage_cleanup.run_sweeper()

    assert "Storage cleanup sweep failed" in caplog.text
