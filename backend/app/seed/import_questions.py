"""Idempotent CSV question dataset importer for PreliPath."""

import csv
import hashlib
import io
import re
import uuid
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.database import get_session_factory
from app.models.question_bank import Question, QuestionImportBatch, Subject, Topic

DEFAULT_CSV_PATH = Path(
    "/home/naim/WorkSpace/Projects/assessment/markora/MARKORA_BCS_50_MCQ_Dataset.csv"
)
SOURCE_KEY = "markora_bcs_50"

EXPECTED_COLUMNS: tuple[str, ...] = (
    "id",
    "subject",
    "topic",
    "question",
    "option_a",
    "option_b",
    "option_c",
    "option_d",
    "correct_answer",
    "explanation",
)

REQUIRED_NON_EMPTY_COLUMNS: tuple[str, ...] = (
    "id",
    "subject",
    "topic",
    "question",
    "option_a",
    "option_b",
    "option_c",
    "option_d",
    "correct_answer",
)

VALID_ANSWERS: frozenset[str] = frozenset({"A", "B", "C", "D"})

SUBJECT_METADATA: dict[str, tuple[str, int]] = {
    "Bangla Language & Literature": ("বাংলা ভাষা ও সাহিত্য", 1),
    "English Language & Literature": ("ইংরেজি ভাষা ও সাহিত্য", 2),
    "Bangladesh Affairs": ("বাংলাদেশ বিষয়াবলি", 3),
    "International Affairs": ("আন্তর্জাতিক বিষয়াবলি", 4),
    "Geography, Environment & Disaster": ("ভূগোল, পরিবেশ ও দুর্যোগ ব্যবস্থাপনা", 5),
    "General Science": ("সাধারণ বিজ্ঞান", 6),
    "Computer & ICT": ("কম্পিউটার ও তথ্যপ্রযুক্তি", 7),
    "Mathematical Reasoning": ("গাণিতিক যুক্তি", 8),
    "Mental Ability": ("মানসিক দক্ষতা", 9),
    "Ethics & Good Governance": ("নৈতিকতা, মূল্যবোধ ও সুশাসন", 10),
}

_BENGALI_CHAR_RE = re.compile(r"[\u0980-\u09FF]")
_SLUG_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")


@dataclass(frozen=True)
class ImportSummary:
    """Result metrics from a CSV import execution."""

    batch_id: uuid.UUID
    filename: str
    source_key: str
    total_rows: int
    inserted_rows: int
    updated_rows: int
    skipped_rows: int
    failed_rows: int
    subjects_created: int
    topics_created: int
    status: str


def _slugify(value: str) -> str:
    lowered = value.strip().lower().replace("&", " and ")
    slug = _SLUG_NON_ALNUM_RE.sub("-", lowered).strip("-")
    return slug or "item"


def _detect_language(question_text: str) -> str:
    return "bn" if _BENGALI_CHAR_RE.search(question_text) else "en"


def _get_or_create_subject(
    db: Session,
    subject_name: str,
    cache: dict[str, Subject],
) -> tuple[Subject, bool]:
    if subject_name in cache:
        return cache[subject_name], False

    slug = _slugify(subject_name)
    existing = db.scalar(select(Subject).where(Subject.slug == slug))
    if existing is not None:
        cache[subject_name] = existing
        return existing, False

    name_bn, display_order = SUBJECT_METADATA.get(subject_name, (None, 100))
    subject = Subject(
        name=subject_name,
        name_bn=name_bn,
        slug=slug,
        display_order=display_order,
        is_active=True,
    )
    db.add(subject)
    db.flush()
    cache[subject_name] = subject
    return subject, True


def _get_or_create_topic(
    db: Session,
    subject: Subject,
    topic_name: str,
    cache: dict[tuple[uuid.UUID, str], Topic],
) -> tuple[Topic, bool]:
    slug = _slugify(topic_name)
    key = (subject.id, slug)
    if key in cache:
        return cache[key], False

    existing = db.scalar(
        select(Topic).where(Topic.subject_id == subject.id, Topic.slug == slug)
    )
    if existing is not None:
        cache[key] = existing
        return existing, False

    topic = Topic(
        subject_id=subject.id,
        name=topic_name,
        name_bn=None,
        slug=slug,
        is_active=True,
    )
    db.add(topic)
    db.flush()
    cache[key] = topic
    return topic, True


