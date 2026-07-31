# Standard library imports
import time
from collections import deque
from contextlib import contextmanager


# Rolling response-time samples for one measured operation
class LatencyTracker:
    def __init__(
        self,
        window: int = 50,
    ) -> None:
        self._samples: deque[float] = deque(
            maxlen=window,
        )

    # Record one completed call's duration, in seconds
    def record(
        self,
        seconds: float,
    ) -> None:
        self._samples.append(
            seconds,
        )

    # Time a block of code and record its duration automatically
    @contextmanager
    def measure(self):
        start = time.monotonic()

        try:
            yield

        finally:
            self.record(
                time.monotonic() - start,
            )

    @property
    def sample_count(self) -> int:
        return len(
            self._samples,
        )

    # Most recent call's duration, in milliseconds
    @property
    def latest_ms(self) -> float | None:
        if not self._samples:
            return None

        return self._samples[-1] * 1000

    # Average duration across the whole window, in milliseconds
    @property
    def average_ms(self) -> float | None:
        if not self._samples:
            return None

        return (
            sum(self._samples) /
            len(self._samples)
        ) * 1000

    # Percent change of the latest sample versus the average of all
    # samples before it — mirrors how a human would describe "latency
    # is up 42%" relative to what came before
    @property
    def change_percent(self) -> float | None:
        if len(self._samples) < 2:
            return None

        *previous, latest = self._samples

        baseline = sum(previous) / len(previous)

        if baseline <= 0:
            return None

        return (
            (latest - baseline) / baseline
        ) * 100


# Shared tracker for JARVIS's own LLM response times
llm_latency = LatencyTracker()
