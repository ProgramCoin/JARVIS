import type { LocationResult } from "../types/maps";

const API_BASE_URL =
    import.meta.env.VITE_API_BASE_URL ??
    "http://localhost:9000";

export async function searchLocation(
    query: string,
): Promise<LocationResult[]> {
    const trimmedQuery = query.trim();

    if (!trimmedQuery) {
        return [];
    }

    const url = new URL(
        "/maps/search",
        API_BASE_URL,
    );

    url.searchParams.set("q", trimmedQuery);

    const response = await fetch(url);

    if (!response.ok) {
        let message = `Map search failed with status ${response.status}.`;

        try {
            const body = await response.json();

            if (
                typeof body === "object" &&
                body !== null &&
                "detail" in body &&
                typeof body.detail === "string"
            ) {
                message = body.detail;
            }
        } catch {
            // Keep the default error message.
        }

        throw new Error(message);
    }

    const data: unknown = await response.json();

    if (!Array.isArray(data)) {
        throw new Error(
            "The map server returned an unexpected response.",
        );
    }

    return data as LocationResult[];
}