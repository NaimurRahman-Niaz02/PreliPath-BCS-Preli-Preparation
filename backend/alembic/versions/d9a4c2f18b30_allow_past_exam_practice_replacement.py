"""allow_past_exam_practice_replacement

Revision ID: d9a4c2f18b30
Revises: f6f06b471ef2
Create Date: 2027-01-02 16:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
from sqlalchemy import text


# revision identifiers, used by Alembic.
revision: str = "d9a4c2f18b30"
down_revision: Union[str, Sequence[str], None] = "f6f06b471ef2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Allow an in-progress practice attempt while preserving prior completed result until submission."""
    op.drop_index(
        "uq_exam_attempts_one_per_daily_occurrence",
        table_name="exam_attempts",
    )
    op.create_index(
        "uq_exam_attempts_one_per_daily_occurrence",
        "exam_attempts",
        ["user_id", "exam_id", "occurrence_date"],
        unique=True,
        postgresql_where=text(
            "occurrence_date IS NOT NULL AND status IN ('submitted', 'auto_submitted')"
        ),
    )


def downgrade() -> None:
    """Restore original daily occurrence unique index."""
    op.drop_index(
        "uq_exam_attempts_one_per_daily_occurrence",
        table_name="exam_attempts",
    )
    op.create_index(
        "uq_exam_attempts_one_per_daily_occurrence",
        "exam_attempts",
        ["user_id", "exam_id", "occurrence_date"],
        unique=True,
        postgresql_where=text("occurrence_date IS NOT NULL AND status != 'cancelled'"),
    )
