# Standard library imports
import asyncio
import logging
from datetime import datetime, timezone


# FastAPI imports
from fastapi import APIRouter


# Data validation imports
from pydantic import BaseModel


# Shared hardware sensors
from app.hardware import (
    get_cpu_percent,
    get_disk,
    get_gpu_memory,
    get_gpu_percent,
    get_gpu_temperature,
    get_memory,
    get_network_rate,
)

# Docker container health
from app.docker_health import (
    ContainerHealth,
    read_all_container_health,
)

# Response-latency tracking
from app.latency import llm_latency

# Internet reachability
from app.net_check import check_internet

# In-memory application log buffer
from app.log_buffer import LogEntry, log_buffer_handler


logger = logging.getLogger(__name__)


# How often the background loop recomputes the shared snapshot
REFRESH_INTERVAL_SECONDS = 12.0

# Internet checks touch the network, so they run far less often than
# everything else in the snapshot
INTERNET_CHECK_EVERY_N_REFRESHES = 5


# JARVIS's own recent response-time trend
class LatencySnapshot(BaseModel):
    lastMs: float | None
    averageMs: float | None
    changePercent: float | None
    sampleCount: int


# One complete point-in-time view of JARVIS's operating environment
class TelemetrySnapshot(BaseModel):
    updatedAt: datetime

    cpuPercent: float

    memoryPercent: float
    memoryUsedBytes: int
    memoryTotalBytes: int

    diskPercent: float
    diskUsedBytes: int
    diskTotalBytes: int

    networkUploadBytesPerSec: float
    networkDownloadBytesPerSec: float

    gpuPercent: float | None
    gpuTemperatureCelsius: float | None
    gpuMemoryUsedBytes: int | None
    gpuMemoryTotalBytes: int | None

    internetAvailable: bool | None
    internetLatencyMs: float | None

    containers: list[ContainerHealth]
    llmLatency: LatencySnapshot
    recentLogs: list[LogEntry]


# System telemetry router
router = APIRouter(
    prefix="/system",
    tags=[
        "system",
    ],
)


# The shared, periodically-refreshed snapshot every reader sees
_latest_snapshot: TelemetrySnapshot | None = None

_refresh_count = 0
_last_internet_result: tuple[bool, float | None] = (
    False,
    None,
)


# Recompute the shared telemetry snapshot from every live source
async def refresh_snapshot() -> TelemetrySnapshot:
    global _latest_snapshot, _refresh_count, _last_internet_result

    memory_percent, memory_used, memory_total = get_memory()
    disk_percent, disk_used, disk_total = get_disk()
    upload_rate, download_rate = get_network_rate()

    gpu_memory = get_gpu_memory()

    containers = await read_all_container_health()

    if _refresh_count % INTERNET_CHECK_EVERY_N_REFRESHES == 0:
        _last_internet_result = await check_internet()

    internet_available, internet_latency_ms = _last_internet_result

    _refresh_count += 1

    snapshot = TelemetrySnapshot(
        updatedAt=datetime.now(
            timezone.utc,
        ),
        cpuPercent=get_cpu_percent(),
        memoryPercent=memory_percent,
        memoryUsedBytes=memory_used,
        memoryTotalBytes=memory_total,
        diskPercent=disk_percent,
        diskUsedBytes=disk_used,
        diskTotalBytes=disk_total,
        networkUploadBytesPerSec=upload_rate,
        networkDownloadBytesPerSec=download_rate,
        gpuPercent=get_gpu_percent(),
        gpuTemperatureCelsius=get_gpu_temperature(),
        gpuMemoryUsedBytes=(
            gpu_memory[0]
            if gpu_memory
            else None
        ),
        gpuMemoryTotalBytes=(
            gpu_memory[1]
            if gpu_memory
            else None
        ),
        internetAvailable=internet_available,
        internetLatencyMs=internet_latency_ms,
        containers=containers,
        llmLatency=LatencySnapshot(
            lastMs=llm_latency.latest_ms,
            averageMs=llm_latency.average_ms,
            changePercent=llm_latency.change_percent,
            sampleCount=llm_latency.sample_count,
        ),
        recentLogs=log_buffer_handler.recent(
            limit=50,
        ),
    )

    _latest_snapshot = snapshot

    return snapshot


