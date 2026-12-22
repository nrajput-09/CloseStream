"""Persist small shared files without external object storage."""

import sqlalchemy as sa

from alembic import op

revision = "0002_shared_file_contents"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "shared_file_contents",
        sa.Column(
            "file_id", sa.String(48),
            sa.ForeignKey("shared_files.id", ondelete="CASCADE"), primary_key=True,
        ),
        sa.Column("data", sa.LargeBinary(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("shared_file_contents")
