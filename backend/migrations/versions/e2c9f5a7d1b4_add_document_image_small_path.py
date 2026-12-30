"""add the small copy of a Document image

Ticket #534: every Document image has a second file, at most 640 px, that the
lists download instead of the full one. `small_path` is where it lives in the
images bucket; it equals `storage_path` when the image is already that small.
Null on every existing image until the backend's job makes the copies
(`app/db/small_images.py`), and the lists then show the full file. The backend
of before the ticket ignores the column.

The downgrade hands the copies to the Storage sweep, or nothing would ever
remove them. Going back to a backend of before the ticket needs it too
(`alembic downgrade d8b3e6f1a4c7`): that backend deletes an image's full file
and leaves the copy.

Revision ID: e2c9f5a7d1b4
Revises: d8b3e6f1a4c7
Create Date: 2026-12-30 12:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e2c9f5a7d1b4"
down_revision: Union[str, Sequence[str], None] = "d8b3e6f1a4c7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("document_images", sa.Column("small_path", sa.String(500), nullable=True))


def downgrade() -> None:
    op.execute(
        "INSERT INTO storage_cleanup (storage_path)"
        " SELECT DISTINCT small_path FROM document_images WHERE small_path <> storage_path"
        " ON CONFLICT DO NOTHING"
    )
    op.drop_column("document_images", "small_path")
