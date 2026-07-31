// React utilities
import {
    useEffect,
    useMemo,
    useState,
} from "react";


// Intelligence API
import {
    fetchTargetIntelligence,
} from "../services/intelligenceApi";

import type {
    LocationIntelligenceResponse,
} from "../services/intelligenceApi";


// Internal request state
interface IntelligenceRequestState {
    requestKey: string | null;
    data: LocationIntelligenceResponse | null;
    error: string | null;
}


// Refresh the active target's intelligence feed on this interval
const REFRESH_INTERVAL_MS = 15 * 60 * 1000;


// Build a stable identity for one (name, region) request
function buildRequestKey(
    name: string,
    region: string | null,
): string {
    return region
        ? `${name}::${region}`
        : name;
}


// Load intelligence for the active target
export function useTargetIntelligence(
    locationName: string | null,
    region: string | null,
) {
    const [requestState, setRequestState] =
        useState<IntelligenceRequestState>({
            requestKey: null,
            data: null,
            error: null,
        });


    // Normalize so whitespace-only changes do not refetch
    const normalizedName = useMemo(
        () => locationName?.trim() || null,
        [locationName],
    );

    const normalizedRegion = useMemo(
        () => region?.trim() || null,
        [region],
    );


    // Fetch whenever the selected target changes
    useEffect(() => {
        if (!normalizedName) {
            return;
        }

        const targetName = normalizedName;

        const requestKey = buildRequestKey(
            targetName,
            normalizedRegion,
        );

        const abortController =
            new AbortController();

        async function loadIntelligence(
            isInitialLoad: boolean,
        ) {
            if (isInitialLoad) {
                // Yield once so state updates do not run synchronously
                // inside the effect body.
                await Promise.resolve();

                if (abortController.signal.aborted) {
                    return;
                }

                setRequestState({
                    requestKey,
                    data: null,
                    error: null,
                });
            }

            try {
                const data =
                    await fetchTargetIntelligence(
                        targetName,
                        normalizedRegion,
                        abortController.signal,
                    );

                if (abortController.signal.aborted) {
                    return;
                }

                setRequestState({
                    requestKey,
                    data,
                    error: null,
                });
            } catch (error) {
                if (
                    error instanceof DOMException &&
                    error.name === "AbortError"
                ) {
                    return;
                }

                console.error(
                    "Unable to load target intelligence:",
                    error,
                );

                if (abortController.signal.aborted) {
                    return;
                }

                // A failed background refresh keeps the last known-good
                // feed on screen instead of replacing it with an error.
                if (isInitialLoad) {
                    setRequestState({
                        requestKey,
                        data: null,
                        error:
                            "Intelligence feed unavailable.",
                    });
                }
            }
        }

        void loadIntelligence(true);

        const refreshIntervalId =
            window.setInterval(() => {
                void loadIntelligence(false);
            }, REFRESH_INTERVAL_MS);

        return () => {
            abortController.abort();
            window.clearInterval(refreshIntervalId);
        };
    }, [
        normalizedName,
        normalizedRegion,
    ]);


    // Expose an idle state when no target is selected
    if (!normalizedName) {
        return {
            intelligence: null,
            isLoading: false,
            error: null,
        };
    }


    // A changed target is loading until its request state catches up
    const requestKey = buildRequestKey(
        normalizedName,
        normalizedRegion,
    );

    const isCurrentRequest =
        requestState.requestKey ===
        requestKey;

    return {
        intelligence:
            isCurrentRequest
                ? requestState.data
                : null,
        isLoading:
            !isCurrentRequest ||
            (
                requestState.data === null &&
                requestState.error === null
            ),
        error:
            isCurrentRequest
                ? requestState.error
                : null,
    };
}
