# Standard library imports
import logging


# HTTP client
import httpx


# Data validation imports
from pydantic import BaseModel


logger = logging.getLogger(__name__)


# Docker Desktop resolves this to the Windows host from inside the
# container. The optional native helper (host-agent/host_status_agent.py)
# listens here and reports the *real* host machine's stats — without it,
# psutil inside this container only ever sees the WSL2 virtual machine's
# resources (a fraction of host RAM, a virtual disk, a virtual NIC), not
# the physical PC.
HOST_AGENT_URL = "http://host.docker.internal:9090/stats"

_REQUEST_TIMEOUT_SECONDS = 2.0


# Real host hardware readings reported by the native Windows helper
class HostStats(BaseModel):
    cpuPercent: float
    memoryPercent: float
    memoryUsedBytes: int
    memoryTotalBytes: int
    diskPercent: float
    diskUsedBytes: int
    diskTotalBytes: int
    networkUploadBytesPerSec: float
    networkDownloadBytesPerSec: float

    # The integrated GPU ("GPU 0" in Task Manager's numbering, e.g.
    # Intel UHD Graphics) — read via Windows' own GPU performance
    # counters, since NVML only ever sees the discrete NVIDIA GPU
    # (reported separately as gpuPercent/etc. — "GPU 1"). None until
    # the agent's background identification cycle completes.
    gpu0Percent: float | None = None
    gpu0MemoryUsedBytes: int | None = None
    gpu0MemoryTotalBytes: int | None = None

    # Static hardware identity — fetched once by the agent at startup,
    # since it never changes while it's running
    cpuName: str | None = None
    memoryType: str | None = None
    memorySpeedMts: int | None = None
    diskName: str | None = None
    diskMediaType: str | None = None
    diskBusType: str | None = None
    networkAdapterName: str | None = None
    gpu0Name: str | None = None


# Tracks the last-known reachability so a persistently missing/present
# agent only ever logs once per state change, not every refresh cycle
_last_reachable: bool | None = None


# Fetch real host stats from the native helper, or None if it isn't
# running — callers should fall back to the container's own view
async def fetch_host_stats() -> HostStats | None:
    global _last_reachable

    try:
        async with httpx.AsyncClient(
            timeout=_REQUEST_TIMEOUT_SECONDS,
        ) as client:
            response = await client.get(
                HOST_AGENT_URL,
            )

            response.raise_for_status()

        stats = HostStats(
            **response.json(),
        )

        if _last_reachable is not True:
            logger.info(
                "Host status agent is reachable at %s — using real "
                "host hardware stats.",
                HOST_AGENT_URL,
            )

        _last_reachable = True

        return stats

    except Exception:
        if _last_reachable is not False:
            logger.warning(
                "Host status agent is not reachable at %s — falling "
                "back to container-scoped hardware stats. Run "
                "host-agent/host_status_agent.py on the Windows host "
                "for real system numbers.",
                HOST_AGENT_URL,
            )

        _last_reachable = False

        return None
