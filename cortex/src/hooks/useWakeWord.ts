import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

import type { VoiceControlStatus } from "./useVoiceControl";


const STORAGE_KEY = "jarvis.wakeWord.enabled";
const WAKE_WORD = /\bjarvis\b[,.!?]?\s*/i;

// While JARVIS is answering, only these cut it off
const STOP_WORDS = /\b(stop|cancel|quiet|enough|shut up|be quiet|never ?mind)\b/i;

// Chrome ends continuous recognition on its own every minute or so (and
// on network hiccups) — restart after a short pause while still enabled
const RESTART_DELAY_MS = 400;


// Minimal ambient typing for the Web Speech API (same slice as
// useVoiceControl.ts)
interface RecognitionResult {
    0: { transcript: string };
    isFinal: boolean;
}

interface RecognitionEvent extends Event {
    resultIndex: number;
    results: { length: number; [index: number]: RecognitionResult };
}

interface Recognition extends EventTarget {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    start: () => void;
    stop: () => void;
    abort: () => void;
    onresult: ((event: RecognitionEvent) => void) | null;
    onend: (() => void) | null;
    onerror: ((event: Event & { error: string }) => void) | null;
}

type RecognitionConstructor = new () => Recognition;


// --- persisted on/off setting ------------------------------------------

function readEnabled(): boolean {
    try {
        return window.localStorage.getItem(STORAGE_KEY) === "true";
    } catch {
        return false;
    }
}

let enabledSetting = typeof window === "undefined" ? false : readEnabled();
const listeners = new Set<() => void>();

function setEnabledSetting(next: boolean): void {
    enabledSetting = next;

    try {
        window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
        // Not persisted in a private window — still works this session
    }

    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}


export type WakeWordState = {
    isSupported: boolean;
    isEnabled: boolean;
    // Enabled and actually listening for "Jarvis" right now
    isListening: boolean;
    toggle: () => void;
};


// Hands-free activation: while enabled, the microphone listens for the
// word "Jarvis". Saying just "Jarvis" starts a normal listening turn
// (onWake); "Jarvis, open the map" runs the rest as a command straight
// away (onCommand). It steps aside whenever a voice turn is already in
// progress — the browser only allows one recognition session at a
// time — and resumes once JARVIS is idle again. Off by default since it
// keeps the microphone open; the setting is remembered.
export function useWakeWord({
    isAwake,
    voiceStatus,
    onWake,
    onCommand,
    onInterrupt,
}: {
    isAwake: boolean;
    voiceStatus: VoiceControlStatus;
    onWake: () => void;
    onCommand: (transcript: string) => void;
    // "stop" / "Jarvis, stop" while JARVIS is thinking or speaking
    onInterrupt: () => void;
}): WakeWordState {
    const isEnabled = useSyncExternalStore(subscribe, () => enabledSetting, () => false);

    const Ctor: RecognitionConstructor | undefined =
        typeof window !== "undefined"
            ? ((window as unknown as Record<string, unknown>).SpeechRecognition as RecognitionConstructor | undefined) ??
              ((window as unknown as Record<string, unknown>).webkitSpeechRecognition as RecognitionConstructor | undefined)
            : undefined;

    const isSupported = Boolean(Ctor);
    // Listens whenever the microphone is free — including while JARVIS is
    // answering, so "stop" can cut it off. Only a push-to-talk turn
    // ("listening") needs the microphone to itself.
    const shouldListen =
        isSupported && isEnabled && isAwake && voiceStatus !== "listening";

    // Latest callbacks, so the long-lived recognizer never calls stale ones
    const onWakeRef = useRef(onWake);
    const onCommandRef = useRef(onCommand);
    const onInterruptRef = useRef(onInterrupt);
    const busyRef = useRef(false);

    useEffect(() => {
        onWakeRef.current = onWake;
        onCommandRef.current = onCommand;
        onInterruptRef.current = onInterrupt;
        busyRef.current = voiceStatus === "thinking" || voiceStatus === "speaking";
    }, [onWake, onCommand, onInterrupt, voiceStatus]);

    useEffect(() => {
        if (!shouldListen || !Ctor) {
            return;
        }

        let stopped = false;
        let restartTimer: number | null = null;
        const recognition = new Ctor();

        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.lang = "en-US";

        recognition.onresult = (event) => {
            for (let index = event.resultIndex; index < event.results.length; index += 1) {
                const result = event.results[index];

                if (!result?.isFinal) {
                    continue;
                }

                const transcript = result[0]?.transcript ?? "";

                if (busyRef.current) {
                    if (STOP_WORDS.test(transcript)) {
                        onInterruptRef.current();
                    }

                    continue;
                }

                const match = WAKE_WORD.exec(transcript);

                if (!match) {
                    continue;
                }

                const command = transcript.slice(match.index + match[0].length).trim();

                // Hand the microphone over before the voice turn starts
                stopped = true;
                recognition.abort();

                if (command) {
                    onCommandRef.current(command);
                } else {
                    onWakeRef.current();
                }

                return;
            }
        };

        recognition.onerror = (event) => {
            if (event.error === "not-allowed" || event.error === "service-not-allowed") {
                // Microphone permission refused — turn the feature off
                // rather than retrying forever
                stopped = true;
                setEnabledSetting(false);
            }
        };

        recognition.onend = () => {
            if (!stopped) {
                restartTimer = window.setTimeout(() => {
                    try {
                        recognition.start();
                    } catch {
                        // Already started
                    }
                }, RESTART_DELAY_MS);
            }
        };

        try {
            recognition.start();
        } catch {
            // Starting can throw if another session is still closing
        }

        return () => {
            stopped = true;

            if (restartTimer !== null) {
                window.clearTimeout(restartTimer);
            }

            recognition.abort();
        };
    }, [shouldListen, Ctor]);

    const toggle = useCallback(() => setEnabledSetting(!enabledSetting), []);

    return {
        isSupported,
        isEnabled,
        isListening: shouldListen,
        toggle,
    };
}
