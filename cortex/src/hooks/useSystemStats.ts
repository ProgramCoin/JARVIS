import { useEffect, useState } from "react";
import { getSystemStats } from "../services/coreApi";
import type { SystemStats } from "../types/core";

const POLL_INTERVAL_MS = 3000;

export function useSystemStats(): SystemStats | null {
    const [stats, setStats] = useState<SystemStats | null>(null);

    useEffect(() => {
        const controller = new AbortController();

        async function poll(): Promise<void> {
            try {
                const result = await getSystemStats(controller.signal);
                setStats(result);
            } catch (error) {
                if (controller.signal.aborted) {
                    return;
                }

                // Keep showing the last known-good reading rather than
                // blanking out over a single missed poll
                console.error("Unable to read system stats:", error);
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
    }, []);

    return stats;
}
