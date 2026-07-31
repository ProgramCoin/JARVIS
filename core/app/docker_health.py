# Standard library imports
import asyncio
from datetime import datetime, timezone
from typing import Any


# Data validation imports
from pydantic import BaseModel


# Docker SDK — optional, only available when the daemon socket is
# reachable (mounted into the container via compose.yaml)
try:
    import docker

    _client = docker.from_env()

except Exception:
    _client = None


# Containers JARVIS reports on
MONITORED_CONTAINERS = (
    "jarvis",
    "jarvis-llm",
)


# Health snapshot for a single monitored container
class ContainerHealth(BaseModel):
    name: str
    found: bool
    status: str | None
    health: str | None
    cpuPercent: float | None
    memoryUsedBytes: int | None
    memoryLimitBytes: int | None
    restartCount: int | None
    uptimeSeconds: float | None


# Compute a container's CPU percentage from a Docker stats payload
def calculate_cpu_percent(
    stats: dict[str, Any],
) -> float | None:
    try:
        cpu_stats = stats["cpu_stats"]
        precpu_stats = stats["precpu_stats"]

        cpu_delta = (
            cpu_stats["cpu_usage"]["total_usage"] -
            precpu_stats["cpu_usage"]["total_usage"]
        )

        system_delta = (
            cpu_stats["system_cpu_usage"] -
            precpu_stats["system_cpu_usage"]
        )

        online_cpus = (
            cpu_stats.get("online_cpus") or
            len(
                cpu_stats["cpu_usage"].get(
                    "percpu_usage",
                    [1],
                ),
            )
        )

        if system_delta <= 0 or cpu_delta < 0:
            return None

        return (
            (cpu_delta / system_delta) *
            online_cpus *
            100.0
        )

    except (KeyError, ZeroDivisionError, TypeError):
        return None


# Parse a Docker ISO timestamp, tolerating the trailing "Z" and the
# nanosecond precision Docker sometimes emits
def parse_docker_timestamp(
    value: str,
) -> datetime | None:
    try:
        trimmed = value.split(".")[0]

        return datetime.strptime(
            trimmed,
            "%Y-%m-%dT%H:%M:%S",
        ).replace(
            tzinfo=timezone.utc,
        )

    except (ValueError, IndexError):
        return None


# Collect a health snapshot for one monitored container
def read_container_health(
    name: str,
) -> ContainerHealth:
    if _client is None:
        return ContainerHealth(
            name=name,
            found=False,
            status="unavailable",
            health=None,
            cpuPercent=None,
            memoryUsedBytes=None,
            memoryLimitBytes=None,
            restartCount=None,
            uptimeSeconds=None,
        )

    try:
        container = _client.containers.get(
            name,
        )

    except Exception:
        return ContainerHealth(
            name=name,
            found=False,
            status="not_found",
            health=None,
            cpuPercent=None,
            memoryUsedBytes=None,
            memoryLimitBytes=None,
            restartCount=None,
            uptimeSeconds=None,
        )

    attrs = container.attrs
    state = attrs.get("State", {})
    status = state.get("Status")

    health_block = state.get("Health")

    health = (
        health_block.get("Status")
        if isinstance(health_block, dict)
        else None
    )

    restart_count = attrs.get("RestartCount")

    uptime_seconds = None

    if status == "running":
        started_at = parse_docker_timestamp(
            state.get("StartedAt", ""),
        )

        if started_at is not None:
            uptime_seconds = (
                datetime.now(timezone.utc) -
                started_at
            ).total_seconds()

    cpu_percent = None
    memory_used = None
    memory_limit = None

    if status == "running":
        try:
            stats = container.stats(
                stream=False,
            )

            cpu_percent = calculate_cpu_percent(
                stats,
            )

            memory_stats = stats.get(
                "memory_stats",
                {},
            )

            memory_used = memory_stats.get(
                "usage",
            )

            memory_limit = memory_stats.get(
                "limit",
            )

        except Exception:
            pass

    return ContainerHealth(
        name=name,
        found=True,
        status=status,
        health=health,
        cpuPercent=cpu_percent,
        memoryUsedBytes=memory_used,
        memoryLimitBytes=memory_limit,
        restartCount=restart_count,
        uptimeSeconds=uptime_seconds,
    )


# Collect health snapshots for every monitored container. Docker's
# stats API blocks briefly per container, so this runs off the event
# loop thread.
async def read_all_container_health() -> list[ContainerHealth]:
    return await asyncio.to_thread(
        lambda: [
            read_container_health(name)
            for name in MONITORED_CONTAINERS
        ],
    )
