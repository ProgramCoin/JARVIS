// Ultron feature types
import type {
    AnswerResponse,
    CurriculumResponse,
    JobStatusResponse,
    ProfileCreateRequest,
    ProfileDetail,
    ProfileSummary,
    QuestionRequest,
    SourceMeta,
    SubtopicResult,
    ClarifyQuestion,
    PlanSubtopic,
} from "../types/ultron";
import { CORE_API_URL } from "../../../services/apiBase";


// Read the Core API address from the Cortex environment — standardized
// on VITE_CORE_API_URL (the app-shell's own env var) rather than
// mapsApi.ts's VITE_API_BASE_URL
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


// Shared fetch wrapper — every /ultron endpoint returns JSON (or no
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
            `Ultron request failed with status ${response.status}`,
        );

        throw new Error(message);
    }

    if (response.status === 204) {
        return undefined as T;
    }

    return (await response.json()) as T;
}


export async function createProfile(
    request: ProfileCreateRequest,
): Promise<ProfileDetail> {
    return requestJson<ProfileDetail>("/ultron/profiles", {
        method: "POST",
        body: JSON.stringify(request),
    });
}


export async function listProfiles(
    signal?: AbortSignal,
): Promise<ProfileSummary[]> {
    const data = await requestJson<unknown>("/ultron/profiles", { signal });

    if (!Array.isArray(data)) {
        throw new Error("Ultron returned an unexpected profiles response.");
    }

    return data as ProfileSummary[];
}


export async function getProfile(
    profileId: string,
    signal?: AbortSignal,
): Promise<ProfileDetail> {
    return requestJson<ProfileDetail>(
        `/ultron/profiles/${encodeURIComponent(profileId)}`,
        { signal },
    );
}


export async function deleteProfile(profileId: string): Promise<void> {
    await requestJson<void>(
        `/ultron/profiles/${encodeURIComponent(profileId)}`,
        { method: "DELETE" },
    );
}


export async function getJob(
    jobId: string,
    signal?: AbortSignal,
): Promise<JobStatusResponse> {
    return requestJson<JobStatusResponse>(
        `/ultron/jobs/${encodeURIComponent(jobId)}`,
        { signal },
    );
}


// Ask a running research job to stop at its next safe point
export async function stopJob(jobId: string): Promise<void> {
    await requestJson<unknown>(
        `/ultron/jobs/${encodeURIComponent(jobId)}/stop`,
        { method: "POST" },
    );
}


// Continue a stopped/partial profile — returns it with the new job id
export async function resumeProfile(
    profileId: string,
): Promise<ProfileDetail> {
    return requestJson<ProfileDetail>(
        `/ultron/profiles/${encodeURIComponent(profileId)}/resume`,
        { method: "POST" },
    );
}


export async function listSubtopics(
    profileId: string,
    signal?: AbortSignal,
): Promise<SubtopicResult[]> {
    const data = await requestJson<unknown>(
        `/ultron/profiles/${encodeURIComponent(profileId)}/subtopics`,
        { signal },
    );

    if (!Array.isArray(data)) {
        throw new Error("Ultron returned an unexpected subtopics response.");
    }

    return data as SubtopicResult[];
}


export async function listSources(
    profileId: string,
    signal?: AbortSignal,
): Promise<SourceMeta[]> {
    const data = await requestJson<unknown>(
        `/ultron/profiles/${encodeURIComponent(profileId)}/sources`,
        { signal },
    );

    if (!Array.isArray(data)) {
        throw new Error("Ultron returned an unexpected sources response.");
    }

    return data as SourceMeta[];
}


export async function askQuestion(
    profileId: string,
    question: string,
): Promise<AnswerResponse> {
    const request: QuestionRequest = { question };

    const data = await requestJson<unknown>(
        `/ultron/profiles/${encodeURIComponent(profileId)}/ask`,
        {
            method: "POST",
            body: JSON.stringify(request),
        },
    );

    if (
        typeof data !== "object" ||
        data === null ||
        !("answer" in data) ||
        !("citations" in data)
    ) {
        throw new Error("Ultron returned an unexpected answer response.");
    }

    return data as AnswerResponse;
}


