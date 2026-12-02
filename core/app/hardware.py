# Standard library imports
import time


# System monitoring
import psutil


# GPU monitoring — optional, only available when NVML can reach a GPU
try:
    import pynvml

    pynvml.nvmlInit()

    _gpu_handle = pynvml.nvmlDeviceGetHandleByIndex(0)

except Exception:
    _gpu_handle = None


# Track network counters between calls so throughput can be derived
_last_network_sample: tuple[float, int, int] | None = None


# Return current CPU utilization as a percentage. Uses a short blocking
# sample rather than "since the last call" mode so the reading reflects
# a real, current window regardless of how long it's been since the
# previous read (this path only runs once per background refresh cycle,
# so a brief block here is cheap).
def get_cpu_percent() -> float:
    return psutil.cpu_percent(
        interval=0.4,
    )


# Return memory usage as (percent, used bytes, total bytes)
def get_memory() -> tuple[float, int, int]:
    memory = psutil.virtual_memory()

    return (
        memory.percent,
        memory.used,
        memory.total,
    )


# Return disk usage for the root filesystem as (percent, used, total)
def get_disk() -> tuple[float, int, int]:
    usage = psutil.disk_usage("/")

    return (
        usage.percent,
        usage.used,
        usage.total,
    )


# Return (upload bytes/sec, download bytes/sec) since the previous call
def get_network_rate() -> tuple[float, float]:
    global _last_network_sample

    counters = psutil.net_io_counters()
    now = time.monotonic()

    if _last_network_sample is None:
        _last_network_sample = (
            now,
            counters.bytes_sent,
            counters.bytes_recv,
        )

        return (0.0, 0.0)

    last_time, last_sent, last_recv = _last_network_sample

    elapsed = max(
        now - last_time,
        0.001,
    )

    upload_rate = max(
        (counters.bytes_sent - last_sent) / elapsed,
        0.0,
    )

    download_rate = max(
        (counters.bytes_recv - last_recv) / elapsed,
        0.0,
    )

    _last_network_sample = (
        now,
        counters.bytes_sent,
        counters.bytes_recv,
    )

    return (upload_rate, download_rate)


# Return the primary GPU's utilization percentage, if available
def get_gpu_percent() -> float | None:
    if _gpu_handle is None:
        return None

    try:
        utilization = pynvml.nvmlDeviceGetUtilizationRates(
            _gpu_handle,
        )

        return float(utilization.gpu)

    except Exception:
        return None


# Return the primary GPU's temperature in Celsius, if available
def get_gpu_temperature() -> float | None:
    if _gpu_handle is None:
        return None

    try:
        return float(
            pynvml.nvmlDeviceGetTemperature(
                _gpu_handle,
                pynvml.NVML_TEMPERATURE_GPU,
            ),
        )

    except Exception:
        return None


# Return the primary GPU's (used bytes, total bytes) VRAM, if available
def get_gpu_memory() -> tuple[int, int] | None:
    if _gpu_handle is None:
        return None

    try:
        info = pynvml.nvmlDeviceGetMemoryInfo(
            _gpu_handle,
        )

        return (
            int(info.used),
            int(info.total),
        )

    except Exception:
        return None


# Return the primary GPU's model name, if available
def get_gpu_name() -> str | None:
    if _gpu_handle is None:
        return None

    try:
        name = pynvml.nvmlDeviceGetName(
            _gpu_handle,
        )

        # Older NVML bindings return bytes rather than str
        if isinstance(name, bytes):
            return name.decode(
                "utf-8",
                errors="replace",
            )

        return name

    except Exception:
        return None
