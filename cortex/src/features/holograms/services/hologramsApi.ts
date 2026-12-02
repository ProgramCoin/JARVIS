// Holograms feature types
import type {
    HologramCreateRequest,
    HologramDetail,
    HologramSummary,
    JobStatusResponse,
} from "../types/holograms";
import { CORE_API_URL } from "../../../services/apiBase";


// Read the Core API address from the Cortex environment — standardized
// on VITE_CORE_API_URL (the app-shell's own env var)
const API_BASE_URL = CORE_API_URL;


// Extract a useful error message from a failed response's JSON `detail`
// field, falling back to the HTTP status if the body isn't shaped that way
async function extractErrorMessage(
    response: Response,
    fallback: string,
): Promise<string> {
    try {
        const body: unknown = await response.json();

        if (
            typeof body === "object" &&
            body !== null &&
            "detail" in body &&
            typeof body.detail === "string"
        ) {
            return body.detail;
        }
    } catch {
        // Keep the fallback message
    }

    return fallback;
}


// Shared fetch wrapper — every /holograms endpoint returns JSON (or no
// body, for the 204 delete response) and reports errors the same way
async function requestJson<T>(
    path: string,
    init?: RequestInit,
): Promise<T> {
    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...init,
        headers: {
            Accept: "application/json",
            ...(init?.body ? { "Content-Type": "application/json" } : {}),
            ...init?.headers,
        },
    });

    if (!response.ok) {
        const message = await extractErrorMessage(
            response,
            `Holograms request failed with status ${response.status}`,
        );

        throw new Error(message);
    }

    if (response.status === 204) {
        return undefined as T;
    }

    return (await response.json()) as T;
}


export async function createHologram(
    request: HologramCreateRequest,
): Promise<HologramDetail> {
    return requestJson<HologramDetail>("/holograms", {
        method: "POST",
        body: JSON.stringify(request),
    });
}


export async function listHolograms(
    signal?: AbortSignal,
): Promise<HologramSummary[]> {
    const data = await requestJson<unknown>("/holograms", { signal });

    if (!Array.isArray(data)) {
        throw new Error("Holograms returned an unexpected library response.");
    }

    return data as HologramSummary[];
}


export async function getHologram(
    hologramId: string,
    signal?: AbortSignal,
): Promise<HologramDetail> {
    return requestJson<HologramDetail>(
        `/holograms/${encodeURIComponent(hologramId)}`,
        { signal },
    );
}


export async function deleteHologram(hologramId: string): Promise<void> {
    await requestJson<void>(
        `/holograms/${encodeURIComponent(hologramId)}`,
        { method: "DELETE" },
    );
}


export async function getJob(
    jobId: string,
    signal?: AbortSignal,
): Promise<JobStatusResponse> {
    return requestJson<JobStatusResponse>(
        `/holograms/jobs/${encodeURIComponent(jobId)}`,
        { signal },
    );
}


// The GLB model's playable URL — not fetched via requestJson (it's
// binary, not JSON), just resolved for <HologramViewer>'s useGLTF() call
export function getModelUrl(hologramId: string): string {
    return `${API_BASE_URL}/holograms/${encodeURIComponent(hologramId)}/model.glb`;
}
