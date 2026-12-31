"""Where every image that comes from outside is decoded. A small file can take
hundreds of MB while it is decoded (`MAX_INPUT_PIXELS`), so only a few are at
once, in the whole process."""

import asyncio
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

IMAGES_AT_ONCE = 2

# Threads of its own rather than a semaphore: a thread can't be stopped, so one
# whose caller has gone would no longer be counted.
_executor = ThreadPoolExecutor(max_workers=IMAGES_AT_ONCE, thread_name_prefix="images")


async def run[T](work: Callable[[], T]) -> T:
    """Runs `work` off the event loop, once its turn comes. Hold no database
    connection or lock meanwhile: the wait may be long."""
    return await asyncio.get_running_loop().run_in_executor(_executor, work)
