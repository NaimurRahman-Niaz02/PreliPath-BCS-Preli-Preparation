"""SQLAlchemy 2.x engine, session factory, and declarative base."""

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings, validate_database_url


class Base(DeclarativeBase):
    """Declarative base class for SQLAlchemy ORM models."""


def create_db_engine(database_url: str | None = None) -> Engine:
    """Create a SQLAlchemy engine with pre-ping enabled."""
    validated_url = validate_database_url(
        database_url if database_url is not None else settings.database_url
    )
    return create_engine(
        validated_url,
        pool_pre_ping=True,
    )


engine: Engine | None = (
    create_db_engine(settings.database_url) if settings.database_url else None
)

SessionLocal: sessionmaker[Session] | None = (
    sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
        class_=Session,
    )
    if engine is not None
    else None
)


def get_engine() -> Engine:
    """Return the configured SQLAlchemy engine or raise if DATABASE_URL is missing."""
    global engine
    if engine is None:
        engine = create_db_engine(settings.require_database_url())
    return engine


def get_session_factory() -> sessionmaker[Session]:
    """Return the configured session factory or initialize it from settings."""
    global SessionLocal
    if SessionLocal is None:
        SessionLocal = sessionmaker(
            bind=get_engine(),
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
            class_=Session,
        )
    return SessionLocal
