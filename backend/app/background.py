"""Work that goes on after the request that asked for it has answered."""

import asyncio
from collections.abc import Coroutine
from typing import Any

_tasks: set["asyncio.Task[None]"] = set()


async def spawn(coroutine: Coroutine[Any, Any, None]) -> None:
    """Runs `coroutine` in the background, keeping a reference so it isn't
    collected while it runs. Tests replace this with one that awaits it."""
    task = asyncio.create_task(coroutine)
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
