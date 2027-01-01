"""add_subject_id_and_question_number_to_questions

Revision ID: fc0860774ac4
Revises: 6f4ff3fd0712
Create Date: 2027-01-01 19:05:42.284715

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'fc0860774ac4'
down_revision: Union[str, Sequence[str], None] = '6f4ff3fd0712'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('questions', sa.Column('subject_id', sa.UUID(), nullable=True))
    op.add_column('questions', sa.Column('question_number', sa.Integer(), nullable=True))

    op.execute(
        """
        UPDATE questions AS q
        SET subject_id = t.subject_id
        FROM topics AS t
        WHERE q.topic_id = t.id
        """
    )
    op.execute(
        """
        WITH numbered AS (
            SELECT
                id,
                ROW_NUMBER() OVER (
                    PARTITION BY subject_id
                    ORDER BY
                        CASE
                            WHEN source_external_id ~ '^[0-9]+$' THEN source_external_id::bigint
                            ELSE 9223372036854775807
                        END ASC,
                        created_at ASC,
                        id ASC
                ) AS seq_num
            FROM questions
        )
        UPDATE questions AS q
        SET question_number = numbered.seq_num
        FROM numbered
        WHERE q.id = numbered.id
        """
    )

    op.alter_column('questions', 'subject_id', nullable=False)
    op.alter_column('questions', 'question_number', nullable=False)

    op.create_index('ix_questions_subject_id_active_number', 'questions', ['subject_id', 'is_active', 'question_number'], unique=False)
    op.create_unique_constraint('uq_questions_subject_id_question_number', 'questions', ['subject_id', 'question_number'])
    op.create_check_constraint(op.f('ck_questions_question_number_positive'), 'questions', 'question_number > 0')
    op.create_foreign_key(op.f('fk_questions_subject_id_subjects'), 'questions', 'subjects', ['subject_id'], ['id'], ondelete='RESTRICT')


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(op.f('fk_questions_subject_id_subjects'), 'questions', type_='foreignkey')
    op.drop_constraint(op.f('ck_questions_question_number_positive'), 'questions', type_='check')
    op.drop_constraint('uq_questions_subject_id_question_number', 'questions', type_='unique')
    op.drop_index('ix_questions_subject_id_active_number', table_name='questions')
    op.drop_column('questions', 'question_number')
    op.drop_column('questions', 'subject_id')
