"""Tests for 5-stage BCS MCQ CSV parsing, validation, deduplication, dry-run, and CLI."""

from collections.abc import Generator
from pathlib import Path
import unicodedata

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.db.database import get_engine
from app.models.question_bank import Question, QuestionImportBatch, Subject, Topic
from app.scripts.import_questions import run_cli
from app.seed.import_questions import (
    DEFAULT_CSV_PATH,
    SOURCE_KEY,
    import_questions_from_csv,
)


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    """Isolated PostgreSQL transaction rolled back after each test."""
    engine = get_engine()
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


def _write_utf8_bom_csv(path: Path, content: str) -> Path:
    path.write_bytes(b"\xef\xbb\xbf" + content.encode("utf-8"))
    return path


def test_csv_parsing_bom_quotes_newlines_bengali_and_nfc(
    db_session: Session,
    tmp_path: Path,
) -> None:
    """Verify UTF-8 BOM, quoted commas/newlines, Bengali+English text/numerals, and NFC."""
    decomposed_question = unicodedata.normalize(
        "NFD", "১। ‘সোনালী কাবিন’ — কোন কবির রচনা,\nবিস্তারিত উল্লেখ করুন?"
    )
    csv_text = (
        "id,subject,topic,question,option_a,option_b,option_c,option_d,correct_answer,explanation,exam_name,exam_year,difficulty\n"
        f'1001,Bangla Language & Literature,Modern Poetry,"{decomposed_question}",আল মাহমুদ,শামসুর রাহমান,সুকান্ত ভট্টাচার্য,ফররুখ আহমদ,a,"‘সোনালী কাবিন’ আল মাহমুদের\nবিখ্যাত কাব্যগ্রন্থ, যা ১৯৭৩ সালে প্রকাশিত।",৪৫তম বিসিএস,2023,medium\n'
        '1002,Mathematical Reasoning,Algebra,"If x = 2, y = 3, find 2x + 3y.",10,12,13,15,C,,৪৫তম বিসিএস,2023,\n'
    )
    csv_file = _write_utf8_bom_csv(tmp_path / "sample_bom.csv", csv_text)

    dry = import_questions_from_csv(
        db_session, csv_path=csv_file, source_key="test_bom_src", dry_run=True
    )
    assert dry.dry_run is True
    assert dry.total_rows == 2
    assert dry.inserted_rows == 2
    assert dry.failed_rows == 0
    assert (
        db_session.scalar(
            select(func.count(Question.id)).where(Question.source_key == "test_bom_src")
        )
        == 0
    )

    committed = import_questions_from_csv(
        db_session, csv_path=csv_file, source_key="test_bom_src", dry_run=False
    )
    assert committed.inserted_rows == 2
    assert committed.failed_rows == 0
    assert committed.status == "completed"

    q1 = db_session.scalar(
        select(Question).where(
            Question.source_key == "test_bom_src", Question.source_external_id == "1001"
        )
    )
    assert q1 is not None
    assert unicodedata.is_normalized("NFC", q1.question_text)
    assert "\n" in q1.question_text
    assert "," in (q1.explanation or "")
    assert q1.correct_option == "A"
    assert q1.language == "bn"
    assert q1.exam_name == "৪৫তম বিসিএস"
    assert q1.exam_year == 2023
    assert q1.difficulty == "medium"

    q2 = db_session.scalar(
        select(Question).where(
            Question.source_key == "test_bom_src", Question.source_external_id == "1002"
        )
    )
    assert q2 is not None
    assert q2.language == "en"
    assert q2.explanation is None


def test_validation_rules_flag_invalid_rows_and_preserve_partial_error_report(
    db_session: Session,
    tmp_path: Path,
) -> None:
    """Invalid answers, missing fields, and bad exam_year are flagged with filename & row number."""
    csv_text = (
        "id,subject,topic,question,option_a,option_b,option_c,option_d,correct_answer,explanation,exam_name,exam_year\n"
        "2001,General Science,Physics,Valid question?,OptA,OptB,OptC,OptD,B,Note,BCS,2022\n"
        "2002,General Science,Physics,Bad answer letter?,OptA,OptB,OptC,OptD,E,Note,BCS,2022\n"
        "2003,General Science,Physics,,OptA,OptB,OptC,OptD,A,Missing question text,BCS,2022\n"
        "2004,General Science,Physics,Bad year?,OptA,OptB,OptC,OptD,A,Note,BCS,notayear\n"
    )
    csv_file = _write_utf8_bom_csv(tmp_path / "invalid_mix.csv", csv_text)

    dry = import_questions_from_csv(
        db_session, csv_path=csv_file, source_key="test_invalid_src", dry_run=True
    )
    assert dry.total_rows == 4
    assert dry.inserted_rows == 1
    assert dry.failed_rows == 3
    assert len(dry.errors) == 3
    assert [err.row_number for err in dry.errors] == [2, 3, 4]
    assert all(err.filename == "invalid_mix.csv" for err in dry.errors)

    summary = import_questions_from_csv(
        db_session, csv_path=csv_file, source_key="test_invalid_src", dry_run=False
    )
    assert summary.inserted_rows == 1
    assert summary.failed_rows == 3
    assert summary.status == "partial"

    assert summary.batch_id is not None
    batch = db_session.get(QuestionImportBatch, summary.batch_id)
    assert batch is not None
    assert batch.error_summary is not None
    assert "row 2" in batch.error_summary
    assert "row 3" in batch.error_summary
    assert "row 4" in batch.error_summary


