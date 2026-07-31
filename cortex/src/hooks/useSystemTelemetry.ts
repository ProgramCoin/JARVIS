import { useEffect, useState } from "react";
import { getSystemTelemetry } from "../services/coreApi";
import type { TelemetrySnapshot } from "../types/core";

// Core only refreshes its telemetry snapshot every 12s internally,
// so polling faster than that would just re-fetch the same cached data
const POLL_INTERVAL_MS = 10000;

export function useSystemTelemetry(
    enabled: boolean,
): TelemetrySnapshot | null {
    const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(
        null,
    );

    useEffect(() => {
        if (!enabled) {
            return;
        }

        const controller = new AbortController();

        async function poll(): Promise<void> {
            try {
                const result = await getSystemTelemetry(controller.signal);
                setTelemetry(result);
            } catch (error) {
                if (controller.signal.aborted) {
                    return;
                }

                // Keep showing the last known-good snapshot rather than
                // blanking the dashboard over a single missed poll
                console.error("Unable to read system telemetry:", error);
            }
        }

        void poll();

        const intervalId = window.setInterval(() => {
            void poll();
        }, POLL_INTERVAL_MS);

        return () => {
            controller.abort();
            window.clearInterval(intervalId);
        };
    }, [enabled]);

    return telemetry;
}
