"""Authoritative database context builder for AI question explanations."""

from dataclasses import dataclass
from typing import Literal
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.learning import MistakeVaultItem, MistakeVaultReview
from app.models.question_bank import Question, Subject, Topic
from app.models.user import User

VALID_OPTIONS: frozenset[str] = frozenset({"A", "B", "C", "D"})


class AIDomainError(Exception):
    """Structured domain exception for AI lookup, authz, and entitlement errors."""

    def __init__(
        self,
        message: str,
        *,
        code: str,
        status_code: int,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


@dataclass(frozen=True)
class QuestionExplanationContext:
    """Verified database/snapshot context passed to prompt templates and response builders."""

    source: Literal["practice", "mistake_vault"]
    question_id: uuid.UUID
    vault_item_id: uuid.UUID | None
    review_id: uuid.UUID | None
    subject_name: str
    topic_name: str
    question_text: str
    options: dict[str, str]
    correct_answer: Literal["A", "B", "C", "D"]
    selected_answer: Literal["A", "B", "C", "D"] | None
    is_selected_correct: bool
    static_explanation: str | None
    language: Literal["bn", "en"]
    exam_name: str | None = None
    exam_year: int | None = None
    difficulty: str | None = None


def _build_practice_context(
    db: Session,
    *,
    question_id: uuid.UUID,
    selected_answer: str,
    language: Literal["bn", "en"],
) -> QuestionExplanationContext:
    normalized_answer = selected_answer.strip().upper()
    if normalized_answer not in VALID_OPTIONS:
        raise AIDomainError(
            "অনুগ্রহ করে A, B, C বা D থেকে একটি সঠিক বিকল্প নির্বাচন করুন।",
            code="invalid_option",
            status_code=422,
        )

    question = db.scalar(
        select(Question)
        .options(joinedload(Question.subject), joinedload(Question.topic))
        .join(Topic, Topic.id == Question.topic_id)
        .join(Subject, Subject.id == Question.subject_id)
        .where(
            Question.id == question_id,
            Question.is_active.is_(True),
            Topic.is_active.is_(True),
            Subject.is_active.is_(True),
        )
    )
    if question is None:
        raise AIDomainError(
            "প্রশ্নটি পাওয়া যায়নি বা বর্তমানে নিষ্ক্রিয় রয়েছে।",
            code="question_not_found",
            status_code=404,
        )

    correct_answer = question.correct_option.strip().upper()
    if correct_answer not in VALID_OPTIONS:
        raise AIDomainError(
            "প্রশ্নটির সঠিক উত্তর পাওয়া যায়নি।",
            code="missing_answer_reference",
            status_code=500,
        )

    subject = question.subject
    topic = question.topic
    subject_name = (
        (subject.name_bn or subject.name) if subject is not None else "সাধারণ বিষয়"
    )
    topic_name = (topic.name_bn or topic.name) if topic is not None else "সাধারণ টপিক"

    options = {
        key: val
        for key, val in {
            "A": question.option_a,
            "B": question.option_b,
            "C": question.option_c,
            "D": question.option_d,
        }.items()
        if val
    }

    return QuestionExplanationContext(
        source="practice",
        question_id=question.id,
        vault_item_id=None,
        review_id=None,
        subject_name=subject_name,
        topic_name=topic_name,
        question_text=question.question_text,
        options=options,
        correct_answer=correct_answer,  # type: ignore[arg-type]
        selected_answer=normalized_answer,  # type: ignore[arg-type]
        is_selected_correct=(normalized_answer == correct_answer),
        static_explanation=question.explanation,
        language=language,
        exam_name=question.exam_name,
        exam_year=question.exam_year,
        difficulty=question.difficulty,
    )


def _build_mistake_vault_context(
    db: Session,
    user: User,
    *,
    vault_item_id: uuid.UUID,
    review_id: uuid.UUID,
    language: Literal["bn", "en"],
) -> QuestionExplanationContext:
    item = db.scalar(
        select(MistakeVaultItem)
        .options(
            joinedload(MistakeVaultItem.question).joinedload(Question.subject),
            joinedload(MistakeVaultItem.question).joinedload(Question.topic),
        )
        .where(
            MistakeVaultItem.id == vault_item_id,
            MistakeVaultItem.user_id == user.id,
        )
    )
    if item is None:
        raise AIDomainError(
            "ভুলের খাতার প্রশ্নটি পাওয়া যায়নি।",
            code="vault_item_not_found",
            status_code=404,
        )

    review = db.scalar(
        select(MistakeVaultReview).where(
            MistakeVaultReview.id == review_id,
            MistakeVaultReview.vault_item_id == item.id,
        )
    )
    if review is None:
        raise AIDomainError(
            "নির্বাচিত অনুশীলন প্রচেষ্টাটি পাওয়া যায়নি।",
            code="review_not_found",
            status_code=404,
        )

    q = item.question
    has_snap = item.question_text_snapshot is not None

    question_text = (
        item.question_text_snapshot
        if has_snap and item.question_text_snapshot is not None
        else (q.question_text if q is not None else "")
    )
    raw_options = {
        "A": (
            item.option_a_snapshot
            if has_snap and item.option_a_snapshot is not None
            else (q.option_a if q is not None else "")
        ),
        "B": (
            item.option_b_snapshot
            if has_snap and item.option_b_snapshot is not None
            else (q.option_b if q is not None else "")
        ),
        "C": (
            item.option_c_snapshot
            if has_snap and item.option_c_snapshot is not None
            else (q.option_c if q is not None else "")
        ),
        "D": (
            item.option_d_snapshot
            if has_snap and item.option_d_snapshot is not None
            else (q.option_d if q is not None else "")
        ),
    }
    options = {k: v for k, v in raw_options.items() if v}

    raw_correct = (
        item.correct_answer_snapshot
        if item.correct_answer_snapshot is not None
        else (q.correct_option if q is not None else "")
    )
    correct_answer = raw_correct.strip().upper()
    if correct_answer not in VALID_OPTIONS:
        raise AIDomainError(
            "প্রশ্নটির সঠিক উত্তর পাওয়া যায়নি।",
            code="missing_answer_reference",
            status_code=500,
        )

    static_explanation = (
        item.explanation_snapshot
        if has_snap
        else (q.explanation if q is not None else None)
    )

    subject = q.subject if q is not None else None
    topic = q.topic if q is not None else None
    subject_name = (
        item.subject_name_snapshot
        if item.subject_name_snapshot is not None
        else (
            (subject.name_bn or subject.name)
            if subject is not None
            else "সাধারণ বিষয়"
        )
    )
    topic_name = (
        item.topic_name_snapshot
        if item.topic_name_snapshot is not None
        else (
            (topic.name_bn or topic.name)
            if topic is not None
            else "সাধারণ টপিক"
        )
    )

    raw_selected = review.selected_answer.strip().upper() if review.selected_answer else None
    selected_answer: Literal["A", "B", "C", "D"] | None = (
        raw_selected if raw_selected in VALID_OPTIONS else None  # type: ignore[assignment]
    )
    is_selected_correct = bool(
        selected_answer is not None and selected_answer == correct_answer
    )

    return QuestionExplanationContext(
        source="mistake_vault",
        question_id=item.question_id,
        vault_item_id=item.id,
        review_id=review.id,
        subject_name=subject_name,
        topic_name=topic_name,
        question_text=question_text,
        options=options,
        correct_answer=correct_answer,  # type: ignore[arg-type]
        selected_answer=selected_answer,
        is_selected_correct=is_selected_correct,
        static_explanation=static_explanation,
        language=language,
        exam_name=q.exam_name if q is not None else None,
        exam_year=q.exam_year if q is not None else None,
        difficulty=q.difficulty if q is not None else None,
    )


def build_question_explanation_context(
    db: Session,
    user: User,
    *,
    source: Literal["practice", "mistake_vault"],
    question_id: uuid.UUID | None = None,
    selected_answer: str | None = None,
    vault_item_id: uuid.UUID | None = None,
    review_id: uuid.UUID | None = None,
    language: Literal["bn", "en"] = "bn",
) -> QuestionExplanationContext:
    """Resolve and validate authoritative question context from PostgreSQL."""
    if source == "practice":
        if question_id is None or not selected_answer:
            raise AIDomainError(
                "অনুগ্রহ করে প্রশ্ন এবং নির্বাচিত উত্তর প্রদান করুন।",
                code="invalid_request",
                status_code=422,
            )
        return _build_practice_context(
            db,
            question_id=question_id,
            selected_answer=selected_answer,
            language=language,
        )

    if source == "mistake_vault":
        if vault_item_id is None or review_id is None:
            raise AIDomainError(
                "ভুলের খাতার আইটেম এবং অনুশীলন প্রচেষ্টার তথ্য প্রয়োজন।",
                code="invalid_request",
                status_code=422,
            )
        return _build_mistake_vault_context(
            db,
            user,
            vault_item_id=vault_item_id,
            review_id=review_id,
            language=language,
        )

    raise AIDomainError(
        "অসমর্থিত উৎস নির্বাচন করা হয়েছে।",
        code="invalid_source",
        status_code=422,
    )