def test_deduplication_across_sources_within_csv_and_distinct_exam_years(
    db_session: Session,
    tmp_path: Path,
) -> None:
    """Detect within-CSV and cross-source duplicates while keeping different exam years separate."""
    csv_a = _write_utf8_bom_csv(
        tmp_path / "dedup_a.csv",
        "id,subject,topic,question,option_a,option_b,option_c,option_d,correct_answer,explanation,exam_name,exam_year\n"
        "1,Bangladesh Affairs,Constitution,সংবিধানের কোন অনুচ্ছেদে আইনের দৃষ্টিতে সমতার কথা বলা হয়েছে?,২৬,২৭,২৮,২৯,B,অনুচ্ছেদ ২৭,৪০তম বিসিএস,2019\n"
        "1,Bangladesh Affairs,Constitution,Duplicate same ID row,A,B,C,D,A,,৪০তম বিসিএস,2019\n"
        "2,Bangladesh Affairs,Constitution,সংবিধানের কোন অনুচ্ছেদে আইনের দৃষ্টিতে সমতার কথা বলা হয়েছে?,২৬,২৭,২৮,২৯,B,অনুচ্ছেদ ২৭,৪৪তম বিসিএস,2022\n",
    )
    res_a = import_questions_from_csv(
        db_session, csv_path=csv_a, source_key="src_a", dry_run=False
    )
    assert res_a.total_rows == 3
    # Row 1 & Row 3 have different exam years (2019 vs 2022) -> both kept; duplicate id=1 skipped!
    assert res_a.inserted_rows == 2
    assert res_a.skipped_rows == 1

    # Different source_key importing exact same content + exam_year is deduplicated via content_hash
    csv_b = _write_utf8_bom_csv(
        tmp_path / "dedup_b.csv",
        "id,subject,topic,question,option_a,option_b,option_c,option_d,correct_answer,explanation,exam_name,exam_year\n"
        "999,Bangladesh Affairs,Constitution,সংবিধানের কোন অনুচ্ছেদে আইনের দৃষ্টিতে সমতার কথা বলা হয়েছে?,২৬,২৭,২৮,২৯,B,অনুচ্ছেদ ২৭,৪০তম বিসিএস,2019\n",
    )
    res_b = import_questions_from_csv(
        db_session, csv_path=csv_b, source_key="src_b", dry_run=False
    )
    assert res_b.inserted_rows == 0
    assert res_b.skipped_rows == 1


def test_import_rollback_on_database_error_and_cli_execution(
    db_session: Session,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Critical DB errors roll back cleanly, and CLI --dry-run / --commit work properly."""
    csv_ok = _write_utf8_bom_csv(
        tmp_path / "cli_ok.csv",
        "id,subject,topic,question,option_a,option_b,option_c,option_d,correct_answer,explanation\n"
        "3001,Computer & ICT,Networking,What does HTTP stand for?,HyperText Transfer Protocol,High Text,Host Text,None,A,HTTP overview\n",
    )

    # DB failure during Question insertion rolls back cleanly without partial batch/question rows
    before_batches = db_session.scalar(select(func.count(QuestionImportBatch.id)))
    before_questions = db_session.scalar(select(func.count(Question.id)))

    original_flush = db_session.flush

    def failing_flush(*args: object, **kwargs: object) -> None:
        raise OperationalError("INSERT", {}, Exception("simulated DB crash"))

    monkeypatch.setattr(db_session, "flush", failing_flush)
    with pytest.raises(OperationalError):
        import_questions_from_csv(
            db_session, csv_path=csv_ok, source_key="rollback_src", dry_run=False
        )
    monkeypatch.setattr(db_session, "flush", original_flush)

    assert db_session.scalar(select(func.count(QuestionImportBatch.id))) == before_batches
    assert db_session.scalar(select(func.count(Question.id))) == before_questions

    # CLI --dry-run on official CSV exits 0 with zero new inserts and prints summary
    rc = run_cli(["--dry-run", "--csv", str(DEFAULT_CSV_PATH), "--source-key", SOURCE_KEY])
    assert rc == 0
    out = capsys.readouterr().out
    assert "[DRY-RUN]" in out
    assert "would_insert=0" in out
    assert "skipped_duplicates=50" in out
