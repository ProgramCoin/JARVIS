# Standard library imports
import logging
from collections import deque
from datetime import datetime, timezone


# Data validation imports
from pydantic import BaseModel


# One captured log line
class LogEntry(BaseModel):
    timestamp: str
    level: str
    logger: str
    message: str


# Keeps the most recent application log records in memory so Cortex
# (and JARVIS himself) can surface them without reading log files
class RingBufferLogHandler(logging.Handler):
    def __init__(
        self,
        capacity: int = 200,
    ) -> None:
        super().__init__()

        self._entries: deque[LogEntry] = deque(
            maxlen=capacity,
        )

    def emit(
        self,
        record: logging.LogRecord,
    ) -> None:
        try:
            entry = LogEntry(
                timestamp=datetime.fromtimestamp(
                    record.created,
                    tz=timezone.utc,
                ).isoformat(),
                level=record.levelname,
                logger=record.name,
                message=record.getMessage(),
            )

        except Exception:
            return

        self._entries.append(
            entry,
        )

    # Most recent entries first
    def recent(
        self,
        limit: int = 50,
    ) -> list[LogEntry]:
        return list(
            self._entries,
        )[-limit:][::-1]


# Shared handler attached to the root logger during app startup
log_buffer_handler = RingBufferLogHandler()


# Attach the ring buffer to the root logger (for JARVIS's own app.*
# loggers) and directly to uvicorn's loggers (which don't reliably
# propagate to root). Propagation is disabled on the uvicorn loggers
# once attached directly, so a single log line is never captured twice.
def install_log_buffer() -> None:
    log_buffer_handler.setLevel(
        logging.INFO,
    )

    root_logger = logging.getLogger()

    if log_buffer_handler not in root_logger.handlers:
        root_logger.addHandler(
            log_buffer_handler,
        )

    for logger_name in (
        "uvicorn",
        "uvicorn.access",
        "uvicorn.error",
    ):
        target_logger = logging.getLogger(
            logger_name,
        )

        if log_buffer_handler not in target_logger.handlers:
            target_logger.addHandler(
                log_buffer_handler,
            )

        target_logger.propagate = False
