import { useCallback, useEffect, useState } from "react";

import { listProfiles } from "../services/ultronApi";
import type { ProfileSummary } from "../types/ultron";


// Load the expertise profile library on mount, with a manual refresh()
// (bumps refreshKey, re-running the same effect) for after a profile
// completes or is deleted
export function useProfileLibrary() {
    const [profiles, setProfiles] = useState<ProfileSummary[]>([]);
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
                const result = await listProfiles(controller.signal);

                if (controller.signal.aborted) {
                    return;
                }

                setProfiles(result);
                setError(null);
            } catch (err) {
                if (controller.signal.aborted) {
                    return;
                }

                console.error(
                    "Unable to load the expertise profile library:",
                    err,
                );

                setError("Unable to load the expertise profile library.");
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

    return { profiles, isLoading, error, refresh };
}
