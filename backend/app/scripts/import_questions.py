"""CLI tool for safe CSV question dataset inspection, dry-run validation, and import."""

import argparse
from pathlib import Path
import sys

from app.db.database import get_session_factory
from app.seed.import_questions import (
    DEFAULT_CSV_PATH,
    SOURCE_KEY,
    ImportSummary,
    import_questions_from_csv,
)


def build_parser() -> argparse.ArgumentParser:
    """Create CLI argument parser with explicit --dry-run and --commit modes."""
    parser = argparse.ArgumentParser(
        prog="python -m app.scripts.import_questions",
        description="Inspect, validate, and idempotently import BCS MCQ CSV files into PostgreSQL.",
    )
    mode_group = parser.add_mutually_exclusive_group(required=True)
    mode_group.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate CSV and check duplicates without writing any changes to PostgreSQL.",
    )
    mode_group.add_argument(
        "--commit",
        action="store_true",
        help="Validate CSV and commit valid new records into PostgreSQL.",
    )
    parser.add_argument(
        "--csv",
        dest="csv_paths",
        action="append",
        type=Path,
        help="Path to CSV file (can be supplied multiple times; defaults to official dataset).",
    )
    parser.add_argument(
        "--source-key",
        default=SOURCE_KEY,
        help=f"Source dataset identifier (default: {SOURCE_KEY}).",
    )
    return parser


def _print_summary(summary: ImportSummary) -> None:
    mode_label = "DRY-RUN" if summary.dry_run else "COMMIT"
    print(f"[{mode_label}] File: {summary.filename} (sha256={summary.file_checksum[:12]}...)")
    print(
        f"  status={summary.status} | total={summary.total_rows} | "
        f"{'would_insert' if summary.dry_run else 'inserted'}={summary.inserted_rows} | "
        f"updated={summary.updated_rows} | skipped_duplicates={summary.skipped_rows} | "
        f"invalid={summary.failed_rows} | subjects_new={summary.subjects_created} | "
        f"topics_new={summary.topics_created}"
    )
    if summary.batch_id is not None:
        print(f"  batch_id={summary.batch_id}")
    if summary.errors:
        print("  validation_errors:")
        for err in summary.errors:
            print(
                f"    - {err.filename} row {err.row_number} "
                f"(id={err.external_id or '-'}): {err.reason}"
            )


def run_cli(argv: list[str] | None = None) -> int:
    """Execute the question importer CLI and return a POSIX exit code."""
    parser = build_parser()
    args = parser.parse_args(argv)
    target_paths = args.csv_paths or [DEFAULT_CSV_PATH]
    session_factory = get_session_factory()
    has_invalid = False

    for path in target_paths:
        try:
            with session_factory() as db:
                summary = import_questions_from_csv(
                    db,
                    csv_path=path,
                    source_key=args.source_key,
                    dry_run=bool(args.dry_run),
                )
        except (FileNotFoundError, ValueError) as exc:
            print(f"[ERROR] {path}: {exc}", file=sys.stderr)
            return 2
        except Exception as exc:
            print(f"[ERROR] Database import failed for {path}: {type(exc).__name__}", file=sys.stderr)
            return 1

        _print_summary(summary)
        if summary.failed_rows > 0:
            has_invalid = True

    return 1 if has_invalid and args.dry_run else 0


def main() -> int:
    """CLI entrypoint."""
    return run_cli()


if __name__ == "__main__":
    raise SystemExit(main())
