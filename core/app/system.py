# FastAPI imports
from fastapi import APIRouter


# Data validation imports
from pydantic import BaseModel


# Shared hardware sensors
from app.hardware import (
    get_cpu_percent,
    get_gpu_percent,
    get_memory,
)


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


# Return current CPU, memory and GPU utilization. Kept intentionally
# lightweight (no Docker/GPU-memory/network calls) since Cortex polls
# this frequently for the always-visible status bar; see /system/telemetry
# for the fuller, slower-polled snapshot.
@router.get(
    "/stats",
    response_model=SystemStats,
)
async def get_system_stats() -> SystemStats:
    memory_percent, _, _ = get_memory()

    return SystemStats(
        cpuPercent=get_cpu_percent(),
        memoryPercent=memory_percent,
        gpuPercent=get_gpu_percent(),
    )
