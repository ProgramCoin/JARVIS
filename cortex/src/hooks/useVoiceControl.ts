import { useCallback, useEffect, useRef, useState } from "react";

import { speakText, streamChatCommand } from "../services/coreApi";
import { matchVoiceCommand } from "../services/voiceCommands";
import type { VoiceCommandContext } from "../services/voiceCommands";
import type { JarvisStreamEvent } from "../types/core";


// Minimal ambient typing for the Web Speech API — not part of
// TypeScript's DOM lib, and this project deliberately adds no speech
// packages (browser-native STT was the chosen approach), so just the
// slice actually used here is declared by hand.
interface SpeechRecognitionResultLike {
    0: { transcript: string };
    isFinal: boolean;
}

interface SpeechRecognitionEventLike extends Event {
    results: {
        length: number;
        [index: number]: SpeechRecognitionResultLike;
    };
}

interface SpeechRecognitionErrorEventLike extends Event {
    error: string;
}

interface SpeechRecognitionLike extends EventTarget {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    start: () => void;
    stop: () => void;
    onresult: ((event: SpeechRecognitionEventLike) => void) | null;
    onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
    onend: (() => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

declare global {
    interface Window {
        SpeechRecognition?: SpeechRecognitionConstructor;
        webkitSpeechRecognition?: SpeechRecognitionConstructor;
    }
}


export type VoiceControlStatus =
    | "idle"
    | "listening"
    | "thinking"
    | "speaking"
    | "error";


// What's being said right now, for the live captions under the core:
// your words as you speak them, then JARVIS's reply as it streams in
export type VoiceCaption = {
    speaker: "user" | "jarvis";
    text: string;
};


// How long a finished exchange stays on screen before fading
const CAPTION_LINGER_MS = 4500;


export type VoiceControlState = {
    // False on browsers with no SpeechRecognition implementation (e.g.
    // Firefox) — the UI hides the mic control entirely rather than
    // offering a control that can never work
    isSupported: boolean;

    status: VoiceControlStatus;
    errorMessage: string | null;

    // Starts listening for one command, or stops early if already
    // listening — push-to-talk, not always-on
    toggleListening: () => void;

    // Cut JARVIS off mid-reply (also what pressing the mic does then)
    interrupt: () => void;

    // Speak something unprompted (reminders, the briefing) when idle
    say: (text: string) => void;

    // Run a transcript as if it had just been spoken (used by the wake
    // word for "Jarvis, <command>")
    submitTranscript: (transcript: string) => void;

    // Live caption, or null when nothing is being said
    caption: VoiceCaption | null;
};


// Push-to-talk voice control: click to speak one command or question.
// A recognized transcript either runs a known Mission Control action
// (see voiceCommands.ts) or, if nothing matches, falls straight through
// to the same SSE chat pipeline ChatPanel.tsx already uses — so JARVIS
// can still be asked or told anything, not just the fixed command list.
// Either path is spoken back through Fish Audio's TTS (/voice/speak).
export function useVoiceControl(
    ctx: VoiceCommandContext,
    isAwake: boolean,
): VoiceControlState {
    const [status, setStatus] = useState<VoiceControlStatus>("idle");
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [caption, setCaption] = useState<VoiceCaption | null>(null);
    const captionTimerRef = useRef<number | null>(null);

    const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const abortControllerRef = useRef<AbortController | null>(null);

    // Resolves the in-progress spoken reply (set while speaking)
    const finishSpeakingRef = useRef<(() => void) | null>(null);


    const cancelCaptionClear = useCallback((): void => {
        if (captionTimerRef.current !== null) {
            window.clearTimeout(captionTimerRef.current);
            captionTimerRef.current = null;
        }
    }, []);

    // Let the finished exchange linger briefly, then clear it
    const scheduleCaptionClear = useCallback((): void => {
        cancelCaptionClear();
        captionTimerRef.current = window.setTimeout(() => {
            setCaption(null);
            captionTimerRef.current = null;
        }, CAPTION_LINGER_MS);
    }, [cancelCaptionClear]);

    const SpeechRecognitionCtor =
        typeof window !== "undefined"
            ? window.SpeechRecognition ?? window.webkitSpeechRecognition
            : undefined;

    const isSupported = Boolean(SpeechRecognitionCtor);


    // Speaks text in JARVIS's cloned voice through a single reused
    // <audio> element (same lightweight pattern as useAmbientMusic.ts)
    const speak = useCallback(async (text: string): Promise<void> => {
        const trimmed = text.trim();

        if (!trimmed) {
            setStatus("idle");
            scheduleCaptionClear();
            return;
        }

        setCaption({ speaker: "jarvis", text: trimmed });
        setStatus("speaking");

        try {
            const blob = await speakText(trimmed);
            const url = URL.createObjectURL(blob);

            if (!audioRef.current) {
                audioRef.current = new Audio();
            }

            const audio = audioRef.current;

            await new Promise<void>((resolve) => {
                const finish = () => {
                    finishSpeakingRef.current = null;
                    URL.revokeObjectURL(url);
                    resolve();
                };

                // Lets interrupt() end the reply early
                finishSpeakingRef.current = finish;

                audio.onended = finish;
                audio.onerror = finish;

                audio.src = url;
                void audio.play().catch(finish);
            });
        } catch (error) {
            // Voice output not configured/reachable — degrade to
            // silent rather than surfacing an error for a nice-to-have
            console.error("Unable to speak response:", error);
        } finally {
            setStatus("idle");
            scheduleCaptionClear();
        }
    }, [scheduleCaptionClear]);


    // Stop JARVIS mid-reply: cancel the request if it's still thinking,
    // stop the audio if it's speaking, and go back to idle
    const interrupt = useCallback((): void => {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        audioRef.current?.pause();
        finishSpeakingRef.current?.();
        setStatus("idle");
        scheduleCaptionClear();
    }, [scheduleCaptionClear]);


    const handleTranscript = useCallback((transcript: string): void => {
        const normalized = transcript.trim().toLowerCase();

        if (!normalized) {
            setStatus("idle");
            return;
        }

        const command = matchVoiceCommand(normalized);

        if (command) {
            // Some commands take their argument from what was said
            // ("research turbo sizing")
            const ack =
                typeof command.ack === "function"
                    ? command.ack(normalized)
                    : command.ack;

            void Promise.resolve(command.run(ctx, normalized))
                .then(() => {
                    if (ack) {
                        void speak(ack);
                    } else {
                        setStatus("idle");
                        scheduleCaptionClear();
                    }
                })
                .catch((error: unknown) => {
                    console.error("Voice command failed:", error);
                    setErrorMessage(
                        error instanceof Error
                            ? error.message
                            : "That command failed.",
                    );
                    setStatus("error");
                });

            return;
        }

        // No known command matched — treat it as a normal chat message
        setStatus("thinking");

        const controller = new AbortController();
        abortControllerRef.current = controller;

        // JARVIS's reply, accumulated chunk by chunk for the caption
        let replyText = "";

        function handleStreamEvent(event: JarvisStreamEvent): void {
            switch (event.type) {
                case "state_changed":
                    setStatus("thinking");
                    break;

                case "response_started":
                    replyText = "";
                    break;

                case "response_chunk":
                    replyText += event.content;
                    setCaption({ speaker: "jarvis", text: replyText });
                    break;

                case "response_finished":
                    void speak(event.response);
                    break;

                case "stream_error":
                    setErrorMessage(event.message || "Something went wrong.");
                    setStatus("error");
                    break;
            }
        }

        streamChatCommand(transcript, {
            onEvent: handleStreamEvent,
            signal: controller.signal,
        }).catch((error: unknown) => {
            if (controller.signal.aborted) {
                return;
            }

            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : "Unable to reach JARVIS.",
            );
            setStatus("error");
        });
    }, [ctx, speak, scheduleCaptionClear]);


    const toggleListening = useCallback((): void => {
        if (!isAwake || !SpeechRecognitionCtor) {
            return;
        }

        if (status === "listening") {
            recognitionRef.current?.stop();
            return;
        }

        if (status === "thinking" || status === "speaking") {
            // Pressing the mic mid-reply cuts JARVIS off
            interrupt();
            return;
        }

        setErrorMessage(null);
        cancelCaptionClear();
        setCaption(null);

        const recognition = new SpeechRecognitionCtor();
        recognition.continuous = false;
        // Partial results drive the live caption; only the final one is
        // acted on
        recognition.interimResults = true;
        recognition.lang = "en-US";

        let handled = false;

        recognition.onresult = (event) => {
            let transcript = "";

            for (let index = 0; index < event.results.length; index += 1) {
                transcript += event.results[index]?.[0]?.transcript ?? "";
            }

            setCaption({ speaker: "user", text: transcript.trim() });

            const lastResult = event.results[event.results.length - 1];

            if (lastResult?.isFinal && !handled) {
                handled = true;
                handleTranscript(transcript);
            }
        };

        recognition.onerror = (event) => {
            setErrorMessage(
                event.error === "not-allowed"
                    ? "Microphone access was denied."
                    : `Speech recognition error: ${event.error}`,
            );
            setStatus("error");
            scheduleCaptionClear();
        };

        recognition.onend = () => {
            recognitionRef.current = null;

            // Only fall back to idle if nothing has already moved this
            // on to thinking/speaking/error in the meantime
            setStatus((current) => {
                if (current === "listening") {
                    // Stopped without a usable result — clear the caption
                    scheduleCaptionClear();
                    return "idle";
                }

                return current;
            });
        };

        recognitionRef.current = recognition;
        setStatus("listening");
        recognition.start();
    }, [
        interrupt,
        isAwake,
        SpeechRecognitionCtor,
        status,
        handleTranscript,
        cancelCaptionClear,
        scheduleCaptionClear,
    ]);


    const say = useCallback((text: string): void => {
        if (!isAwake || status !== "idle") {
            return;
        }

        cancelCaptionClear();
        void speak(text);
    }, [isAwake, status, cancelCaptionClear, speak]);


    // A transcript from somewhere other than push-to-talk (the wake
    // word's "Jarvis, <command>") — captioned and handled the same way
    const submitTranscript = useCallback((transcript: string): void => {
        if (!isAwake || status === "thinking" || status === "speaking") {
            return;
        }

        cancelCaptionClear();
        setErrorMessage(null);
        setCaption({ speaker: "user", text: transcript.trim() });
        handleTranscript(transcript);
    }, [isAwake, status, cancelCaptionClear, handleTranscript]);


    // Stop everything the moment JARVIS goes back to sleep — the
    // returned status is derived back to "idle" below rather than set
    // here, so this effect only needs to handle the actual external
    // side effects (stopping recognition/audio, aborting the request)
    useEffect(() => {
        if (isAwake) {
            return;
        }

        recognitionRef.current?.stop();
        abortControllerRef.current?.abort();
        audioRef.current?.pause();
    }, [isAwake]);


    // Stop everything on unmount
    useEffect(() => {
        return () => {
            recognitionRef.current?.stop();
            abortControllerRef.current?.abort();

            if (captionTimerRef.current !== null) {
                window.clearTimeout(captionTimerRef.current);
            }
        };
    }, []);


    return {
        isSupported,
        status: isAwake ? status : "idle",
        errorMessage: isAwake ? errorMessage : null,
        toggleListening,
        submitTranscript,
        interrupt,
        say,
        caption: isAwake ? caption : null,
    };
}
