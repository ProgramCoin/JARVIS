# In-process event bus behind GET /events — one Server-Sent Events stream
# that pushes everything Cortex used to poll for: telemetry snapshots,
# the list of running background tasks, and notifications when work
# finishes. Publishers call publish(); each connected client gets its own
# bounded queue, so a slow client drops old events rather than holding
# up anyone else.

# Standard library imports
import asyncio
import json
import logging
from collections.abc import AsyncIterator
from typing import Any


logger = logging.getLogger(__name__)


# Events buffered per client before the oldest are dropped
QUEUE_SIZE = 100

# Comment line sent while idle so proxies and the browser keep the
# connection open (and notice quickly when it isn't)
HEARTBEAT_SECONDS = 15.0


_subscribers: set[asyncio.Queue] = set()

# The last event of each "state" type, replayed to new subscribers so a
# client that just connected doesn't wait for the next change
_last_state: dict[str, Any] = {}
_STATE_TYPES = {"telemetry", "tasks"}


def publish(event_type: str, data: Any) -> None:
    if event_type in _STATE_TYPES:
        _last_state[event_type] = data

    for queue in list(_subscribers):
        if queue.full():
            try:
                queue.get_nowait()
            except asyncio.QueueEmpty:
                pass

        queue.put_nowait((event_type, data))


def subscriber_count() -> int:
    return len(_subscribers)


def _format(event_type: str, data: Any) -> str:
    return f"event: {event_type}\ndata: {json.dumps(data)}\n\n"


async def stream() -> AsyncIterator[str]:
    queue: asyncio.Queue = asyncio.Queue(maxsize=QUEUE_SIZE)
    _subscribers.add(queue)

    try:
        yield _format("hello", {"status": "online"})

        for event_type, data in list(_last_state.items()):
            yield _format(event_type, data)

        while True:
            try:
                event_type, data = await asyncio.wait_for(
                    queue.get(),
                    timeout=HEARTBEAT_SECONDS,
                )
            except asyncio.TimeoutError:
                yield ": heartbeat\n\n"
                continue

            yield _format(event_type, data)
    finally:
        _subscribers.discard(queue)
