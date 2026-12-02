import { useState } from "react";

import { useSpotifyNowPlaying } from "../../hooks/useSpotifyNowPlaying";
import {
    connectSpotify,
    nextSpotifyTrack,
    pauseSpotify,
    playSpotify,
    previousSpotifyTrack,
    SPOTIFY_DEVELOPER_DASHBOARD_URL,
} from "../../services/spotifyApi";

import {
    PauseIcon,
    PlayIcon,
    SkipNextIcon,
    SkipPreviousIcon,
} from "./icons";

import "./spotify-widget.css";


interface SpotifyWidgetProps {
    isAwake: boolean;
}


// Small persistent "now playing" widget for whatever is already
// playing on the user's own Spotify account (their phone, desktop app,
// etc.) — this controls that existing session via Spotify Connect, it
// does not stream audio through the browser itself
export function SpotifyWidget({ isAwake }: SpotifyWidgetProps) {
    const { isConnected, isConfigured, isChecking, nowPlaying, refresh } =
        useSpotifyNowPlaying(isAwake);

    const [isBusy, setIsBusy] = useState(false);

    async function runCommand(
        command: () => Promise<void>,
    ): Promise<void> {
        if (isBusy) {
            return;
        }

        setIsBusy(true);

        try {
            await command();

            // Give Spotify's own player state a moment to update before
            // re-polling, rather than reflecting a stale snapshot
            await new Promise((resolve) => window.setTimeout(resolve, 250));

            refresh();
        } catch (error) {
            console.error("Unable to control Spotify playback:", error);
        } finally {
            setIsBusy(false);
        }
    }

    if (isChecking) {
        return null;
    }

    if (!isConnected) {
        // A fresh install (e.g. cloned from GitHub) with no Spotify app
        // of its own configured yet can't run the OAuth flow — send it
        // to Spotify's developer dashboard to set one up, rather than
        // attempting (and failing) a login with no credentials
        return (
            <div className="spotify-widget spotify-widget--disconnected">
                {isConfigured ? (
                    <button
                        type="button"
                        className="spotify-widget__connect"
                        onClick={connectSpotify}
                    >
                        Connect Spotify
                    </button>
                ) : (
                    <a
                        className="spotify-widget__connect"
                        href={SPOTIFY_DEVELOPER_DASHBOARD_URL}
                        target="_blank"
                        rel="noreferrer"
                        title="Create a Spotify app to enable this widget"
                    >
                        Set Up Spotify
                    </a>
                )}
            </div>
        );
    }

    if (!nowPlaying) {
        return (
            <div className="spotify-widget spotify-widget--idle">
                <span className="spotify-widget__idle-label">Spotify</span>
                <span className="spotify-widget__idle-hint">
                    Nothing playing
                </span>
            </div>
        );
    }

    const progressPercent =
        nowPlaying.durationMs > 0
            ? Math.min(
                100,
                (nowPlaying.progressMs / nowPlaying.durationMs) * 100,
            )
            : 0;

    return (
        <div className="spotify-widget spotify-widget--playing">
            {nowPlaying.albumArtUrl && (
                <img
                    className="spotify-widget__art"
                    src={nowPlaying.albumArtUrl}
                    alt=""
                />
            )}

            <div className="spotify-widget__meta">
                {nowPlaying.trackUrl ? (
                    <a
                        className="spotify-widget__track"
                        href={nowPlaying.trackUrl}
                        target="_blank"
                        rel="noreferrer"
                        title={nowPlaying.trackName}
                    >
                        {nowPlaying.trackName}
                    </a>
                ) : (
                    <span
                        className="spotify-widget__track"
                        title={nowPlaying.trackName}
                    >
                        {nowPlaying.trackName}
                    </span>
                )}

                <span
                    className="spotify-widget__artist"
                    title={nowPlaying.artists.join(", ")}
                >
                    {nowPlaying.artists.join(", ")}
                </span>

                <div className="spotify-widget__progress">
                    <div
                        className="spotify-widget__progress-fill"
                        style={{ width: `${progressPercent}%` }}
                    />
                </div>
            </div>

            <div className="spotify-widget__controls">
                <button
                    type="button"
                    className="spotify-widget__control"
                    onClick={() => void runCommand(previousSpotifyTrack)}
                    disabled={isBusy}
                    aria-label="Previous track"
                    title="Previous"
                >
                    <SkipPreviousIcon />
                </button>

                <button
                    type="button"
                    className="spotify-widget__control spotify-widget__control--primary"
                    onClick={() =>
                        void runCommand(
                            nowPlaying.isPlaying ? pauseSpotify : playSpotify,
                        )
                    }
                    disabled={isBusy}
                    aria-label={nowPlaying.isPlaying ? "Pause" : "Play"}
                    title={nowPlaying.isPlaying ? "Pause" : "Play"}
                >
                    {nowPlaying.isPlaying ? (
                        <PauseIcon size={20} />
                    ) : (
                        <PlayIcon size={20} />
                    )}
                </button>

                <button
                    type="button"
                    className="spotify-widget__control"
                    onClick={() => void runCommand(nextSpotifyTrack)}
                    disabled={isBusy}
                    aria-label="Next track"
                    title="Next"
                >
                    <SkipNextIcon />
                </button>
            </div>
        </div>
    );
}
