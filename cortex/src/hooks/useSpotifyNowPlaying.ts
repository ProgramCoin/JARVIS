import { useCallback, useEffect, useState } from "react";

import {
    getNowPlaying,
    getSpotifyStatus,
} from "../services/spotifyApi";

import type { SpotifyNowPlaying } from "../services/spotifyApi";


const NOW_PLAYING_POLL_INTERVAL_MS = 5000;
const STATUS_POLL_INTERVAL_MS = 15000;


interface SpotifyState {
    isConnected: boolean;
    isConfigured: boolean;
    isChecking: boolean;
    nowPlaying: SpotifyNowPlaying | null;
    error: string | null;
}

const INITIAL_STATE: SpotifyState = {
    isConnected: false,
    isConfigured: true,
    isChecking: true,
    nowPlaying: null,
    error: null,
};


// Tracks Spotify connection status and the currently playing track
// while JARVIS is awake. Polls status at a slow interval (to notice a
// connect/disconnect from another tab, e.g. right after the OAuth
// redirect lands) and now-playing at a faster one while connected.
export function useSpotifyNowPlaying(isAwake: boolean) {
    const [state, setState] = useState<SpotifyState>(INITIAL_STATE);
    const [refreshKey, setRefreshKey] = useState(0);

    // Reset when JARVIS goes back to idle — adjusted during render
    // rather than in an effect, mirroring this codebase's other hooks
    const [trackedIsAwake, setTrackedIsAwake] = useState(isAwake);

    if (isAwake !== trackedIsAwake) {
        setTrackedIsAwake(isAwake);

        if (!isAwake) {
            setState(INITIAL_STATE);
        }
    }

    useEffect(() => {
        if (!isAwake) {
            return;
        }

        const controller = new AbortController();
        let statusIntervalId: number | null = null;
        let nowPlayingIntervalId: number | null = null;

        async function pollNowPlaying(): Promise<void> {
            try {
                const nowPlaying = await getNowPlaying(controller.signal);

                if (controller.signal.aborted) {
                    return;
                }

                setState((current) => ({
                    ...current,
                    nowPlaying,
                    error: null,
                }));
            } catch (err) {
                if (controller.signal.aborted) {
                    return;
                }

                console.error("Unable to read Spotify now-playing:", err);
            }
        }

        async function pollStatus(): Promise<void> {
            try {
                const status = await getSpotifyStatus(controller.signal);

                if (controller.signal.aborted) {
                    return;
                }

                setState((current) => ({
                    ...current,
                    isConnected: status.connected,
                    isConfigured: status.configured,
                    isChecking: false,
                    error: null,
                    nowPlaying: status.connected ? current.nowPlaying : null,
                }));

                if (status.connected && nowPlayingIntervalId === null) {
                    void pollNowPlaying();

                    nowPlayingIntervalId = window.setInterval(() => {
                        void pollNowPlaying();
                    }, NOW_PLAYING_POLL_INTERVAL_MS);
                } else if (!status.connected && nowPlayingIntervalId !== null) {
                    window.clearInterval(nowPlayingIntervalId);
                    nowPlayingIntervalId = null;
                }
            } catch (err) {
                if (controller.signal.aborted) {
                    return;
                }

                console.error("Unable to read Spotify connection status:", err);

                setState((current) => ({
                    ...current,
                    isChecking: false,
                    error: "Unable to reach Spotify.",
                }));
            }
        }

        void pollStatus();

        statusIntervalId = window.setInterval(() => {
            void pollStatus();
        }, STATUS_POLL_INTERVAL_MS);

        return () => {
            controller.abort();

            if (statusIntervalId !== null) {
                window.clearInterval(statusIntervalId);
            }

            if (nowPlayingIntervalId !== null) {
                window.clearInterval(nowPlayingIntervalId);
            }
        };
    }, [isAwake, refreshKey]);

    // Forces an immediate status + now-playing re-poll — used right
    // after a playback command so the display doesn't wait out the
    // rest of the regular poll interval to reflect it
    const refresh = useCallback((): void => {
        setRefreshKey((key) => key + 1);
    }, []);

    return { ...state, refresh };
}
