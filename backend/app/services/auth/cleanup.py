"""Scheduled cleanup command for expired pending registrations."""

from app.db.database import get_session_factory
from app.services.auth.session_service import cleanup_expired_pending_registrations


def main() -> int:
    """Run expired pending registration cleanup and report the removed row count."""
    session_factory = get_session_factory()
    with session_factory() as db:
        removed_count = cleanup_expired_pending_registrations(db)
    print(f"Cleaned up {removed_count} expired pending registration(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
