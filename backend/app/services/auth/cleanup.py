"""Scheduled cleanup command for expired pending registrations and rate-limit events."""

from app.db.database import get_session_factory
from app.services.auth.session_service import run_auth_cleanup_cycle


def run_cleanup_cli() -> tuple[int, int]:
    """Execute both cleanup tasks once using a database session."""
    session_factory = get_session_factory()
    with session_factory() as db:
        return run_auth_cleanup_cycle(db)


def main() -> int:
    """Run auth cleanup tasks and report individual deletion counts."""
    pending_count, rate_event_count = run_cleanup_cli()
    print(
        f"Cleaned up {pending_count} expired pending registration(s) "
        f"and {rate_event_count} expired rate-limit event(s)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
