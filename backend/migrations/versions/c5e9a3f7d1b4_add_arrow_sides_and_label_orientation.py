"""add arrow sides and label orientation

Ticket #500: each end of a free map's relation can be fixed to a side of its
card or group (`from_side`, `to_side`: `top`, `right`, `bottom`, `left`; null
leaves the point to the board), both labels can follow the relation
(`label_orientation`: `horizontal`, `along`), and a label takes 120
characters instead of 60.

Every existing relation keeps automatic ends and horizontal labels. The side
columns are nullable and the orientation has a server default, and a wider
`varchar` rewrites nothing, so the backend of before the ticket keeps writing
relations while this runs. Geographic links are not touched.

The downgrade cuts the labels written since back to 60 characters.

Revision ID: c5e9a3f7d1b4
Revises: a7c3e9f1d5b8
Create Date: 2026-12-22 12:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "c5e9a3f7d1b4"
down_revision: Union[str, Sequence[str], None] = "a7c3e9f1d5b8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLE = "relationship_map_arrows"
_SIDES = "('top', 'right', 'bottom', 'left')"
_LABELS = ("label", "reverse_label")


def upgrade() -> None:
    for name in ("from_side", "to_side"):
        op.add_column(_TABLE, sa.Column(name, sa.String(length=10), nullable=True))
        op.create_check_constraint(
            f"ck_{_TABLE}_{name}", _TABLE, f"{name} IS NULL OR {name} IN {_SIDES}"
        )
    op.add_column(
        _TABLE,
        sa.Column(
            "label_orientation",
            sa.String(length=10),
            nullable=False,
            server_default="horizontal",
        ),
    )
    op.create_check_constraint(
        f"ck_{_TABLE}_label_orientation", _TABLE, "label_orientation IN ('horizontal', 'along')"
    )
    for name in _LABELS:
        op.alter_column(
            _TABLE,
            name,
            existing_type=sa.String(length=60),
            type_=sa.String(length=120),
            existing_nullable=True,
        )


def downgrade() -> None:
    for name in _LABELS:
        op.execute(f"UPDATE {_TABLE} SET {name} = left({name}, 60) WHERE length({name}) > 60")
        op.alter_column(
            _TABLE,
            name,
            existing_type=sa.String(length=120),
            type_=sa.String(length=60),
            existing_nullable=True,
        )
    op.drop_constraint(f"ck_{_TABLE}_label_orientation", _TABLE, type_="check")
    op.drop_column(_TABLE, "label_orientation")
    for name in ("to_side", "from_side"):
        op.drop_constraint(f"ck_{_TABLE}_{name}", _TABLE, type_="check")
        op.drop_column(_TABLE, name)
