import { CORE_API_URL } from "./apiBase";

// Read the Core API address from the Cortex environment — same
// convention as coreApi.ts


export type SpotifyStatus = {
    connected: boolean;
    configured: boolean;
};


// Where a fresh (e.g. cloned-from-GitHub) install with no Spotify app
// of its own should go to set one up
export const SPOTIFY_DEVELOPER_DASHBOARD_URL =
    "https://developer.spotify.com/dashboard";


export type SpotifyNowPlaying = {
    isPlaying: boolean;
    trackName: string;
    artists: string[];
    albumArtUrl: string | null;
    progressMs: number;
    durationMs: number;
    trackUrl: string | null;
};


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


// Navigate the whole page to Core's OAuth kickoff — this is a real
// browser navigation (following redirects through Spotify's own login
// page), not a fetch, so it isn't subject to CORS
export function connectSpotify(): void {
    window.location.href = `${CORE_API_URL}/spotify/login`;
}


export async function getSpotifyStatus(
    signal?: AbortSignal,
): Promise<SpotifyStatus> {
    const response = await fetch(`${CORE_API_URL}/spotify/status`, {
        headers: { Accept: "application/json" },
        signal,
    });

    if (!response.ok) {
        throw new Error(
            await extractErrorMessage(
                response,
                `Spotify status request failed with status ${response.status}`,
            ),
        );
    }

    return (await response.json()) as SpotifyStatus;
}


export async function disconnectSpotify(): Promise<void> {
    const response = await fetch(`${CORE_API_URL}/spotify/disconnect`, {
        method: "POST",
    });

    if (!response.ok) {
        throw new Error(
            await extractErrorMessage(
                response,
                `Spotify disconnect failed with status ${response.status}`,
            ),
        );
    }
}


export async function getNowPlaying(
    signal?: AbortSignal,
): Promise<SpotifyNowPlaying | null> {
    const response = await fetch(`${CORE_API_URL}/spotify/now-playing`, {
        headers: { Accept: "application/json" },
        signal,
    });

    if (!response.ok) {
        throw new Error(
            await extractErrorMessage(
                response,
                `Spotify now-playing request failed with status ${response.status}`,
            ),
        );
    }

    const data: unknown = await response.json();

    return data === null ? null : (data as SpotifyNowPlaying);
}


async function sendPlaybackCommand(path: string): Promise<void> {
    const response = await fetch(`${CORE_API_URL}${path}`, {
        method: "POST",
    });

    if (!response.ok) {
        throw new Error(
            await extractErrorMessage(
                response,
                `Spotify playback command failed with status ${response.status}`,
            ),
        );
    }
}


export function playSpotify(): Promise<void> {
    return sendPlaybackCommand("/spotify/play");
}


export function pauseSpotify(): Promise<void> {
    return sendPlaybackCommand("/spotify/pause");
}


export function nextSpotifyTrack(): Promise<void> {
    return sendPlaybackCommand("/spotify/next");
}


export function previousSpotifyTrack(): Promise<void> {
    return sendPlaybackCommand("/spotify/previous");
}
