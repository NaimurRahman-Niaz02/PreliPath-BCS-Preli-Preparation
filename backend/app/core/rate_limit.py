"""In-memory sliding-window rate limiter for authentication endpoints."""

from collections import defaultdict, deque
from threading import Lock
import time


class SlidingWindowRateLimiter:
    """Thread-safe sliding-window rate limiter keyed by endpoint bucket and client key."""

    def __init__(self) -> None:
        self._buckets: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(
        self,
        bucket: str,
        key: str,
        limit: int,
        window_seconds: int,
    ) -> tuple[bool, int]:
        """Record an attempt if allowed, returning (allowed, retry_after_seconds)."""
        now = time.monotonic()
        cutoff = now - window_seconds
        composite = (bucket, key)

        with self._lock:
            entries = self._buckets[composite]
            while entries and entries[0] <= cutoff:
                entries.popleft()

            if len(entries) >= limit:
                retry_after = max(1, int(entries[0] + window_seconds - now) + 1)
                return False, retry_after

            entries.append(now)
            return True, 0

    def reset(self) -> None:
        """Clear all rate-limit counters (intended for isolated test runs)."""
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()
