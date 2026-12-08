"""add users.document_layout

Ticket `86 - Document columns.md`: how a user's Document pages are laid
out, chosen on the Account page. Null is the default (two balanced columns
on wide screens); 'single' keeps one column.

Revision ID: a6d3f8c2e5b1
Revises: b8e2d5f1a3c7
Create Date: 2026-12-08 00:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a6d3f8c2e5b1"
down_revision: Union[str, Sequence[str], None] = "b8e2d5f1a3c7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column("users", sa.Column("document_layout", sa.String(length=10), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("users", "document_layout")