export async function getCurriculum(
    profileId: string,
    signal?: AbortSignal,
): Promise<CurriculumResponse> {
    const data = await requestJson<unknown>(
        `/ultron/profiles/${encodeURIComponent(profileId)}/curriculum`,
        { signal },
    );

    if (
        typeof data !== "object" ||
        data === null ||
        !("modules" in data) ||
        !Array.isArray((data as { modules: unknown }).modules)
    ) {
        throw new Error(
            "Ultron returned an unexpected curriculum response.",
        );
    }

    return data as CurriculumResponse;
}



// The 2-3 questions worth answering before research starts
export async function clarifyResearch(
    subject: string,
    goal: string,
): Promise<ClarifyQuestion[]> {
    return requestJson<ClarifyQuestion[]>("/ultron/clarify", {
        method: "POST",
        body: JSON.stringify({ subject, goal }),
    });
}


// Approve a reviewed plan (in research order) and continue the research
export async function approvePlan(
    profileId: string,
    subtopics: PlanSubtopic[],
): Promise<ProfileDetail> {
    return requestJson<ProfileDetail>(
        `/ultron/profiles/${encodeURIComponent(profileId)}/plan`,
        { method: "POST", body: JSON.stringify({ subtopics }) },
    );
}


export async function setRefreshSchedule(
    profileId: string,
    refreshDays: number,
): Promise<ProfileDetail> {
    return requestJson<ProfileDetail>(
        `/ultron/profiles/${encodeURIComponent(profileId)}`,
        { method: "PATCH", body: JSON.stringify({ refreshDays }) },
    );
}


// Re-search the profile for new sources now
export async function refreshProfile(profileId: string): Promise<ProfileDetail> {
    return requestJson<ProfileDetail>(
        `/ultron/profiles/${encodeURIComponent(profileId)}/refresh`,
        { method: "POST" },
    );
}


export function exportUrl(profileId: string, format: "md" | "html"): string {
    return `${API_BASE_URL}/ultron/profiles/${encodeURIComponent(profileId)}/export?format=${format}`;
}


// --- across profiles; your own documents ----------------------------------

export type ComparisonSource = { title: string; url: string; domain: string };

export type ProfileComparison = {
    profileA: { id: string; subject: string };
    profileB: { id: string; subject: string };
    summary: string;
    agreements: string[];
    differences: string[];
    onlyA: string[];
    onlyB: string[];
    // Citation number → source, per profile ([A3] → sourcesA[3])
    sourcesA: Record<string, ComparisonSource>;
    sourcesB: Record<string, ComparisonSource>;
};

export type AskAllCitation = {
    number: number;
    profileId: string;
    profileSubject: string;
    title: string;
    url: string;
};

export type DocumentResult = {
    sourceId: string;
    number: number | null;
    title: string;
    subtopic: string | null;
    rewroteSubtopic: boolean;
};


export async function compareProfiles(
    profileA: string,
    profileB: string,
): Promise<ProfileComparison> {
    return requestJson<ProfileComparison>("/ultron/compare", {
        method: "POST",
        body: JSON.stringify({ profileA, profileB }),
    });
}


export async function askAllResearch(
    question: string,
): Promise<{ answer: string; citations: AskAllCitation[] }> {
    return requestJson("/ultron/ask-all", {
        method: "POST",
        body: JSON.stringify({ question }),
    });
}


// Upload a PDF/text/Markdown/HTML file into a profile
export async function uploadDocument(
    profileId: string,
    file: File,
): Promise<DocumentResult> {
    const form = new FormData();
    form.append("file", file);

    const response = await fetch(
        `${API_BASE_URL}/ultron/profiles/${encodeURIComponent(profileId)}/documents`,
        { method: "POST", body: form },
    );

    if (!response.ok) {
        throw new Error(
            await extractErrorMessage(response, `Upload failed (${response.status}).`),
        );
    }

    return (await response.json()) as DocumentResult;
}


export async function addLink(profileId: string, url: string): Promise<DocumentResult> {
    return requestJson<DocumentResult>(
        `/ultron/profiles/${encodeURIComponent(profileId)}/links`,
        { method: "POST", body: JSON.stringify({ url }) },
    );
}
