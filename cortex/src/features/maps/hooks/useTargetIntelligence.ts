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


// Load intelligence for the active target
export function useTargetIntelligence(
    locationQuery: string | null,
) {
    const [requestState, setRequestState] =
        useState<IntelligenceRequestState>({
            requestKey: null,
            data: null,
            error: null,
        });


    // Normalize the query so whitespace-only changes do not refetch
    const normalizedQuery = useMemo(
        () => locationQuery?.trim() || null,
        [locationQuery],
    );


    // Fetch whenever the selected target changes
    useEffect(() => {
        if (!normalizedQuery) {
            return;
        }

        const requestKey = normalizedQuery;

        const abortController =
            new AbortController();

        async function loadIntelligence() {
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

            try {
                const data =
                    await fetchTargetIntelligence(
                        requestKey,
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

                setRequestState({
                    requestKey,
                    data: null,
                    error:
                        "Intelligence feed unavailable.",
                });
            }
        }

        void loadIntelligence();

        return () => {
            abortController.abort();
        };
    }, [normalizedQuery]);


    // Expose an idle state when no target is selected
    if (!normalizedQuery) {
        return {
            intelligence: null,
            isLoading: false,
            error: null,
        };
    }


    // A changed query is loading until its request state catches up
    const isCurrentRequest =
        requestState.requestKey ===
        normalizedQuery;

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