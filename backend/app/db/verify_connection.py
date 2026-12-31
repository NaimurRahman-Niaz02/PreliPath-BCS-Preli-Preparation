"""Standalone PostgreSQL connection verification script using SQLAlchemy."""

import sys

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import redact_database_url, settings
from app.db.database import get_session_factory


def verify_database_connection() -> int:
    """Execute a read-only SQL check against the configured PostgreSQL database."""
    try:
        db_url = settings.require_database_url()
    except ValueError as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 1

    print(f"Testing connection to: {redact_database_url(db_url)}")

    session = None
    try:
        session_factory = get_session_factory()
        session = session_factory()
        row = session.execute(
            text(
                "SELECT current_database(), current_user, 1 AS connection_test;"
            )
        ).one()
        print(
            "PostgreSQL connection succeeded:",
            f"database={row.current_database},",
            f"user={row.current_user},",
            f"connection_test={row.connection_test}",
        )
        return 0
    except SQLAlchemyError as exc:
        print(
            f"PostgreSQL connection failed ({type(exc).__name__}).",
            file=sys.stderr,
        )
        return 1
    finally:
        if session is not None:
            session.close()


if __name__ == "__main__":
    raise SystemExit(verify_database_connection())
