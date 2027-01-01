"""add_question_snapshots_to_mistake_vault_items

Revision ID: bac49274816a
Revises: 8710b3d79308
Create Date: 2027-01-02 00:14:47.904864

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'bac49274816a'
down_revision: Union[str, Sequence[str], None] = '8710b3d79308'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('mistake_vault_items', sa.Column('subject_id_snapshot', sa.UUID(), nullable=True))
    op.add_column('mistake_vault_items', sa.Column('topic_id_snapshot', sa.UUID(), nullable=True))
    op.add_column('mistake_vault_items', sa.Column('subject_name_snapshot', sa.String(length=150), nullable=True))
    op.add_column('mistake_vault_items', sa.Column('topic_name_snapshot', sa.String(length=150), nullable=True))
    op.add_column('mistake_vault_items', sa.Column('question_number_snapshot', sa.Integer(), nullable=True))
    op.add_column('mistake_vault_items', sa.Column('question_text_snapshot', sa.Text(), nullable=True))
    op.add_column('mistake_vault_items', sa.Column('option_a_snapshot', sa.Text(), nullable=True))
    op.add_column('mistake_vault_items', sa.Column('option_b_snapshot', sa.Text(), nullable=True))
    op.add_column('mistake_vault_items', sa.Column('option_c_snapshot', sa.Text(), nullable=True))
    op.add_column('mistake_vault_items', sa.Column('option_d_snapshot', sa.Text(), nullable=True))
    op.add_column('mistake_vault_items', sa.Column('correct_answer_snapshot', sa.CHAR(length=1), nullable=True))
    op.add_column('mistake_vault_items', sa.Column('explanation_snapshot', sa.Text(), nullable=True))
    op.create_check_constraint(
        op.f('ck_mistake_vault_items_correct_answer_snapshot'),
        'mistake_vault_items',
        "correct_answer_snapshot IS NULL OR correct_answer_snapshot IN ('A', 'B', 'C', 'D')",
    )

    op.execute(
        """
        WITH latest_exam_snapshot AS (
            SELECT DISTINCT ON (ea.user_id, eaq.question_id)
                ea.user_id,
                eaq.question_id,
                eaq.subject_id,
                eaq.topic_id,
                eaq.subject_name_snapshot,
                eaq.topic_name_snapshot,
                eaq.question_text_snapshot,
                eaq.option_a_snapshot,
                eaq.option_b_snapshot,
                eaq.option_c_snapshot,
                eaq.option_d_snapshot,
                eaq.correct_answer_snapshot,
                eaq.explanation_snapshot
            FROM exam_attempt_questions AS eaq
            JOIN exam_attempts AS ea ON ea.id = eaq.attempt_id
            WHERE eaq.result_status IN ('incorrect', 'unanswered')
            ORDER BY ea.user_id, eaq.question_id, ea.submitted_at ASC NULLS LAST, ea.created_at ASC
        )
        UPDATE mistake_vault_items AS mvi
        SET
            subject_id_snapshot = COALESCE(mvi.subject_id_snapshot, les.subject_id),
            topic_id_snapshot = COALESCE(mvi.topic_id_snapshot, les.topic_id),
            subject_name_snapshot = COALESCE(mvi.subject_name_snapshot, les.subject_name_snapshot),
            topic_name_snapshot = COALESCE(mvi.topic_name_snapshot, les.topic_name_snapshot),
            question_text_snapshot = COALESCE(mvi.question_text_snapshot, les.question_text_snapshot),
            option_a_snapshot = COALESCE(mvi.option_a_snapshot, les.option_a_snapshot),
            option_b_snapshot = COALESCE(mvi.option_b_snapshot, les.option_b_snapshot),
            option_c_snapshot = COALESCE(mvi.option_c_snapshot, les.option_c_snapshot),
            option_d_snapshot = COALESCE(mvi.option_d_snapshot, les.option_d_snapshot),
            correct_answer_snapshot = COALESCE(mvi.correct_answer_snapshot, les.correct_answer_snapshot),
            explanation_snapshot = COALESCE(mvi.explanation_snapshot, les.explanation_snapshot)
        FROM latest_exam_snapshot AS les
        WHERE mvi.user_id = les.user_id AND mvi.question_id = les.question_id
        """
    )

    op.execute(
        """
        UPDATE mistake_vault_items AS mvi
        SET
            subject_id_snapshot = COALESCE(mvi.subject_id_snapshot, q.subject_id),
            topic_id_snapshot = COALESCE(mvi.topic_id_snapshot, q.topic_id),
            subject_name_snapshot = COALESCE(mvi.subject_name_snapshot, COALESCE(s.name_bn, s.name)),
            topic_name_snapshot = COALESCE(mvi.topic_name_snapshot, COALESCE(t.name_bn, t.name)),
            question_number_snapshot = COALESCE(mvi.question_number_snapshot, q.question_number),
            question_text_snapshot = COALESCE(mvi.question_text_snapshot, q.question_text),
            option_a_snapshot = COALESCE(mvi.option_a_snapshot, q.option_a),
            option_b_snapshot = COALESCE(mvi.option_b_snapshot, q.option_b),
            option_c_snapshot = COALESCE(mvi.option_c_snapshot, q.option_c),
            option_d_snapshot = COALESCE(mvi.option_d_snapshot, q.option_d),
            correct_answer_snapshot = COALESCE(mvi.correct_answer_snapshot, q.correct_option),
            explanation_snapshot = CASE
                WHEN mvi.question_text_snapshot IS NULL THEN q.explanation
                ELSE mvi.explanation_snapshot
            END
        FROM questions AS q
        LEFT JOIN subjects AS s ON s.id = q.subject_id
        LEFT JOIN topics AS t ON t.id = q.topic_id
        WHERE mvi.question_id = q.id
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(op.f('ck_mistake_vault_items_correct_answer_snapshot'), 'mistake_vault_items', type_='check')
    op.drop_column('mistake_vault_items', 'explanation_snapshot')
    op.drop_column('mistake_vault_items', 'correct_answer_snapshot')
    op.drop_column('mistake_vault_items', 'option_d_snapshot')
    op.drop_column('mistake_vault_items', 'option_c_snapshot')
    op.drop_column('mistake_vault_items', 'option_b_snapshot')
    op.drop_column('mistake_vault_items', 'option_a_snapshot')
    op.drop_column('mistake_vault_items', 'question_text_snapshot')
    op.drop_column('mistake_vault_items', 'question_number_snapshot')
    op.drop_column('mistake_vault_items', 'topic_name_snapshot')
    op.drop_column('mistake_vault_items', 'subject_name_snapshot')
    op.drop_column('mistake_vault_items', 'topic_id_snapshot')
    op.drop_column('mistake_vault_items', 'subject_id_snapshot')
    # ### end Alembic commands ###
