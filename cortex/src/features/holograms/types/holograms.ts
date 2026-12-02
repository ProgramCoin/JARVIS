// Lifecycle of a hologram
export type HologramStatus = "pending" | "generating" | "ready" | "failed";

// Lifecycle of the background generation job
export type JobStatus = "queued" | "running" | "completed" | "failed";


// Request body to generate a new hologram
export type HologramCreateRequest = {
    description: string;
};


// One hologram as shown in the library
export type HologramSummary = {
    id: string;
    description: string;
    status: HologramStatus;
    createdAt: string;
    completedAt: string | null;
    // A stand-in shape: the generator was offline when this was made
    isPlaceholder: boolean;
};


// A single hologram with its job reference
export type HologramDetail = HologramSummary & {
    jobId: string;
};


// Current status of a background generation job
export type JobStatusResponse = {
    id: string;
    hologramId: string;
    status: JobStatus;
    startedAt: string | null;
    finishedAt: string | null;
    error: string | null;
};
