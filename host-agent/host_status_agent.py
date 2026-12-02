"""JARVIS host status agent.

Runs natively on the Windows host (outside Docker) and reports the
real host machine's CPU, memory, disk and network stats over a small
local HTTP endpoint. JARVIS's containerized backend reads from this
(via Docker Desktop's host.docker.internal) instead of using psutil
from inside the container, which only sees the WSL2 virtual machine's
resources rather than the physical PC.

Also reports utilization for the *integrated* GPU ("GPU 0" in Task
Manager's own numbering, e.g. Intel UHD Graphics) via Windows'
GPU Engine/GPU Adapter Memory performance counters — the same ones
Task Manager itself reads. This is necessary because NVML/pynvml
(used elsewhere in this project for the discrete NVIDIA GPU) is
NVIDIA-only and cannot see any other vendor's GPU.

Requires only `psutil`. Intended to run continuously in the
background, launched via a Windows scheduled task at logon:

    pythonw.exe host_status_agent.py
"""

# Standard library imports
import json
import re
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


# System monitoring
import psutil


HOST = "0.0.0.0"
PORT = 9090

# The C: drive is what Task Manager reports as "Disk 0 (C:)"
DISK_PATH = "C:\\"

# Track network counters between calls so throughput can be derived
_last_network_sample: tuple[float, int, int] | None = None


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


# --- Integrated GPU ("GPU 0") monitoring -----------------------------
#
# Windows' "GPU Engine" performance counter set is process-scoped —
# querying it unfiltered (`\GPU Engine(*)\...`) takes 4-7 SECONDS on a
# typical machine, since PDH has to enumerate an instance per running
# process per engine. That's far too slow to run inline with every
# /stats request. Instead, a background thread identifies the
# integrated GPU once (by LUID) and then re-polls it on its own slower
# cadence, scoped tightly to that one adapter's 3D engine — which cuts
# the query down to ~1 second. collect_stats() just reads the latest
# cached result instantly, never blocking on PowerShell itself.

GPU0_POLL_INTERVAL_SECONDS = 15

_LUID_PATTERN = re.compile(r"luid_(0x[0-9a-fA-F]+_0x[0-9a-fA-F]+)")

_gpu0_lock = threading.Lock()
_gpu0_stats: dict | None = None
_gpu0_luid: str | None = None


def _extract_luid(instance_name: str) -> str | None:
    match = _LUID_PATTERN.search(instance_name)
    return match.group(1) if match else None


# Windows allocates a new console window for a spawned console-subsystem
# process (like powershell.exe) by default, even though this script's
# own parent (pythonw.exe) is windowless — CREATE_NO_WINDOW is what
# actually suppresses that, otherwise a window flashes on screen every
# time this runs (every GPU0_POLL_INTERVAL_SECONDS, plus once at startup)
_CREATE_NO_WINDOW = 0x08000000


# Run a PowerShell script and parse its JSON stdout, or None on any failure
def _run_powershell_json(script: str, timeout: float = 10.0):
    try:
        completed = subprocess.run(
            [
                "powershell.exe",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                script,
            ],
            capture_output=True,
            text=True,
            timeout=timeout,
            creationflags=_CREATE_NO_WINDOW,
        )

        if completed.returncode != 0 or not completed.stdout.strip():
            return None

        return json.loads(
            completed.stdout.strip().lstrip("﻿"),
        )

    except Exception:
        return None


