"""Database sessions. A request gets one session and one transaction
(`SessionDep`): committed when the handler returns and before the response is
sent, rolled back if it raises. Work that must wait for the commit is queued
with `on_commit`."""

import logging
from collections.abc import AsyncGenerator, AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.config import settings

logger = logging.getLogger(__name__)

engine = create_async_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_size=settings.db_pool_size,
    max_overflow=settings.db_max_overflow,
)
async_session_factory = async_sessionmaker(engine, expire_on_commit=False)

# One connection apart, for `bookkeeping_session`.
_bookkeeping_engine = create_async_engine(
    settings.database_url, pool_pre_ping=True, pool_size=1, max_overflow=0
)
bookkeeping_session_factory = async_sessionmaker(_bookkeeping_engine, expire_on_commit=False)

AfterCommit = Callable[[AsyncSession], Awaitable[None]]
_AFTER_COMMIT_KEY = "after_commit"


def on_commit(session: AsyncSession, callback: AfterCommit) -> None:
    """Queues work that must happen only once the request's transaction has
    committed - e.g. deleting Storage objects, which a rollback couldn't
    bring back. Dropped if the request fails. The response waits for it: hand
    anything slow to `app.background.spawn`."""
    callbacks: list[AfterCommit] = session.info.setdefault(_AFTER_COMMIT_KEY, [])
    if callback not in callbacks:
        callbacks.append(callback)


def discard_after_commit(session: AsyncSession) -> None:
    """Drops the queued after-commit work, for a transaction that won't
    commit."""
    session.info.pop(_AFTER_COMMIT_KEY, None)


async def run_after_commit(session: AsyncSession) -> None:
    """Best effort: the change is already committed, so a failure here is
    logged, not raised - whatever was queued must be retryable on its own
    (see app/db/storage_cleanup.py's sweep)."""
    for callback in session.info.pop(_AFTER_COMMIT_KEY, []):
        try:
            await callback(session)
        except Exception:
            logger.exception("After-commit work failed; it will be retried by the sweep")


async def release(session: AsyncSession) -> None:
    """Ends the request's transaction, giving back its connection and locks,
    before something slow. Call it before writing anything, and check again
    afterwards whatever was checked before it: the caller's rights, the limits,
    that the target still exists. What is read next is read as of then."""
    await session.commit()
    session.expire_all()


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    """The request's session, as a FastAPI dependency (always through
    `SessionDep`, whose scope puts the commit before the response). Commits
    once the handler returns, rolls back if it raises, and only then runs
    the after-commit work.

    Tests of the routes override this with their own savepoint-bound session
    (tests/conftest.py::db_session); tests/test_request_transaction.py runs it
    as it is."""
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            discard_after_commit(session)
            await session.rollback()
            raise
        await run_after_commit(session)


@asynccontextmanager
async def independent_session() -> AsyncIterator[AsyncSession]:  # pragma: no cover - real DB only
    """A session outside the request's transaction, for a write that must
    survive even if the request rolls back.

    Every test replaces this with one bound to its own savepoint
    (tests/conftest.py::db_session), so it never runs itself in the suite."""
    async with async_session_factory() as session:
        yield session


@asynccontextmanager
async def bookkeeping_session() -> AsyncIterator[AsyncSession]:
    """Like `independent_session`, for a short write made while the request
    already holds a connection. Its connection is not one of the pool's: requests
    each holding one there and waiting for another would never get it. Never wait
    for the pool, a lock or anything slow inside it."""
    async with bookkeeping_session_factory() as session:
        yield session


# "function", not FastAPI's default "request", which runs what follows the
# `yield` after the response was sent: a client told "saved" could then read
# the old data, or never hear that the commit failed (ticket #512).
SessionDep = Annotated[AsyncSession, Depends(get_session, scope="function")]
