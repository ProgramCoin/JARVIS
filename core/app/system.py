# FastAPI imports
from fastapi import APIRouter


# Data validation imports
from pydantic import BaseModel


# Shared telemetry snapshot
from app.telemetry import get_latest_snapshot, refresh_snapshot


# System telemetry router
router = APIRouter(
    prefix="/system",
    tags=[
        "system",
    ],
)


# Live system resource usage returned to Cortex
class SystemStats(BaseModel):
    cpuPercent: float
    memoryPercent: float
    gpuPercent: float | None
    gpu0Percent: float | None


# Return current CPU, memory and GPU utilization. Reads from the shared
# telemetry snapshot (refreshed in the background every
# REFRESH_INTERVAL_SECONDS) rather than recomputing on every request, so
# the frequently-polled status bar always agrees with the fuller
# /system/telemetry dashboard instead of drifting out of sync with it.
@router.get(
    "/stats",
    response_model=SystemStats,
)
async def get_system_stats() -> SystemStats:
    snapshot = get_latest_snapshot()

    if snapshot is None:
        snapshot = await refresh_snapshot()

    return SystemStats(
        cpuPercent=snapshot.cpuPercent,
        memoryPercent=snapshot.memoryPercent,
        gpuPercent=snapshot.gpuPercent,
        gpu0Percent=snapshot.gpu0Percent,
    )