# Identify the integrated GPU's LUID: it has no dedicated VRAM (it
# borrows system RAM instead), unlike a discrete GPU, so it's the
# adapter with zero "Dedicated Usage" and a non-trivial "Shared Usage"
# (excluding negligible adapters like a USB-attached display)
def _identify_integrated_gpu_luid() -> str | None:
    data = _run_powershell_json(
        r"""
$ErrorActionPreference = 'SilentlyContinue'
$dedicated = (Get-Counter '\GPU Adapter Memory(*)\Dedicated Usage').CounterSamples
$shared = (Get-Counter '\GPU Adapter Memory(*)\Shared Usage').CounterSamples
[ordered]@{
    dedicated = @($dedicated | ForEach-Object { [ordered]@{ instance = $_.InstanceName; value = $_.CookedValue } })
    shared = @($shared | ForEach-Object { [ordered]@{ instance = $_.InstanceName; value = $_.CookedValue } })
} | ConvertTo-Json -Depth 4 -Compress
""",
    )

    if not data:
        return None

    dedicated_by_luid: dict[str, float] = {}
    shared_by_luid: dict[str, float] = {}

    for entry in data.get("dedicated") or []:
        luid = _extract_luid(entry.get("instance", ""))

        if luid:
            dedicated_by_luid[luid] = entry.get("value", 0)

    for entry in data.get("shared") or []:
        luid = _extract_luid(entry.get("instance", ""))

        if luid:
            shared_by_luid[luid] = entry.get("value", 0)

    for luid, shared_value in shared_by_luid.items():
        if (
            dedicated_by_luid.get(luid, 0) == 0
            and shared_value > 50 * 1024 * 1024
        ):
            return luid

    return None


# Poll utilization and shared-memory usage for one already-identified
# integrated GPU, scoped tightly so the query stays fast
def _poll_integrated_gpu(luid: str) -> dict | None:
    data = _run_powershell_json(
        rf"""
$ErrorActionPreference = 'SilentlyContinue'
$engine = (Get-Counter '\GPU Engine(*luid_{luid}*engtype_3D)\Utilization Percentage').CounterSamples
$shared = (Get-Counter '\GPU Adapter Memory(*luid_{luid}*)\Shared Usage').CounterSamples
[ordered]@{{
    engine = @($engine | ForEach-Object {{ [ordered]@{{ value = $_.CookedValue }} }})
    shared = @($shared | ForEach-Object {{ [ordered]@{{ value = $_.CookedValue }} }})
}} | ConvertTo-Json -Depth 4 -Compress
""",
    )

    if not data:
        return None

    engine_values = [
        item.get("value", 0) for item in (data.get("engine") or [])
    ]

    shared_values = [
        item.get("value", 0) for item in (data.get("shared") or [])
    ]

    return {
        "gpu0Percent": max(engine_values) if engine_values else 0.0,
        "gpu0MemoryUsedBytes": (
            int(shared_values[0]) if shared_values else 0
        ),
    }


# Continuously refresh the cached integrated-GPU reading in the
# background, independent of any /stats request
def _gpu0_background_loop() -> None:
    global _gpu0_luid, _gpu0_stats

    while True:
        try:
            if _gpu0_luid is None:
                _gpu0_luid = _identify_integrated_gpu_luid()

            if _gpu0_luid is not None:
                stats = _poll_integrated_gpu(_gpu0_luid)

                if stats is not None:
                    with _gpu0_lock:
                        _gpu0_stats = stats

        except Exception as error:
            print(f"Integrated GPU polling error: {error}")

        time.sleep(GPU0_POLL_INTERVAL_SECONDS)


def get_gpu0_stats() -> dict | None:
    with _gpu0_lock:
        return _gpu0_stats


# --- Static component names --------------------------------------------
#
# Hardware identity (CPU model, RAM type, disk model, the primary network
# adapter's name) never changes while this process is running, so it's
# fetched once at startup rather than re-queried on every poll.

_MEMORY_TYPE_NAMES = {
    20: "DDR",
    21: "DDR2",
    24: "DDR3",
    26: "DDR4",
    34: "DDR5",
}

_component_names: dict = {}


