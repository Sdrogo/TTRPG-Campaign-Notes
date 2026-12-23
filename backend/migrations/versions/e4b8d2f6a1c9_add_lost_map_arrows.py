"""add lost map arrows

Ticket #508: a relation hidden from the member who deletes one of its ends
(Master only, or to a card they can't see) is kept for a day in
`relationship_map_lost_arrows`, so it comes back when that card or group does.
Backend only, like every table: RLS on and the explicit deny policy.

A new, empty table: the backend of before the ticket never reads or writes it.
The downgrade drops it with what it holds.

Revision ID: e4b8d2f6a1c9
Revises: c5e9a3f7d1b4
Create Date: 2026-12-23 12:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "e4b8d2f6a1c9"
down_revision: Union[str, Sequence[str], None] = "c5e9a3f7d1b4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLE = "relationship_map_lost_arrows"


def upgrade() -> None:
    op.create_table(
        _TABLE,
        sa.Column("map_id", sa.UUID(), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("from_document_id", sa.UUID(), nullable=True),
        sa.Column("to_document_id", sa.UUID(), nullable=True),
        sa.Column("from_master_only", sa.Boolean(), nullable=False),
        sa.Column("to_master_only", sa.Boolean(), nullable=False),
        sa.Column("content", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("lost_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["map_id"], ["relationship_maps.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["from_document_id"], ["documents.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["to_document_id"], ["documents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("map_id", "id"),
    )
    for column in ("from_document_id", "to_document_id", "lost_at"):
        op.create_index(op.f(f"ix_{_TABLE}_{column}"), _TABLE, [column], unique=False)
    op.execute(f"ALTER TABLE public.{_TABLE} ENABLE ROW LEVEL SECURITY")
    op.execute(
        f"CREATE POLICY backend_only_deny_clients ON public.{_TABLE} "
        "AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)"
    )


def downgrade() -> None:
    op.drop_table(_TABLE)
