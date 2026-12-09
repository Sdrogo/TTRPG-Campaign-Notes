"""Personal API keys (ticket 89): the rows behind the Account page's list and
the lookup a bot request starts with. Only hashes are stored."""

import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ApiKeyRow


async def count_active(session: AsyncSession, user_id: uuid.UUID) -> int:
    """The user's keys that are not revoked. Takes a per-user lock held until
    the transaction ends, so two creates at once can't both pass the cap."""
    key = f"api_keys:{user_id}"
    await session.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(key, 0))))
    result = await session.execute(
        select(func.count())
        .select_from(ApiKeyRow)
        .where(ApiKeyRow.user_id == user_id, ApiKeyRow.revoked_at.is_(None))
    )
    return int(result.scalar_one())


async def create(
    session: AsyncSession, user_id: uuid.UUID, name: str, prefix: str, key_hash: str
) -> ApiKeyRow:
    """A new key row, flushed so its id and `created_at` are set."""
    row = ApiKeyRow(user_id=user_id, name=name, prefix=prefix, key_hash=key_hash)
    session.add(row)
    await session.flush()
    await session.refresh(row)
    return row


async def list_active(session: AsyncSession, user_id: uuid.UUID) -> list[ApiKeyRow]:
    """The user's keys that are not revoked, newest first."""
    result = await session.execute(
        select(ApiKeyRow)
        .where(ApiKeyRow.user_id == user_id, ApiKeyRow.revoked_at.is_(None))
        .order_by(ApiKeyRow.created_at.desc(), ApiKeyRow.id)
    )
    return list(result.scalars())


async def get_owned(
    session: AsyncSession, key_id: uuid.UUID, user_id: uuid.UUID
) -> ApiKeyRow | None:
    """One of the user's own active keys, None for anyone else's or a revoked
    one."""
    result = await session.execute(
        select(ApiKeyRow).where(
            ApiKeyRow.id == key_id, ApiKeyRow.user_id == user_id, ApiKeyRow.revoked_at.is_(None)
        )
    )
    return result.scalar_one_or_none()


async def find_active_by_hash(session: AsyncSession, key_hash: str) -> ApiKeyRow | None:
    """The active key with that hash, for a bot request."""
    result = await session.execute(
        select(ApiKeyRow).where(ApiKeyRow.key_hash == key_hash, ApiKeyRow.revoked_at.is_(None))
    )
    return result.scalar_one_or_none()


def revoke(row: ApiKeyRow, now: datetime) -> None:
    """Marks the key revoked; it stops working at once."""
    row.revoked_at = now


async def list_all(session: AsyncSession, user_id: uuid.UUID) -> list[ApiKeyRow]:
    """Every key of the user, revoked ones included, oldest first (export)."""
    result = await session.execute(
        select(ApiKeyRow).where(ApiKeyRow.user_id == user_id).order_by(ApiKeyRow.created_at)
    )
    return list(result.scalars())