def import_questions_from_csv(
    db: Session,
    csv_path: Path = DEFAULT_CSV_PATH,
    source_key: str = SOURCE_KEY,
    uploaded_by: uuid.UUID | None = None,
) -> ImportSummary:
    """Validate and idempotently import MCQ rows from CSV into PostgreSQL."""
    resolved_path = Path(csv_path)
    if not resolved_path.is_file():
        raise FileNotFoundError(f"CSV dataset file not found: {resolved_path}")

    raw_bytes = resolved_path.read_bytes()
    file_checksum = hashlib.sha256(raw_bytes).hexdigest()

    try:
        decoded_text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError(f"CSV file is not valid UTF-8: {resolved_path}") from exc

    reader = csv.DictReader(io.StringIO(decoded_text))
    if reader.fieldnames is None:
        raise ValueError("CSV file is missing a header row.")

    actual_columns = [col.strip() for col in reader.fieldnames]
    if tuple(actual_columns) != EXPECTED_COLUMNS:
        raise ValueError(
            f"Unexpected CSV columns. Expected {EXPECTED_COLUMNS}, got {tuple(actual_columns)}."
        )

    rows = list(reader)
    batch = QuestionImportBatch(
        filename=resolved_path.name,
        file_checksum=file_checksum,
        source_key=source_key,
        total_rows=len(rows),
        inserted_rows=0,
        updated_rows=0,
        skipped_rows=0,
        failed_rows=0,
        status="pending",
        uploaded_by=uploaded_by,
    )
    db.add(batch)
    db.flush()

    subject_cache: dict[str, Subject] = {}
    topic_cache: dict[tuple[uuid.UUID, str], Topic] = {}
    subjects_created = 0
    topics_created = 0
    inserted_rows = 0
    skipped_rows = 0
    failed_rows = 0

    for row_index, raw_row in enumerate(rows, start=1):
        try:
            row = {
                key: (value.strip() if isinstance(value, str) else "")
                for key, value in raw_row.items()
            }
            for req_col in REQUIRED_NON_EMPTY_COLUMNS:
                if not row.get(req_col):
                    raise ValueError(
                        f"Row {row_index}: missing required column '{req_col}'."
                    )

            external_id = row["id"]
            correct_answer = row["correct_answer"].upper()
            if correct_answer not in VALID_ANSWERS:
                raise ValueError(
                    f"Row {row_index} (id={external_id}): invalid correct_answer '{correct_answer}'."
                )

            existing_question = db.scalar(
                select(Question).where(
                    Question.source_key == source_key,
                    Question.source_external_id == external_id,
                )
            )
            if existing_question is not None:
                skipped_rows += 1
                continue

            subject, sub_created = _get_or_create_subject(
                db, row["subject"], subject_cache
            )
            if sub_created:
                subjects_created += 1

            topic, top_created = _get_or_create_topic(
                db, subject, row["topic"], topic_cache
            )
            if top_created:
                topics_created += 1

            question = Question(
                topic_id=topic.id,
                source_key=source_key,
                source_external_id=external_id,
                import_batch_id=batch.id,
                question_text=row["question"],
                option_a=row["option_a"],
                option_b=row["option_b"],
                option_c=row["option_c"],
                option_d=row["option_d"],
                correct_option=correct_answer,
                explanation=row["explanation"] or None,
                language=_detect_language(row["question"]),
                difficulty=None,
                is_active=True,
                created_by=uploaded_by,
                updated_by=uploaded_by,
            )
            db.add(question)
            inserted_rows += 1
        except Exception:
            failed_rows += 1
            raise

    batch.inserted_rows = inserted_rows
    batch.skipped_rows = skipped_rows
    batch.failed_rows = failed_rows
    batch.status = "completed" if failed_rows == 0 else "partial"
    db.commit()

    return ImportSummary(
        batch_id=batch.id,
        filename=batch.filename,
        source_key=source_key,
        total_rows=batch.total_rows,
        inserted_rows=inserted_rows,
        updated_rows=0,
        skipped_rows=skipped_rows,
        failed_rows=failed_rows,
        subjects_created=subjects_created,
        topics_created=topics_created,
        status=batch.status,
    )


def main() -> int:
    """CLI entry point for importing the official 50-question CSV dataset."""
    session_factory = get_session_factory()
    with session_factory() as db:
        summary = import_questions_from_csv(db)
    print(
        "CSV import completed:",
        f"batch_id={summary.batch_id},",
        f"total={summary.total_rows},",
        f"inserted={summary.inserted_rows},",
        f"skipped={summary.skipped_rows},",
        f"failed={summary.failed_rows},",
        f"subjects_created={summary.subjects_created},",
        f"topics_created={summary.topics_created}",
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
