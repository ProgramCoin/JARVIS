// Supported report severity levels
export type IntelligenceSeverity =
    | "informational"
    | "advisory"
    | "important"
    | "critical";


// One enriched intelligence report
export interface IntelligenceReport {
    title: string;
    source: string;
    url: string;
    publishedAt: string | null;
    summary: string | null;
    author: string | null;
    imageUrl: string | null;
    categories: string[];
    severity: IntelligenceSeverity;
}


// Aggregated intelligence summary
export interface IntelligenceSummary {
    brief: string;
    activityLevel: "low" | "moderate" | "high";
    confidence: number;
    categories: string[];
    topSources: string[];
    lastUpdated: string;
}


// Complete backend response
export interface LocationIntelligenceResponse {
    location: string;
    status: "ready" | "empty";
    reportCount: number;
    updatedAt: string;
    summary: IntelligenceSummary;
    reports: IntelligenceReport[];
}


// Core API address
const CORE_API_URL =
    import.meta.env.VITE_CORE_API_URL ??
    "http://localhost:9000";


// Request intelligence for one selected location
export async function fetchTargetIntelligence(
    location: string,
    region: string | null,
    signal?: AbortSignal,
): Promise<LocationIntelligenceResponse> {
    const requestUrl = new URL(
        "/intelligence/news",
        CORE_API_URL,
    );

    requestUrl.searchParams.set(
        "location",
        location,
    );

    if (region) {
        requestUrl.searchParams.set(
            "region",
            region,
        );
    }

    requestUrl.searchParams.set(
        "limit",
        "8",
    );

    const response = await fetch(
        requestUrl.toString(),
        {
            signal,
        },
    );

    if (!response.ok) {
        throw new Error(
            `Core returned HTTP ${response.status}.`,
        );
    }

    return await response.json() as
        LocationIntelligenceResponse;
}