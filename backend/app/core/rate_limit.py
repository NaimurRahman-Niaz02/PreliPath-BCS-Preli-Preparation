"""PostgreSQL-backed sliding-window rate limiter for authentication endpoints."""

from datetime import datetime, timedelta, timezone
import hashlib
import logging
import math

from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db.database import get_session_factory
from app.models.authentication import AuthRateLimitEvent

logger = logging.getLogger(__name__)


class RateLimitStorageError(Exception):
    """Raised when the PostgreSQL rate-limit backend fails."""

    def __init__(
        self,
        message: str = "নিরাপত্তা যাচাই সাময়িকভাবে অনুপলব্ধ। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।",
    ) -> None:
        super().__init__(message)
        self.status_code = 503
        self.code = "rate_limiter_unavailable"
        self.message = message


class PostgreSQLRateLimiter:
    """Atomic, multi-worker PostgreSQL sliding-window rate limiter."""

    @staticmethod
    def hash_key(key: str) -> str:
        """Return a lowercase SHA-256 hex digest for any rate-limit identity key."""
        return hashlib.sha256(key.encode("utf-8")).hexdigest()

    @staticmethod
    def advisory_lock_key(bucket: str, key_hash: str) -> int:
        """Derive a stable signed 64-bit advisory-lock integer from bucket and key_hash."""
        digest = hashlib.sha256(f"{bucket}:{key_hash}".encode("utf-8")).digest()
        return int.from_bytes(digest[:8], byteorder="big", signed=True)

    def check(
        self,
        db: Session,
        bucket: str,
        key: str,
        limit: int,
        window_seconds: int,
    ) -> tuple[bool, int]:
        """Record an attempt if allowed, returning (allowed, retry_after_seconds)."""
        return self.check_many(db, [(bucket, key, limit, window_seconds)])

    def check_many(
        self,
        db: Session,
        rules: list[tuple[str, str, int, int]],
    ) -> tuple[bool, int]:
        """Atomically evaluate multiple (bucket, key, limit, window_seconds) rules."""
        if not rules:
            return True, 0

        now = datetime.now(timezone.utc)
        prepared: list[tuple[str, str, int, int, int, datetime]] = []
        seen_pairs: set[tuple[str, str]] = set()

        for bucket, key, limit, window_seconds in rules:
            if not bucket:
                raise ValueError("Rate-limit bucket must be non-empty.")
            if limit < 1 or window_seconds < 1:
                raise ValueError("Rate-limit limit and window_seconds must be >= 1.")
            key_hash = self.hash_key(key)
            pair = (bucket, key_hash)
            if pair in seen_pairs:
                continue
            seen_pairs.add(pair)
            lock_key = self.advisory_lock_key(bucket, key_hash)
            cutoff = now - timedelta(seconds=window_seconds)
            prepared.append((bucket, key_hash, lock_key, limit, window_seconds, cutoff))

        try:
            # Acquire transaction-level advisory locks in sorted order to avoid deadlocks.
            for _bucket, _key_hash, lock_key, _limit, _window, _cutoff in sorted(
                prepared, key=lambda item: item[2]
            ):
                db.execute(
                    text("SELECT pg_advisory_xact_lock(:lock_key)"),
                    {"lock_key": lock_key},
                )

            max_retry_after = 0
            for bucket, key_hash, _lock_key, limit, window_seconds, cutoff in prepared:
                db.execute(
                    delete(AuthRateLimitEvent).where(
                        AuthRateLimitEvent.bucket == bucket,
                        AuthRateLimitEvent.key_hash == key_hash,
                        AuthRateLimitEvent.created_at <= cutoff,
                    )
                )

                count, oldest_created_at = db.execute(
                    select(
                        func.count(AuthRateLimitEvent.id),
                        func.min(AuthRateLimitEvent.created_at),
                    ).where(
                        AuthRateLimitEvent.bucket == bucket,
                        AuthRateLimitEvent.key_hash == key_hash,
                        AuthRateLimitEvent.created_at > cutoff,
                    )
                ).one()

                if int(count or 0) >= limit and oldest_created_at is not None:
                    if oldest_created_at.tzinfo is None:
                        oldest_created_at = oldest_created_at.replace(
                            tzinfo=timezone.utc
                        )
                    expires_at = oldest_created_at + timedelta(seconds=window_seconds)
                    remaining = math.ceil((expires_at - now).total_seconds())
                    max_retry_after = max(max_retry_after, max(1, remaining))

            if max_retry_after > 0:
                # Commit expired cleanup and release advisory locks without inserting events.
                db.commit()
                return False, max_retry_after

            for bucket, key_hash, _lock_key, _limit, _window, _cutoff in prepared:
                db.add(
                    AuthRateLimitEvent(
                        bucket=bucket,
                        key_hash=key_hash,
                        created_at=now,
                    )
                )
            db.commit()
            return True, 0
        except SQLAlchemyError as exc:
            db.rollback()
            logger.exception("PostgreSQL rate-limit check failed")
            raise RateLimitStorageError() from exc

    def reset(
        self,
        db: Session | None = None,
        *,
        bucket: str | None = None,
    ) -> int:
        """Delete stored rate-limit events (intended for isolated test runs)."""
        stmt = delete(AuthRateLimitEvent)
        if bucket is not None:
            stmt = stmt.where(AuthRateLimitEvent.bucket == bucket)

        if db is not None:
            result = db.execute(stmt)
            db.commit()
            return int(result.rowcount or 0)

        session_factory = get_session_factory()
        with session_factory() as session:
            result = session.execute(stmt)
            session.commit()
            return int(result.rowcount or 0)


SlidingWindowRateLimiter = PostgreSQLRateLimiter
rate_limiter = PostgreSQLRateLimiter()
