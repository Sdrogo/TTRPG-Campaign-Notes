"""add bookmarks

Ticket #450 (D-54, FR-D17): each member's bookmarks of a Room's Documents
(`bookmarks`) and their own groups (`bookmark_groups`). A bookmark sits in
the fixed "Spotlighted by the Master" group (`spotlight`), in one group, or
in none, ordered by `position`; `spotlighted_at` is when a Master's spotlight
added it. A composite foreign key keeps a bookmark's group the same member's
and Room's (security review of PR #451). Both go with the Room; a bookmark goes with its Document, and a
group's deletion only ungroups its bookmarks. `user_id` has no foreign key,
like every user reference: the API deletes the rows when the member leaves
the Room, and `erase_personal_rows` when the account goes. Backend-only like
every table in `public`: RLS on plus the explicit deny policy for the client
roles.

Revision ID: b7e2c9d4a1f6
Revises: c4f8a1d6e2b9
Create Date: 2026-12-14 16:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b7e2c9d4a1f6"
down_revision: Union[str, Sequence[str], None] = "c4f8a1d6e2b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_NEW_TABLES = ("bookmark_groups", "bookmarks")


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "bookmark_groups",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("room_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("name", sa.String(length=60), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["room_id"], ["rooms.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("id", "user_id", "room_id", name="uq_bookmark_groups_id_user_room"),
    )
    op.create_index("ix_bookmark_groups_room_id_user_id", "bookmark_groups", ["room_id", "user_id"])
    op.create_index(op.f("ix_bookmark_groups_user_id"), "bookmark_groups", ["user_id"])
    op.create_table(
        "bookmarks",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("room_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("document_id", sa.UUID(), nullable=False),
        sa.Column("group_id", sa.UUID(), nullable=True),
        sa.Column("spotlight", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("spotlighted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "NOT (spotlight AND group_id IS NOT NULL)", name="ck_bookmarks_one_place"
        ),
        sa.ForeignKeyConstraint(["room_id"], ["rooms.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"], ondelete="CASCADE"),
        # A bookmark's group is its own member's, in its Room; deleting the
        # group clears only `group_id` (column list: Postgres 15+).
        sa.ForeignKeyConstraint(
            ["group_id", "user_id", "room_id"],
            ["bookmark_groups.id", "bookmark_groups.user_id", "bookmark_groups.room_id"],
            name="fk_bookmarks_group_same_member",
            ondelete="SET NULL (group_id)",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "document_id", name="uq_bookmarks_user_document"),
    )
    op.create_index("ix_bookmarks_room_id_user_id", "bookmarks", ["room_id", "user_id"])
    op.create_index(op.f("ix_bookmarks_document_id"), "bookmarks", ["document_id"])
    op.create_index(op.f("ix_bookmarks_group_id"), "bookmarks", ["group_id"])
    for table in _NEW_TABLES:
        op.execute(f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY backend_only_deny_clients ON public.{table} "
            "AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)"
        )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("bookmarks")
    op.drop_table("bookmark_groups")