def _fetch_static_component_names() -> dict:
    data = _run_powershell_json(
        r"""
$ErrorActionPreference = 'SilentlyContinue'

$cpuName = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name
$memory = Get-CimInstance Win32_PhysicalMemory | Select-Object -First 1
$disk = Get-PhysicalDisk | Select-Object -First 1
$route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object -Property RouteMetric | Select-Object -First 1
$netAdapter = if ($route) { Get-NetAdapter -InterfaceIndex $route.InterfaceIndex } else { $null }
$integratedGpu = Get-CimInstance Win32_VideoController | Where-Object { $_.AdapterCompatibility -eq 'Intel Corporation' } | Select-Object -First 1

[ordered]@{
    cpuName = $cpuName
    memoryTypeCode = if ($memory) { [int]$memory.SMBIOSMemoryType } else { $null }
    memorySpeedMts = if ($memory) { $memory.Speed } else { $null }
    diskName = if ($disk) { $disk.FriendlyName } else { $null }
    diskMediaType = if ($disk) { $disk.MediaType.ToString() } else { $null }
    diskBusType = if ($disk) { $disk.BusType.ToString() } else { $null }
    networkAdapterName = if ($netAdapter) { $netAdapter.Name } else { $null }
    gpu0Name = if ($integratedGpu) { $integratedGpu.Name } else { $null }
} | ConvertTo-Json -Compress
""",
        timeout=15.0,
    )

    if not data:
        return {}

    memory_type_code = data.get("memoryTypeCode")

    return {
        "cpuName": data.get("cpuName"),
        "memoryType": _MEMORY_TYPE_NAMES.get(memory_type_code),
        "memorySpeedMts": data.get("memorySpeedMts"),
        "diskName": data.get("diskName"),
        "diskMediaType": data.get("diskMediaType"),
        "diskBusType": data.get("diskBusType"),
        "networkAdapterName": data.get("networkAdapterName"),
        "gpu0Name": data.get("gpu0Name"),
    }


# --- Core stats --------------------------------------------------------


# Gather one point-in-time reading of the real host machine. CPU uses a
# short blocking sample (rather than the "since the last call" mode)
# so each reading reflects a real, current 0.4s window regardless of
# how long it's been since the previous request — matching Task
# Manager's live feel instead of averaging silently over the full
# 12-second gap between the backend's background refreshes.
def collect_stats() -> dict:
    cpu_percent = psutil.cpu_percent(interval=0.4)
    memory = psutil.virtual_memory()
    disk = psutil.disk_usage(DISK_PATH)
    upload_rate, download_rate = get_network_rate()
    gpu0 = get_gpu0_stats()

    return {
        "cpuPercent": cpu_percent,
        "memoryPercent": memory.percent,
        "memoryUsedBytes": memory.used,
        "memoryTotalBytes": memory.total,
        "diskPercent": disk.percent,
        "diskUsedBytes": disk.used,
        "diskTotalBytes": disk.total,
        "networkUploadBytesPerSec": upload_rate,
        "networkDownloadBytesPerSec": download_rate,
        "gpu0Percent": gpu0["gpu0Percent"] if gpu0 else None,
        "gpu0MemoryUsedBytes": (
            gpu0["gpu0MemoryUsedBytes"] if gpu0 else None
        ),
        "gpu0MemoryTotalBytes": memory.total,
        **_component_names,
    }


# --- PC control: open links/apps, list windows -----------------------------
#
# Used by JARVIS's open_on_pc / whats_on_screen tools. The agent listens
# on every interface, so these actions require a shared secret
# (HOST_AGENT_TOKEN, set to the same value here and in JARVIS's .env) and
# only ever do two things: open an http(s) link in the default browser,
# or launch an app from the allowlist below. Nothing else can be run.

import ctypes
import os

AGENT_TOKEN = os.getenv("HOST_AGENT_TOKEN", "").strip()

# Spoken name → what to open. URI schemes and Windows' registered app
# names (App Paths) both work with os.startfile. Extend it with an
# apps.json next to this file: {"obs": "C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe"}
ALLOWED_APPS = {
    "notepad": "notepad.exe",
    "calculator": "calc.exe",
    "calc": "calc.exe",
    "file explorer": "explorer.exe",
    "explorer": "explorer.exe",
    "task manager": "taskmgr.exe",
    "paint": "mspaint.exe",
    "settings": "ms-settings:",
    "spotify": "spotify:",
    "chrome": "chrome.exe",
    "google chrome": "chrome.exe",
    "edge": "msedge.exe",
    "microsoft edge": "msedge.exe",
    "vs code": "code",
    "vscode": "code",
    "visual studio code": "code",
    "terminal": "wt.exe",
    "discord": "discord:",
    "steam": "steam:",
}

