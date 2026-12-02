import { useEffect } from "react";

import { useHologramJob } from "../hooks/useHologramJob";


interface GenerationProgressProps {
    jobId: string;
    hologramId: string;
    onComplete: (hologramId: string) => void;
    onBack: () => void;
}


// Live status screen for a running hologram-generation job — polls via
// useHologramJob and hands off to the caller once the job completes.
// Unlike Ultron's multi-stage research progress, there's just one
// external call in flight (hologram-service's /generate), so this is a
// single indeterminate "generating" state rather than a percent/stage
// breakdown.
export function GenerationProgress({
    jobId,
    hologramId,
    onComplete,
    onBack,
}: GenerationProgressProps) {
    const { job, error } = useHologramJob(jobId);

    useEffect(() => {
        if (job?.status === "completed") {
            onComplete(hologramId);
        }
    }, [job?.status, hologramId, onComplete]);

    return (
        <div className="holograms-progress">
            <div className="holograms-progress__header">
                <h2>Generating hologram</h2>

                <button
                    type="button"
                    className="holograms-progress__back"
                    onClick={onBack}
                >
                    Back to library
                </button>
            </div>

            {error && <p className="holograms-progress__error">{error}</p>}

            {job && job.status !== "failed" && (
                <div className="holograms-progress__status">
                    <span className="holograms-progress__spinner" aria-hidden="true" />
                    <span>
                        {job.status === "queued"
                            ? "Queued..."
                            : "Rendering your description into 3D..."}
                    </span>
                </div>
            )}

            {job?.status === "failed" && (
                <p className="holograms-progress__error">
                    {job.error ?? "Hologram generation failed."}
                </p>
            )}

            {!job && !error && (
                <p className="holograms-progress__loading">Connecting...</p>
            )}
        </div>
    );
}
