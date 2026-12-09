"""add api_keys

Ticket `89 - Ex Libris key for Elder Bot.md`: personal read-only keys for
apps and bots, created on the Account page. Only the key's sha256 is stored
(unique, it is how a request finds its key), with the shown prefix, a name,
and when it was last used or revoked. `user_id` has no foreign key, like
every user reference (architecture.md -> Backend Data Access); the rows go
with the account (`erase_personal_rows`). Backend-only like every table in
`public`: RLS on plus the explicit deny policy for the client roles.

Revision ID: c4f8a1d6e2b9
Revises: a6d3f8c2e5b1
Create Date: 2026-12-09 00:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c4f8a1d6e2b9"
down_revision: Union[str, Sequence[str], None] = "a6d3f8c2e5b1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "api_keys",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("name", sa.String(length=60), nullable=False),
        sa.Column("prefix", sa.String(length=16), nullable=False),
        sa.Column("key_hash", sa.String(length=64), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("key_hash"),
    )
    op.create_index(op.f("ix_api_keys_user_id"), "api_keys", ["user_id"], unique=False)
    op.execute("ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY backend_only_deny_clients ON public.api_keys "
        "AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f("ix_api_keys_user_id"), table_name="api_keys")
    op.drop_table("api_keys")
