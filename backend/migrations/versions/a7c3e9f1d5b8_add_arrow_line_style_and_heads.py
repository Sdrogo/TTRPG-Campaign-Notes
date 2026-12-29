"""add arrow line style and heads

Ticket #499: a free map's relation has a line style (`solid`, `dashed`,
`dotted`) and one arrowhead shape per end (`head` at its `to` end,
`reverse_head` at its `from` end: `filled`, `open`, `dot`). Every existing
relation becomes solid with filled arrowheads, which is how they were all
drawn but the Master-only ones: those were dashed only as their mark, stay
Master only (`master_only` is not touched) and are now marked by an icon.

The columns are NOT NULL with a server default, so the backend of before the
ticket keeps writing relations while this runs.

Revision ID: a7c3e9f1d5b8
Revises: 64d4db76be3f
Create Date: 2026-12-21 12:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a7c3e9f1d5b8"
down_revision: Union[str, Sequence[str], None] = "64d4db76be3f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_COLUMNS = (
    ("line_style", "solid", "line_style IN ('solid', 'dashed', 'dotted')"),
    ("head", "filled", "head IN ('filled', 'open', 'dot')"),
    ("reverse_head", "filled", "reverse_head IN ('filled', 'open', 'dot')"),
)


def upgrade() -> None:
    for name, default, check in _COLUMNS:
        op.add_column(
            "relationship_map_arrows",
            sa.Column(name, sa.String(length=10), nullable=False, server_default=default),
        )
        op.create_check_constraint(
            f"ck_relationship_map_arrows_{name}", "relationship_map_arrows", check
        )


def downgrade() -> None:
    for name, _, _ in reversed(_COLUMNS):
        op.drop_constraint(
            f"ck_relationship_map_arrows_{name}", "relationship_map_arrows", type_="check"
        )
        op.drop_column("relationship_map_arrows", name)
