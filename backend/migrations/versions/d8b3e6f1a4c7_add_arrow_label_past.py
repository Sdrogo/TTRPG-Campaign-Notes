"""add how far past an end of its relation a label sits

Ticket #519: a label dropped past an end of a free map's relation stays there.
`label_past` and `reverse_label_past` hold how far, in board pixels (0 to
2000), each label sits past the end its position names (0 or 1), straight on
from the line between the relation's two ends.

Both are null on every existing relation, whose labels stay where they are.
The backend of before the ticket keeps writing relations while this runs: it
leaves the columns alone, so the checks look at nothing but their own column.
Geographic links are not touched.

The downgrade puts the labels past an end back beside it, and takes the new
values out of the relations kept after a deletion, which the backend of before
the ticket could not read.

Revision ID: d8b3e6f1a4c7
Revises: b6d1f4a8c3e7
Create Date: 2026-12-28 12:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "d8b3e6f1a4c7"
down_revision: Union[str, Sequence[str], None] = "b6d1f4a8c3e7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLE = "relationship_map_arrows"
_COLUMNS = ("label_past", "reverse_label_past")


def upgrade() -> None:
    for name in _COLUMNS:
        op.add_column(_TABLE, sa.Column(name, sa.Float(), nullable=True))
        op.create_check_constraint(
            f"ck_{_TABLE}_{name}", _TABLE, f"{name} IS NULL OR ({name} >= 0 AND {name} <= 2000)"
        )


def downgrade() -> None:
    op.execute(
        "UPDATE relationship_map_lost_arrows"
        " SET content = content - 'label_past' - 'reverse_label_past'"
    )
    for name in reversed(_COLUMNS):
        op.drop_constraint(f"ck_{_TABLE}_{name}", _TABLE, type_="check")
        op.drop_column(_TABLE, name)
