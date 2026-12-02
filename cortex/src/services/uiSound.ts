// Interface sound effects — short synthesized tones (Web Audio, no audio
// files), kept quiet so they read as feedback rather than noise. A single
// mute setting is shared app-wide (persisted per browser) and readable
// from any component through useUiSoundEnabled().

import { useSyncExternalStore } from "react";


export type UiSound =
    | "open"      // a feature or panel opens
    | "close"     // a feature closes
    | "confirm"   // an action registered (e.g. listening started)
    | "notify"    // a notification arrived
    | "error";    // something failed


type Tone = {
    frequency: number;
    endFrequency?: number;
    start: number;      // seconds after the sound begins
    duration: number;   // seconds
    type?: OscillatorType;
    gain?: number;
};


const SOUNDS: Record<UiSound, Tone[]> = {
    open: [
        { frequency: 520, endFrequency: 880, start: 0, duration: 0.12 },
        { frequency: 1320, start: 0.09, duration: 0.08, gain: 0.5 },
    ],
    close: [
        { frequency: 760, endFrequency: 420, start: 0, duration: 0.14 },
    ],
    confirm: [
        { frequency: 880, start: 0, duration: 0.06 },
        { frequency: 1320, start: 0.07, duration: 0.08 },
    ],
    notify: [
        { frequency: 1046, start: 0, duration: 0.09, type: "triangle" },
        { frequency: 1568, start: 0.1, duration: 0.16, type: "triangle", gain: 0.7 },
    ],
    error: [
        { frequency: 220, endFrequency: 160, start: 0, duration: 0.18, type: "square", gain: 0.35 },
        { frequency: 196, start: 0.2, duration: 0.16, type: "square", gain: 0.3 },
    ],
};

// Master level — deliberately low
const MASTER_GAIN = 0.06;

const STORAGE_KEY = "jarvis.uiSound.enabled";


// --- mute setting (external store) ----------------------------------

function readStoredEnabled(): boolean {
    try {
        return window.localStorage.getItem(STORAGE_KEY) !== "false";
    } catch {
        return true;
    }
}

let enabled = typeof window === "undefined" ? true : readStoredEnabled();
const listeners = new Set<() => void>();

export function setUiSoundEnabled(next: boolean): void {
    enabled = next;

    try {
        window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
        // Storage unavailable (private window) — the setting just won't persist
    }

    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useUiSoundEnabled(): boolean {
    return useSyncExternalStore(subscribe, () => enabled, () => true);
}


// --- theme -----------------------------------------------------------

// Ultron's page plays the same cues lower and with a harder, more
// mechanical timbre than Jarvis's clean sine chirps
export type UiSoundTheme = "jarvis" | "ultron";

const ULTRON_PITCH = 0.66;

let theme: UiSoundTheme = "jarvis";

export function setUiSoundTheme(next: UiSoundTheme): void {
    theme = next;
}


// --- playback --------------------------------------------------------

let context: AudioContext | null = null;

function getContext(): AudioContext | null {
    if (typeof window === "undefined" || !("AudioContext" in window)) {
        return null;
    }

    context ??= new AudioContext();

    // Browsers start the context suspended until a user gesture; every
    // sound in this app follows one, so resuming here is enough
    if (context.state === "suspended") {
        void context.resume();
    }

    return context;
}


export function playUiSound(sound: UiSound): void {
    if (!enabled) {
        return;
    }

    const audio = getContext();

    if (!audio) {
        return;
    }

    const now = audio.currentTime;
    const isUltron = theme === "ultron";
    const pitch = isUltron ? ULTRON_PITCH : 1;

    for (const tone of SOUNDS[sound]) {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        const start = now + tone.start;
        const end = start + tone.duration;
        // Triangle/square carry more harmonics than sine, so they read
        // louder at the same gain — trimmed to keep Ultron's cues level
        const peak = MASTER_GAIN * (tone.gain ?? 1) * (isUltron ? 0.8 : 1);

        oscillator.type = isUltron
            ? tone.type === "square" ? "square" : "triangle"
            : tone.type ?? "sine";
        oscillator.frequency.setValueAtTime(tone.frequency * pitch, start);

        if (tone.endFrequency) {
            oscillator.frequency.exponentialRampToValueAtTime(
                tone.endFrequency * pitch,
                end,
            );
        }

        // Short attack and an exponential tail — no clicks
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(peak, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);

        oscillator.connect(gain).connect(audio.destination);
        oscillator.start(start);
        oscillator.stop(end + 0.02);
    }
}
