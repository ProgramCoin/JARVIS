import { useEffect, useRef } from "react";


// Songs available in public/audio/, played in random rotation while
// JARVIS is awake. public/speech/ is excluded — that folder holds a
// spoken interview clip, not music.
const TRACK_FILES = [
    "AC_DC - Back In Black (Lyrics).mp3",
    "AC_DC - Thunderstruck.mp3",
    "Spider-Man_ No Way Home theme (Short version of Arachnoverture).mp3",
    "The Clash - Should I Stay or Should I Go (Lyrics).mp3",
    "The RAMONES - Blitzkrieg Bop (Music Video).mp3",
];

// Kept well below full volume so it reads as ambient background music
// rather than competing with the interface
const AMBIENT_VOLUME = 0.125;

const FADE_OUT_DURATION_MS = 500;


function trackUrl(file: string): string {
    return `/audio/${encodeURIComponent(file)}`;
}


// Pick a random track, avoiding an immediate repeat of the last one
// played whenever more than one track is available
function pickNextTrack(lastFile: string | null): string {
    if (TRACK_FILES.length <= 1) {
        return TRACK_FILES[0];
    }

    const candidates = TRACK_FILES.filter((file) => file !== lastFile);

    return candidates[Math.floor(Math.random() * candidates.length)];
}


// Plays a random rotation of ambient tracks while JARVIS is awake —
// one plays through, then another random track follows — fading out
// smoothly rather than cutting off abruptly when JARVIS goes back to
// idle. The wake action that flips `isAwake` true is always a direct
// user gesture (a click or keypress on the idle screen), so autoplay
// here is allowed under standard browser autoplay policy.
//
// duckForVoice silences ambient music for the duration of a voice
// interaction (see useVoiceControl.ts's non-idle states) — being
// spoken to or hearing JARVIS reply shouldn't compete with background
// music, or make it harder for speech recognition to pick up the
// command. Independent of isStopped below, so a voice interaction
// ending never restarts music the user stopped, and a "stop the music"
// spoken during an interaction sticks after it ends.
//
// isStopped (the "stop the music" / "resume the music" voice commands)
// actually pauses playback rather than muting it, so resuming picks up
// at the same point in the same track. It survives a sleep/wake: a
// stopped player wakes up stopped.
export function useAmbientMusic(
    isAwake: boolean,
    duckForVoice: boolean,
    isStopped: boolean,
) {
    const lastTrackRef = useRef<string | null>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const mutedRef = useRef(false);
    const stoppedRef = useRef(isStopped);

    const isSilenced = duckForVoice;

    // Keep the live audio element's volume in sync with voice ducking
    // without restarting the current track
    useEffect(() => {
        mutedRef.current = isSilenced;

        if (audioRef.current) {
            audioRef.current.volume = isSilenced ? 0 : AMBIENT_VOLUME;
        }
    }, [isSilenced]);

    // Pause or resume in place
    useEffect(() => {
        stoppedRef.current = isStopped;

        const audio = audioRef.current;

        if (!audio || !audio.src) {
            return;
        }

        if (isStopped) {
            audio.pause();
        } else {
            void audio.play().catch((error) => {
                console.error("Unable to resume ambient playback:", error);
            });
        }
    }, [isStopped]);

    useEffect(() => {
        if (!isAwake) {
            return;
        }

        const audio = new Audio();
        audioRef.current = audio;

        function playNext(): void {
            const file = pickNextTrack(lastTrackRef.current);
            lastTrackRef.current = file;

            audio.src = trackUrl(file);
            audio.currentTime = 0;
            audio.volume = mutedRef.current ? 0 : AMBIENT_VOLUME;

            // Stopped by command — load the track but wait for "resume"
            if (stoppedRef.current) {
                return;
            }

            void audio.play().catch((error) => {
                console.error("Unable to start ambient playback:", error);
            });
        }

        audio.volume = mutedRef.current ? 0 : AMBIENT_VOLUME;
        audio.addEventListener("ended", playNext);
        playNext();

        return () => {
            audio.removeEventListener("ended", playNext);
            audioRef.current = null;

            const fadeStartVolume = audio.volume;
            const fadeStartTime = performance.now();

            function fadeStep(): void {
                const elapsed = performance.now() - fadeStartTime;
                const progress = Math.min(1, elapsed / FADE_OUT_DURATION_MS);

                audio.volume = fadeStartVolume * (1 - progress);

                if (progress < 1) {
                    requestAnimationFrame(fadeStep);
                } else {
                    audio.pause();
                    audio.src = "";
                }
            }

            requestAnimationFrame(fadeStep);
        };
    }, [isAwake]);
}
