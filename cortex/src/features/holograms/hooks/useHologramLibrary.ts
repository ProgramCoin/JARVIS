import { useCallback, useEffect, useState } from "react";

import { listHolograms } from "../services/hologramsApi";
import type { HologramSummary } from "../types/holograms";


// Load the hologram library on mount, with a manual refresh() (bumps
// refreshKey, re-running the same effect) for after a hologram completes
// or is deleted
export function useHologramLibrary() {
    const [holograms, setHolograms] = useState<HologramSummary[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        const controller = new AbortController();

        async function load(): Promise<void> {
            // Yield once so the loading-state reset below does not run
            // synchronously inside the effect body
            await Promise.resolve();

            if (controller.signal.aborted) {
                return;
            }

            setIsLoading(true);

            try {
                const result = await listHolograms(controller.signal);

                if (controller.signal.aborted) {
                    return;
                }

                setHolograms(result);
                setError(null);
            } catch (err) {
                if (controller.signal.aborted) {
                    return;
                }

                console.error("Unable to load the hologram library:", err);
                setError("Unable to load the hologram library.");
            } finally {
                if (!controller.signal.aborted) {
                    setIsLoading(false);
                }
            }
        }

        void load();

        return () => {
            controller.abort();
        };
    }, [refreshKey]);

    const refresh = useCallback((): void => {
        setRefreshKey((key) => key + 1);
    }, []);

    return { holograms, isLoading, error, refresh };
}
