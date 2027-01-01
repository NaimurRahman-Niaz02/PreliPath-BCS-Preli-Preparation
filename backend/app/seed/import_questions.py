"""Idempotent 5-stage CSV question dataset importer for PreliPath."""

import csv
from dataclasses import dataclass
import hashlib
from pathlib import Path
import re
import unicodedata
import uuid

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.db.database import get_session_factory
from app.models.question_bank import Question, QuestionImportBatch, Subject, Topic

DEFAULT_CSV_PATH = Path(
    "/home/naim/WorkSpace/Projects/assessment/markora/MARKORA_BCS_50_MCQ_Dataset.csv"
)
SOURCE_KEY = "markora_bcs_50"

REQUIRED_COLUMNS: tuple[str, ...] = (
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

OPTIONAL_COLUMNS: tuple[str, ...] = (
    "explanation",
    "exam_name",
    "exam_year",
    "question_type",
    "difficulty",
    "language",
)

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

REQUIRED_NON_EMPTY_COLUMNS: tuple[str, ...] = REQUIRED_COLUMNS
VALID_ANSWERS: frozenset[str] = frozenset({"A", "B", "C", "D"})
SUPPORTED_COLUMNS: frozenset[str] = frozenset(REQUIRED_COLUMNS + OPTIONAL_COLUMNS)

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
class RowValidationError:
    """Validation or data-quality failure recorded for a specific CSV row."""

    filename: str
    row_number: int
    external_id: str | None
    reason: str


@dataclass(frozen=True)
class NormalizedQuestionRow:
    """Validated and NFC-normalized question payload ready for deduplication/import."""

    row_number: int
    external_id: str
    subject_name: str
    subject_slug: str
    topic_name: str
    topic_slug: str
    question_text: str
    option_a: str
    option_b: str
    option_c: str
    option_d: str
    correct_option: str
    explanation: str | None
    exam_name: str | None
    exam_year: int | None
    question_type: str
    difficulty: str | None
    language: str
    content_hash: str


@dataclass(frozen=True)
class ImportSummary:
    """Result metrics from a dry-run or committed CSV import execution."""

    batch_id: uuid.UUID | None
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
    dry_run: bool = False
    duplicate_rows: int = 0
    file_checksum: str = ""
    errors: tuple[RowValidationError, ...] = ()


def _slugify(value: str) -> str:
    lowered = value.strip().lower().replace("&", " and ")
    slug = _SLUG_NON_ALNUM_RE.sub("-", lowered).strip("-")
    return slug or "item"


def _detect_language(question_text: str) -> str:
    return "bn" if _BENGALI_CHAR_RE.search(question_text) else "en"


def normalize_text_nfc(value: str | None, *, optional: bool = False) -> str | None:
    """Strip surrounding whitespace and normalize Unicode text to NFC without altering wording."""
    if value is None:
        return None if optional else ""
    cleaned = unicodedata.normalize("NFC", value).strip()
    if optional and cleaned == "":
        return None
    return cleaned


def compute_question_content_hash(
    *,
    subject_slug: str,
    topic_slug: str,
    question_text: str,
    option_a: str,
    option_b: str,
    option_c: str,
    option_d: str,
    correct_option: str,
    exam_name: str | None = None,
    exam_year: int | None = None,
) -> str:
    """Compute a deterministic SHA-256 fingerprint preserving exam/year context."""
    parts = (
        subject_slug,
        topic_slug,
        question_text,
        option_a,
        option_b,
        option_c,
        option_d,
        correct_option,
        (exam_name or "").lower(),
        str(exam_year or ""),
    )
    payload = "\x1f".join(parts)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _compute_file_sha256_streaming(file_path: Path, chunk_size: int = 65536) -> str:
    digest = hashlib.sha256()
    with file_path.open("rb") as handle:
        while chunk := handle.read(chunk_size):
            digest.update(chunk)
    return digest.hexdigest()


def _parse_optional_exam_year(raw_year: str | None) -> int | None:
    if raw_year is None:
        return None
    if not raw_year.isdigit():
        raise ValueError(f"Invalid exam_year '{raw_year}'; expected a 4-digit year.")
    parsed = int(raw_year)
    if parsed < 1970 or parsed > 2100:
        raise ValueError(f"exam_year '{parsed}' is outside valid range 1970..2100.")
    return parsed


def _normalize_and_validate_row(
    raw_row: dict[str | None, str | None],
    *,
    row_number: int,
    filename: str,
) -> NormalizedQuestionRow:
    if None in raw_row:
        raise ValueError(
            f"Row {row_number}: extra unmapped columns found in CSV record."
        )

    cleaned: dict[str, str | None] = {}
    for key, val in raw_row.items():
        if key is None:
            continue
        norm_key = key.strip()
        is_opt = norm_key not in REQUIRED_NON_EMPTY_COLUMNS
        cleaned[norm_key] = normalize_text_nfc(val, optional=is_opt)

    external_id = cleaned.get("id") or None
    for req_col in REQUIRED_NON_EMPTY_COLUMNS:
        if not cleaned.get(req_col):
            raise ValueError(f"Row {row_number}: missing required field '{req_col}'.")

    correct_answer = (cleaned.get("correct_answer") or "").upper()
    if correct_answer not in VALID_ANSWERS:
        raise ValueError(
            f"Row {row_number} (id={external_id}): invalid correct_answer '{correct_answer}'."
        )

    matching_option = cleaned.get(f"option_{correct_answer.lower()}")
    if not matching_option:
        raise ValueError(
            f"Row {row_number} (id={external_id}): answer '{correct_answer}' points to an empty option."
        )

    subject_name = cleaned["subject"] or ""
    topic_name = cleaned["topic"] or ""
    subject_slug = _slugify(subject_name)
    topic_slug = _slugify(topic_name)
    question_text = cleaned["question"] or ""
    option_a = cleaned["option_a"] or ""
    option_b = cleaned["option_b"] or ""
    option_c = cleaned["option_c"] or ""
    option_d = cleaned["option_d"] or ""
    explanation = cleaned.get("explanation")
    exam_name = cleaned.get("exam_name")
    exam_year = _parse_optional_exam_year(cleaned.get("exam_year"))
    question_type = (cleaned.get("question_type") or "mcq").lower()[:30]
    difficulty = cleaned.get("difficulty")
    if difficulty and len(difficulty) > 20:
        raise ValueError(
            f"Row {row_number} (id={external_id}): difficulty exceeds 20 characters."
        )
    language = (cleaned.get("language") or _detect_language(question_text)).lower()[:10]

    content_hash = compute_question_content_hash(
        subject_slug=subject_slug,
        topic_slug=topic_slug,
        question_text=question_text,
        option_a=option_a,
        option_b=option_b,
        option_c=option_c,
        option_d=option_d,
        correct_option=correct_answer,
        exam_name=exam_name,
        exam_year=exam_year,
    )

    return NormalizedQuestionRow(
        row_number=row_number,
        external_id=str(external_id),
        subject_name=subject_name,
        subject_slug=subject_slug,
        topic_name=topic_name,
        topic_slug=topic_slug,
        question_text=question_text,
        option_a=option_a,
        option_b=option_b,
        option_c=option_c,
        option_d=option_d,
        correct_option=correct_answer,
        explanation=explanation,
        exam_name=exam_name,
        exam_year=exam_year,
        question_type=question_type,
        difficulty=difficulty,
        language=language,
        content_hash=content_hash,
    )


def _load_existing_dedup_state(
    db: Session,
    source_key: str,
) -> tuple[set[str], set[str]]:
    """Load known external IDs (for source_key) and content hashes from PostgreSQL."""
    seen_external_ids: set[str] = set()
    seen_content_hashes: set[str] = set()

    existing_questions = db.scalars(
        select(Question).options(
            joinedload(Question.topic).joinedload(Topic.subject)
        )
    ).all()

    for q in existing_questions:
        if q.source_key == source_key and q.source_external_id:
            seen_external_ids.add(q.source_external_id)
        if q.content_hash:
            seen_content_hashes.add(q.content_hash)
        elif q.topic is not None and q.topic.subject is not None:
            computed = compute_question_content_hash(
                subject_slug=q.topic.subject.slug,
                topic_slug=q.topic.slug,
                question_text=normalize_text_nfc(q.question_text) or "",
                option_a=normalize_text_nfc(q.option_a) or "",
                option_b=normalize_text_nfc(q.option_b) or "",
                option_c=normalize_text_nfc(q.option_c) or "",
                option_d=normalize_text_nfc(q.option_d) or "",
                correct_option=q.correct_option,
                exam_name=q.exam_name,
                exam_year=q.exam_year,
            )
            seen_content_hashes.add(computed)

    return seen_external_ids, seen_content_hashes


def _get_or_create_subject(
    db: Session,
    subject_name: str,
    cache: dict[str, Subject],
) -> tuple[Subject, bool]:
    slug = _slugify(subject_name)
    if slug in cache:
        return cache[slug], False

    existing = db.scalar(select(Subject).where(Subject.slug == slug))
    if existing is not None:
        cache[slug] = existing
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
    cache[slug] = subject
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
    *,
    dry_run: bool = False,
    chunk_size: int = 200,
) -> ImportSummary:
    """Stream, normalize, validate, deduplicate, and optionally commit MCQ CSV rows."""
    resolved_path = Path(csv_path)
    if not resolved_path.is_file():
        raise FileNotFoundError(f"CSV dataset file not found: {resolved_path}")

    file_checksum = _compute_file_sha256_streaming(resolved_path)

    # Pre-validate UTF-8 decoding and header columns while streaming rows.
    try:
        with resolved_path.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            if reader.fieldnames is None:
                raise ValueError("CSV file is missing a header row.")

            actual_columns = tuple(col.strip() for col in reader.fieldnames)
            missing_required = [
                col for col in REQUIRED_COLUMNS if col not in actual_columns
            ]
            unknown_columns = [
                col for col in actual_columns if col not in SUPPORTED_COLUMNS
            ]
            if missing_required or unknown_columns:
                raise ValueError(
                    f"Unexpected CSV columns. Expected {EXPECTED_COLUMNS}, got {actual_columns}."
                )

            seen_external_ids, seen_content_hashes = _load_existing_dedup_state(
                db, source_key
            )
            existing_subject_slugs = set(db.scalars(select(Subject.slug)).all())
            existing_topic_pairs = set(
                db.execute(
                    select(Subject.slug, Topic.slug).join(
                        Topic, Topic.subject_id == Subject.id
                    )
                ).all()
            )

            total_rows = 0
            valid_rows: list[NormalizedQuestionRow] = []
            skipped_rows = 0
            duplicate_rows = 0
            validation_errors: list[RowValidationError] = []
            simulated_subjects_created = 0
            simulated_topics_created = 0

            for row_index, raw_row in enumerate(reader, start=1):
                total_rows += 1
                try:
                    normalized = _normalize_and_validate_row(
                        raw_row, row_number=row_index, filename=resolved_path.name
                    )
                except ValueError as exc:
                    validation_errors.append(
                        RowValidationError(
                            filename=resolved_path.name,
                            row_number=row_index,
                            external_id=(
                                normalize_text_nfc(raw_row.get("id"), optional=True)
                                if isinstance(raw_row, dict)
                                else None
                            ),
                            reason=str(exc),
                        )
                    )
                    continue

                is_duplicate = (
                    normalized.external_id in seen_external_ids
                    or normalized.content_hash in seen_content_hashes
                )
                if is_duplicate:
                    skipped_rows += 1
                    duplicate_rows += 1
                    continue

                seen_external_ids.add(normalized.external_id)
                seen_content_hashes.add(normalized.content_hash)

                if normalized.subject_slug not in existing_subject_slugs:
                    existing_subject_slugs.add(normalized.subject_slug)
                    simulated_subjects_created += 1
                if (normalized.subject_slug, normalized.topic_slug) not in existing_topic_pairs:
                    existing_topic_pairs.add((normalized.subject_slug, normalized.topic_slug))
                    simulated_topics_created += 1

                valid_rows.append(normalized)
    except UnicodeDecodeError as exc:
        raise ValueError(f"CSV file is not valid UTF-8: {resolved_path}") from exc

    failed_rows = len(validation_errors)

    if dry_run:
        dry_status = (
            "failed"
            if failed_rows > 0 and not valid_rows and skipped_rows == 0
            else ("partial" if failed_rows > 0 else "completed")
        )
        return ImportSummary(
            batch_id=None,
            filename=resolved_path.name,
            source_key=source_key,
            total_rows=total_rows,
            inserted_rows=len(valid_rows),
            updated_rows=0,
            skipped_rows=skipped_rows,
            failed_rows=failed_rows,
            subjects_created=simulated_subjects_created,
            topics_created=simulated_topics_created,
            status=dry_status,
            dry_run=True,
            duplicate_rows=duplicate_rows,
            file_checksum=file_checksum,
            errors=tuple(validation_errors),
        )

    error_summary_text: str | None = None
    if validation_errors:
        lines = [
            f"{err.filename} row {err.row_number} (id={err.external_id or '-'}): {err.reason}"
            for err in validation_errors[:50]
        ]
        if len(validation_errors) > 50:
            lines.append(f"... and {len(validation_errors) - 50} more row error(s).")
        error_summary_text = "\n".join(lines)

    final_status = (
        "failed"
        if failed_rows > 0 and not valid_rows and skipped_rows == 0
        else ("partial" if failed_rows > 0 else "completed")
    )

    try:
        batch = QuestionImportBatch(
            filename=resolved_path.name,
            file_checksum=file_checksum,
            source_key=source_key,
            total_rows=total_rows,
            inserted_rows=0,
            updated_rows=0,
            skipped_rows=skipped_rows,
            failed_rows=failed_rows,
            status="pending",
            error_summary=error_summary_text,
            uploaded_by=uploaded_by,
        )
        db.add(batch)
        db.flush()

        subject_cache: dict[str, Subject] = {}
        topic_cache: dict[tuple[uuid.UUID, str], Topic] = {}
        next_number_cache: dict[uuid.UUID, int] = {}
        subjects_created = 0
        topics_created = 0
        inserted_rows = 0

        for idx, item in enumerate(valid_rows, start=1):
            subject, sub_created = _get_or_create_subject(
                db, item.subject_name, subject_cache
            )
            if sub_created:
                subjects_created += 1

            topic, top_created = _get_or_create_topic(
                db, subject, item.topic_name, topic_cache
            )
            if top_created:
                topics_created += 1

            if subject.id not in next_number_cache:
                current_max = db.scalar(
                    select(func.coalesce(func.max(Question.question_number), 0)).where(
                        Question.subject_id == subject.id
                    )
                )
                next_number_cache[subject.id] = int(current_max or 0)
            next_number_cache[subject.id] += 1
            assigned_number = next_number_cache[subject.id]

            question = Question(
                subject_id=subject.id,
                topic_id=topic.id,
                question_number=assigned_number,
                source_key=source_key,
                source_external_id=item.external_id,
                import_batch_id=batch.id,
                question_text=item.question_text,
                option_a=item.option_a,
                option_b=item.option_b,
                option_c=item.option_c,
                option_d=item.option_d,
                correct_option=item.correct_option,
                explanation=item.explanation,
                language=item.language,
                difficulty=item.difficulty,
                exam_name=item.exam_name,
                exam_year=item.exam_year,
                question_type=item.question_type,
                content_hash=item.content_hash,
                is_active=True,
                created_by=uploaded_by,
                updated_by=uploaded_by,
            )
            db.add(question)
            inserted_rows += 1

            if idx % chunk_size == 0:
                db.flush()

        # Backfill missing content_hash on existing rows of the same source safely without overwriting content.
        legacy_rows = db.scalars(
            select(Question)
            .where(Question.source_key == source_key, Question.content_hash.is_(None))
            .options(joinedload(Question.topic).joinedload(Topic.subject))
        ).all()
        for legacy in legacy_rows:
            if legacy.topic is not None and legacy.topic.subject is not None:
                legacy.content_hash = compute_question_content_hash(
                    subject_slug=legacy.topic.subject.slug,
                    topic_slug=legacy.topic.slug,
                    question_text=normalize_text_nfc(legacy.question_text) or "",
                    option_a=normalize_text_nfc(legacy.option_a) or "",
                    option_b=normalize_text_nfc(legacy.option_b) or "",
                    option_c=normalize_text_nfc(legacy.option_c) or "",
                    option_d=normalize_text_nfc(legacy.option_d) or "",
                    correct_option=legacy.correct_option,
                    exam_name=legacy.exam_name,
                    exam_year=legacy.exam_year,
                )

        batch.inserted_rows = inserted_rows
        batch.skipped_rows = skipped_rows
        batch.failed_rows = failed_rows
        batch.status = final_status
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise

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
        dry_run=False,
        duplicate_rows=duplicate_rows,
        file_checksum=file_checksum,
        errors=tuple(validation_errors),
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
