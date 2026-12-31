"""Reusable FastAPI database session dependencies."""

from collections.abc import Generator

from sqlalchemy.orm import Session

from app.db.database import get_session_factory


def get_db() -> Generator[Session, None, None]:
    """Yield a SQLAlchemy session per request and close it safely afterward."""
    session_factory = get_session_factory()
    db = session_factory()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
