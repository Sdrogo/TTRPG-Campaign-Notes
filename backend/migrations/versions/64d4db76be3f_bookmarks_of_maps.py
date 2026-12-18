"""bookmarks of maps

Ticket #467 (D-54, FR-D17): a bookmark points to a Document or to a map
(free or geographic), never both. `bookmarks.map_id` goes with its map
(`ON DELETE CASCADE`), like `document_id` with its Document; `document_id`
becomes nullable and a check keeps exactly one of the two set. One bookmark
per member and map, as per member and Document. No new table, so RLS and
the deny policy of `bookmarks` already cover the column.

Revision ID: 64d4db76be3f
Revises: b7e2c9d4a1f6
Create Date: 2026-12-17 10:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "64d4db76be3f"
down_revision: Union[str, Sequence[str], None] = "b7e2c9d4a1f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column("bookmarks", sa.Column("map_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        "fk_bookmarks_map_id",
        "bookmarks",
        "relationship_maps",
        ["map_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_index(op.f("ix_bookmarks_map_id"), "bookmarks", ["map_id"])
    op.create_unique_constraint("uq_bookmarks_user_map", "bookmarks", ["user_id", "map_id"])
    op.alter_column("bookmarks", "document_id", existing_type=sa.UUID(), nullable=True)
    op.create_check_constraint(
        "ck_bookmarks_one_target", "bookmarks", "(document_id IS NULL) <> (map_id IS NULL)"
    )


def downgrade() -> None:
    """Downgrade schema. Map bookmarks can't exist without the column, so
    they go first."""
    op.execute("DELETE FROM bookmarks WHERE map_id IS NOT NULL")
    op.drop_constraint("ck_bookmarks_one_target", "bookmarks", type_="check")
    op.alter_column("bookmarks", "document_id", existing_type=sa.UUID(), nullable=False)
    op.drop_constraint("uq_bookmarks_user_map", "bookmarks", type_="unique")
    op.drop_index(op.f("ix_bookmarks_map_id"), table_name="bookmarks")
    op.drop_constraint("fk_bookmarks_map_id", "bookmarks", type_="foreignkey")
    op.drop_column("bookmarks", "map_id")
