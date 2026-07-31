# Standard library imports
import asyncio
import time


# A well-known, highly-available anycast address used only to test
# basic TCP reachability — no HTTP request is made, so this does not
# depend on any particular service's behavior or uptime
_PROBE_HOST = "1.1.1.1"
_PROBE_PORT = 443
_PROBE_TIMEOUT_SECONDS = 3.0


# Check whether outbound internet connectivity is currently available,
# returning (is_available, latency_ms)
async def check_internet() -> tuple[bool, float | None]:
    start = time.monotonic()

    try:
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(
                _PROBE_HOST,
                _PROBE_PORT,
            ),
            timeout=_PROBE_TIMEOUT_SECONDS,
        )

        writer.close()

        try:
            await writer.wait_closed()

        except Exception:
            pass

        elapsed_ms = (
            time.monotonic() - start
        ) * 1000

        return (True, elapsed_ms)

    except Exception:
        return (False, None)
