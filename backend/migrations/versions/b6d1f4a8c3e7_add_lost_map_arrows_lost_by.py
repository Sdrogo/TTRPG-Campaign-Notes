"""add who lost a map arrow

Ticket #510: `relationship_map_lost_arrows.lost_by`, the member whose deletion
took the relation away. A group's id sent again by anyone else but a Master
doesn't bring the relation back.

Nullable: the backend of before the ticket keeps writing rows without it while
this runs, and a relation kept without it comes back to a group only through a
Master. Such rows last a day.

Revision ID: b6d1f4a8c3e7
Revises: e4b8d2f6a1c9
Create Date: 2026-12-23 18:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "b6d1f4a8c3e7"
down_revision: Union[str, Sequence[str], None] = "e4b8d2f6a1c9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("relationship_map_lost_arrows", sa.Column("lost_by", sa.UUID(), nullable=True))


def downgrade() -> None:
    op.drop_column("relationship_map_lost_arrows", "lost_by")
