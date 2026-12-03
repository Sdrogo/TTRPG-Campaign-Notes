"""retro lines & veils link, longer column titles

Spec `82 - Retro without Lines and Veils.md`: a Retro step can be unlinked
from Lines & Veils (`session_zero_modules.lines_veils_linked`, true for
every existing step), and Retro column titles are no longer capped at 60
characters by the column type (`session_zero_columns.title` becomes `text`;
the domain caps it at 500). Additive.

Revision ID: b8e2d5f1a3c7
Revises: a1b4d7e2c9f6
Create Date: 2026-12-03 14:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b8e2d5f1a3c7'
down_revision: Union[str, Sequence[str], None] = 'a1b4d7e2c9f6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'session_zero_modules',
        sa.Column(
            'lines_veils_linked', sa.Boolean(), server_default=sa.text('true'), nullable=False
        ),
    )
    op.alter_column(
        'session_zero_columns',
        'title',
        existing_type=sa.String(length=60),
        type_=sa.Text(),
        existing_nullable=False,
    )


def downgrade() -> None:
    """Downgrade schema: titles longer than 60 characters are cut."""
    op.execute(
        "UPDATE session_zero_columns SET title = left(title, 60) WHERE length(title) > 60"
    )
    op.alter_column(
        'session_zero_columns',
        'title',
        existing_type=sa.Text(),
        type_=sa.String(length=60),
        existing_nullable=False,
    )
    op.drop_column('session_zero_modules', 'lines_veils_linked')
