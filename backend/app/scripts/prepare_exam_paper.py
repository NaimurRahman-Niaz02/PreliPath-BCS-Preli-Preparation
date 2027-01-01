"""Developer CLI utility to prepare idempotent question papers for published exams."""

import argparse
from datetime import date

from app.db.database import get_session_factory
from app.services.exams.exam_paper import (
    prepare_exam_paper,
    prepare_upcoming_daily_exam_papers,
)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Prepare frozen ordered question papers for PreliPath exams."
    )
    parser.add_argument(
        "--daily-upcoming",
        action="store_true",
        help="Prepare papers for all upcoming daily Quick Commute dates in horizon.",
    )
    parser.add_argument(
        "--slug",
        type=str,
        default="",
        help="Specific exam slug to prepare a paper for.",
    )
    parser.add_argument(
        "--date",
        type=str,
        default="",
        help="Optional YYYY-MM-DD occurrence date for daily scheduled exams.",
    )
    args = parser.parse_args()

    session_factory = get_session_factory()
    with session_factory() as db:
        if args.daily_upcoming:
            results = prepare_upcoming_daily_exam_papers(db)
            db.commit()
            created_count = sum(1 for item in results if item.created)
            print(
                f"Prepared upcoming daily papers: total_dates={len(results)}, newly_created={created_count}"
            )
            return 0

        if args.slug:
            parsed_date = date.fromisoformat(args.date) if args.date else None
            res = prepare_exam_paper(
                db,
                args.slug,
                occurrence_date=parsed_date,
            )
            db.commit()
            print(
                f"Exam paper status for {res.exam_slug} ({res.occurrence_date or 'on-demand'}): "
                f"created={res.created}, questions={res.question_count}/{res.target_question_count}"
            )
            return 0

    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
