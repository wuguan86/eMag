from collections import defaultdict, deque
from collections.abc import Callable
from time import monotonic


class SlidingWindowLimiter:
    def __init__(self, *, clock: Callable[[], float] = monotonic):
        self.clock = clock
        self.events: dict[tuple[str, str], deque[float]] = defaultdict(deque)

    def allow(self, scope: str, key: str, *, limit: int, window_seconds: int = 60) -> bool:
        now = self.clock()
        bucket = self.events[(scope, key)]
        while bucket and bucket[0] <= now - window_seconds:
            bucket.popleft()
        if len(self.events) > 10_000:
            stale_keys = [bucket_key for bucket_key, timestamps in self.events.items()
                          if not timestamps or timestamps[-1] <= now - window_seconds]
            for bucket_key in stale_keys:
                self.events.pop(bucket_key, None)
        if len(bucket) >= limit:
            return False
        bucket.append(now)
        return True
