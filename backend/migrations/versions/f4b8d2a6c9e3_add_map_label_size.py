"""add the size of a map's names

Ticket #543: the names on a geographic map (places, areas, subtitles, link
labels) are drawn in one of three sizes for everyone, chosen by the map's
managers. `relationship_maps.label_size` holds it: `small`, `medium` or
`large`.

Every existing map becomes `medium`, the size of before the ticket, so
nothing looks different after the deploy. The column has a server default:
the backend of before the ticket keeps creating and updating maps while this
runs and never names the column. Free and mention maps carry the value and
do not use it.

The downgrade drops the column: a map goes back to the one size.

Revision ID: f4b8d2a6c9e3
Revises: e2c9f5a7d1b4
Create Date: 2026-12-31 12:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f4b8d2a6c9e3"
down_revision: Union[str, Sequence[str], None] = "e2c9f5a7d1b4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLE = "relationship_maps"
_CHECK = "ck_relationship_maps_label_size"


def upgrade() -> None:
    op.add_column(
        _TABLE,
        sa.Column("label_size", sa.String(length=8), nullable=False, server_default="medium"),
    )
    op.create_check_constraint(_CHECK, _TABLE, "label_size IN ('small', 'medium', 'large')")


def downgrade() -> None:
    op.drop_constraint(_CHECK, _TABLE, type_="check")
    op.drop_column(_TABLE, "label_size")