_APPS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "apps.json")

if os.path.exists(_APPS_FILE):
    try:
        with open(_APPS_FILE, encoding="utf-8") as apps_file:
            ALLOWED_APPS.update({key.lower(): value for key, value in json.load(apps_file).items()})
    except Exception as error:
        print(f"Ignoring unreadable apps.json: {error}")


def open_target(target: str) -> dict:
    target = target.strip()

    if re.match(r"^https?://[^\s]+$", target, re.I):
        os.startfile(target)
        return {"opened": target}

    app = ALLOWED_APPS.get(target.lower().removesuffix(".exe"))

    if app is None:
        return {
            "error": (
                f"'{target}' isn't on the allowed app list. Allowed: "
                + ", ".join(sorted(set(ALLOWED_APPS)))
            ),
        }

    os.startfile(app)
    return {"opened": target}


def _foreground_title() -> str | None:
    try:
        user32 = ctypes.windll.user32
        handle = user32.GetForegroundWindow()
        length = user32.GetWindowTextLengthW(handle)
        buffer = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(handle, buffer, length + 1)
        return buffer.value or None
    except Exception:
        return None


def list_windows() -> dict:
    windows = _run_powershell_json(
        "Get-Process | Where-Object { $_.MainWindowTitle } | "
        "Select-Object ProcessName, MainWindowTitle | ConvertTo-Json -Compress",
    ) or []

    if isinstance(windows, dict):
        windows = [windows]

    return {
        "active_window": _foreground_title(),
        "open_windows": [
            {"app": item.get("ProcessName"), "title": item.get("MainWindowTitle")}
            for item in windows
        ][:30],
    }


class StatsRequestHandler(BaseHTTPRequestHandler):
    # Silence the default per-request console logging
    def log_message(self, format_string, *args):
        pass

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self) -> bool:
        if not AGENT_TOKEN:
            self._send_json(403, {"error": "PC control is off — HOST_AGENT_TOKEN isn't set on the agent."})
            return False

        if self.headers.get("X-Agent-Token", "") != AGENT_TOKEN:
            self._send_json(403, {"error": "Wrong or missing agent token."})
            return False

        return True

    def do_POST(self):
        if self.path != "/open":
            self._send_json(404, {"error": "Not found."})
            return

        if not self._authorized():
            return

        try:
            length = min(int(self.headers.get("Content-Length", "0")), 4096)
            payload = json.loads(self.rfile.read(length) or b"{}")
            result = open_target(str(payload.get("target", "")))
        except Exception as error:
            self._send_json(500, {"error": f"Couldn't open that: {error}"})
            return

        self._send_json(400 if "error" in result else 200, result)

    def do_GET(self):
        if self.path == "/windows":
            if self._authorized():
                try:
                    self._send_json(200, list_windows())
                except Exception as error:
                    self._send_json(500, {"error": f"Couldn't list windows: {error}"})
            return

        if self.path != "/stats":
            self.send_response(404)
            self.end_headers()
            return

        try:
            payload = json.dumps(
                collect_stats(),
            ).encode("utf-8")

            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        except Exception as error:
            self.send_response(500)
            self.end_headers()
            print(f"Failed to collect host stats: {error}")


def main() -> None:
    global _component_names

    # Static hardware identity — fetched once, before the server starts
    # accepting requests, since it never changes during the process's
    # lifetime
    _component_names = _fetch_static_component_names()

    gpu0_thread = threading.Thread(
        target=_gpu0_background_loop,
        daemon=True,
    )

    gpu0_thread.start()

    server = ThreadingHTTPServer(
        (HOST, PORT),
        StatsRequestHandler,
    )

    print(
        f"JARVIS host status agent listening on "
        f"http://{HOST}:{PORT}/stats",
    )

    server.serve_forever()


if __name__ == "__main__":
    main()
