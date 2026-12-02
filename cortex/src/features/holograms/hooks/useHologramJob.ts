import { useEffect, useState } from "react";

import { getJob } from "../services/hologramsApi";
import type { JobStatusResponse } from "../types/holograms";


const POLL_INTERVAL_MS = 2000;

const TERMINAL_STATUSES = new Set(["completed", "failed"]);


// Poll a generation job's status every 2s while it's queued/running, and
// stop polling once it reaches a terminal state
export function useHologramJob(jobId: string | null) {
    const [job, setJob] = useState<JobStatusResponse | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Reset when the target job changes — adjusted during render (React's
    // documented pattern for resetting state on a prop change) rather
    // than in an effect, since the reset itself involves no async work.
    const [trackedJobId, setTrackedJobId] = useState(jobId);

    if (jobId !== trackedJobId) {
        setTrackedJobId(jobId);
        setJob(null);
        setError(null);
    }

    useEffect(() => {
        if (!jobId) {
            return;
        }

        const activeJobId = jobId;
        const controller = new AbortController();
        let intervalId: number | null = null;

        async function poll(): Promise<void> {
            try {
                const result = await getJob(activeJobId, controller.signal);

                if (controller.signal.aborted) {
                    return;
                }

                setJob(result);
                setError(null);

                if (
                    TERMINAL_STATUSES.has(result.status) &&
                    intervalId !== null
                ) {
                    window.clearInterval(intervalId);
                    intervalId = null;
                }
            } catch (err) {
                if (controller.signal.aborted) {
                    return;
                }

                console.error("Unable to read hologram job status:", err);
                setError("Unable to read hologram job status.");
            }
        }

        void poll();

        intervalId = window.setInterval(() => {
            void poll();
        }, POLL_INTERVAL_MS);

        return () => {
            controller.abort();

            if (intervalId !== null) {
                window.clearInterval(intervalId);
            }
        };
    }, [jobId]);

    return { job, error };
}