# Continuously refresh the shared snapshot in the background so both
# Cortex and JARVIS's own prompt context always see a recent view
# without paying the Docker/network cost on every read
async def _background_refresh_loop() -> None:
    while True:
        try:
            await refresh_snapshot()

        except Exception:
            logger.exception(
                "Failed to refresh system telemetry snapshot.",
            )

        await asyncio.sleep(
            REFRESH_INTERVAL_SECONDS,
        )


# Start the background refresh loop — call once during app startup
def start_background_refresh() -> None:
    asyncio.create_task(
        _background_refresh_loop(),
    )


# Read the most recently computed snapshot without recomputing it
def get_latest_snapshot() -> TelemetrySnapshot | None:
    return _latest_snapshot


# Return the full live telemetry snapshot
@router.get(
    "/telemetry",
    response_model=TelemetrySnapshot,
)
async def get_telemetry() -> TelemetrySnapshot:
    snapshot = get_latest_snapshot()

    if snapshot is None:
        snapshot = await refresh_snapshot()

    return snapshot


# Format a byte count as a short human-readable string
def format_bytes(
    value: int | float | None,
) -> str:
    if value is None:
        return "unknown"

    gigabytes = value / (1024 ** 3)

    if gigabytes >= 0.1:
        return f"{gigabytes:.1f} GB"

    megabytes = value / (1024 ** 2)

    return f"{megabytes:.0f} MB"


# Render the current snapshot as a compact, natural-language-friendly
# summary JARVIS can ground his responses in. This is only ever built
# from real, currently-measured values — never invented ones.
def format_status_summary(
    snapshot: TelemetrySnapshot | None,
) -> str:
    if snapshot is None:
        return "System telemetry is not yet available."

    lines: list[str] = [
        (
            f"CPU {snapshot.cpuPercent:.0f}%, "
            f"memory {snapshot.memoryPercent:.0f}% "
            f"({format_bytes(snapshot.memoryUsedBytes)} of "
            f"{format_bytes(snapshot.memoryTotalBytes)}), "
            f"disk {snapshot.diskPercent:.0f}%."
        ),
    ]

    if snapshot.gpuPercent is not None:
        gpu_line = f"GPU {snapshot.gpuPercent:.0f}%"

        if snapshot.gpuTemperatureCelsius is not None:
            gpu_line += f", {snapshot.gpuTemperatureCelsius:.0f}C"

        if (
            snapshot.gpuMemoryUsedBytes is not None and
            snapshot.gpuMemoryTotalBytes is not None
        ):
            gpu_line += (
                f", VRAM {format_bytes(snapshot.gpuMemoryUsedBytes)} "
                f"of {format_bytes(snapshot.gpuMemoryTotalBytes)}"
            )

        lines.append(
            gpu_line + ".",
        )

    for container in snapshot.containers:
        if not container.found:
            lines.append(
                f"Container '{container.name}': not found.",
            )
            continue

        status_line = (
            f"Container '{container.name}': {container.status}"
        )

        if container.health:
            status_line += f" ({container.health})"

        if container.memoryUsedBytes is not None:
            status_line += (
                f", using {format_bytes(container.memoryUsedBytes)} memory"
            )

        if container.cpuPercent is not None:
            status_line += f", {container.cpuPercent:.0f}% CPU"

        lines.append(
            status_line + ".",
        )

    if snapshot.llmLatency.averageMs is not None:
        latency_line = (
            f"LLM response latency averaging "
            f"{snapshot.llmLatency.averageMs:.0f}ms"
        )

        if snapshot.llmLatency.changePercent is not None:
            direction = (
                "up"
                if snapshot.llmLatency.changePercent >= 0
                else "down"
            )

            latency_line += (
                f", {direction} "
                f"{abs(snapshot.llmLatency.changePercent):.0f}% "
                f"from baseline"
            )

        lines.append(
            latency_line + ".",
        )

    if snapshot.internetAvailable is not None:
        if snapshot.internetAvailable:
            latency_note = (
                f" ({snapshot.internetLatencyMs:.0f}ms)."
                if snapshot.internetLatencyMs is not None
                else "."
            )

            lines.append(
                "Internet connectivity is available" + latency_note,
            )

        else:
            lines.append(
                "Internet connectivity is currently unavailable.",
            )

    return " ".join(lines)
