import type { Coordinates, LocationResult } from "../types/maps";
import { CORE_API_URL } from "../../../services/apiBase";

const API_BASE_URL = CORE_API_URL;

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

// Identify the place at a specific point clicked on the map
export async function reverseGeocode(
    coordinates: Coordinates,
): Promise<LocationResult> {
    const url = new URL(
        "/maps/reverse",
        API_BASE_URL,
    );

    url.searchParams.set(
        "lat",
        coordinates.latitude.toString(),
    );

    url.searchParams.set(
        "lon",
        coordinates.longitude.toString(),
    );

    const response = await fetch(url);

    if (!response.ok) {
        let message = `Reverse geocoding failed with status ${response.status}.`;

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

    if (
        typeof data !== "object" ||
        data === null ||
        !("coordinates" in data)
    ) {
        throw new Error(
            "The map server returned an unexpected response.",
        );
    }

    return data as LocationResult;
}

// Same as reverseGeocode, but scoped to the country (or US state) that
// point sits in rather than a city — used when the map is zoomed out
// too far for a city-level target to mean anything. Accepts a signal
// since this is called from a map moveend handler that supersedes its
// own in-flight requests as the operator keeps panning.
export async function reverseGeocodeRegion(
    coordinates: Coordinates,
    signal?: AbortSignal,
): Promise<LocationResult> {
    const url = new URL(
        "/maps/reverse-region",
        API_BASE_URL,
    );

    url.searchParams.set(
        "lat",
        coordinates.latitude.toString(),
    );

    url.searchParams.set(
        "lon",
        coordinates.longitude.toString(),
    );

    const response = await fetch(url, { signal });

    if (!response.ok) {
        let message = `Reverse geocoding failed with status ${response.status}.`;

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

    if (
        typeof data !== "object" ||
        data === null ||
        !("coordinates" in data)
    ) {
        throw new Error(
            "The map server returned an unexpected response.",
        );
    }

    return data as LocationResult;
}