import { useEffect, useState } from "react";
import type { CoreConnectionStatus } from "../../types/core";
import type { VoiceControlState } from "../../hooks/useVoiceControl";
import type { WakeWordState } from "../../hooks/useWakeWord";
import type { BackgroundTask } from "../CoreEvents/coreEvents";
import { TaskTray } from "../TaskTray/TaskTray";
import {
    playUiSound,
    setUiSoundEnabled,
    useUiSoundEnabled,
} from "../../services/uiSound";

type StatusBarProps = {
    coreStatus: CoreConnectionStatus;

    // Opens Ultron — the ULTRON tab in the center carousel, revealed by
    // hovering the zone in Jarvis mode (see status-bar.css)
    onOpenUltron: () => void;

    // Returns to Mission Control — wired to the JARVIS tab's onClick
    // while Ultron is the open feature (the carousel plays its reveal
    // move in reverse then)
    onReturnToJarvis: () => void;

    // True while Ultron is the active feature — keeps ULTRON centered
    // regardless of hover, and flips the carousel so hovering now
    // teases JARVIS back instead (see status-bar.css's
    // [data-ultron-active] selectors)
    isUltronActive: boolean;

    // Push-to-talk mic control (see hooks/useVoiceControl.ts) — the
    // button hides itself when the browser has no SpeechRecognition
    voiceControl: VoiceControlState;
    wakeWord: WakeWordState;
    tasks: BackgroundTask[];
    onOpenTask: (task: BackgroundTask) => void;
};

function MicIcon({ size = 18 }: { size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12,15c1.66,0,3-1.34,3-3V6c0-1.66-1.34-3-3-3S9,4.34,9,6v6C9,13.66,10.34,15,12,15z" />
            <path d="M17,12c0,2.76-2.24,5-5,5s-5-2.24-5-5H5c0,3.53,2.61,6.43,6,6.92V21h2v-2.08c3.39-0.49,6-3.39,6-6.92H17z" />
        </svg>
    );
}

// An ear — the wake-word toggle
function WakeIcon({ size = 18 }: { size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 9a6 6 0 1 1 12 0c0 3-2 4-3 5.5S14 18 12 19.5 8.5 20 8 18" />
            <path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-1.5 2-1.5 3.5" />
        </svg>
    );
}

function SoundIcon({ muted, size = 18 }: { muted: boolean; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M3,9v6h4l5,5V4L7,9H3z" />
            {muted ? (
                <path d="M16.5,8.5l1.4-1.4L20,9.2l2.1-2.1l1.4,1.4L21.4,10.6l2.1,2.1l-1.4,1.4L20,12l-2.1,2.1l-1.4-1.4l2.1-2.1L16.5,8.5z" />
            ) : (
                <path d="M14,7.97v8.05c1.48-0.73,2.5-2.25,2.5-4.02S15.48,8.71,14,7.97z M14,3.23v2.06c2.89,0.86,5,3.54,5,6.71s-2.11,5.85-5,6.71v2.06c4.01-0.91,7-4.49,7-8.77S18.01,4.14,14,3.23z" />
            )}
        </svg>
    );
}

function getCoreLabel(status: CoreConnectionStatus): string {
    switch (status) {
        case "online":
            return "Online";

        case "offline":
            return "Offline";

        case "checking":
            return "Connecting";
    }
}

function formatClockTime(date: Date): string {
    return new Intl.DateTimeFormat(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    }).format(date);
}

function formatClockDate(date: Date): string {
    return new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
    }).format(date).toUpperCase();
}

function getVoiceLabel(status: VoiceControlState["status"]): string {
    switch (status) {
        case "listening":
            return "Listening — click to stop";

        case "thinking":
            return "Thinking…";

        case "speaking":
            return "Speaking…";

        case "error":
            return "Voice control error — click to try again";

        case "idle":
            return "Talk to JARVIS";
    }
}

export default function StatusBar({
    coreStatus,
    onOpenUltron,
    onReturnToJarvis,
    isUltronActive,
    voiceControl,
    wakeWord,
    tasks,
    onOpenTask,
}: StatusBarProps) {
    const [now, setNow] = useState(() => new Date());
    const isSoundEnabled = useUiSoundEnabled();

    useEffect(() => {
        const clockInterval = window.setInterval(() => {
            setNow(new Date());
        }, 1000);

        return () => window.clearInterval(clockInterval);
    }, []);

    return (
        <header className="status-bar" data-ultron-active={isUltronActive}>
            {/* Left zone — pinned to the bar's left edge */}
            <div className="status-bar__zone status-bar__zone--left">
                <div className="status-bar__brand">
                    <div className="status-bar__connection">
                        <span
                            className={`status-bar__connection-dot status-bar__connection-dot--${coreStatus}`}
                            aria-hidden="true"
                        />

                        <span className="status-bar__connection-text">
                            <span
                                className={`status-bar__connection-label status-bar__connection-label--${coreStatus}`}
                            >
                                System {getCoreLabel(coreStatus)}
                            </span>

                            <span className="status-bar__connection-caption">
                                Secure Connection
                            </span>
                        </span>
                    </div>
                </div>
            </div>

            {/* Center zone — hovering anywhere over Jarvis centers
                Ultron at full strength and slides Jarvis left, fading
                it instead (see status-bar.css). Plain CSS :hover on
                this zone — it never moves, so unlike the earlier
                two-stage version there's no moving target for the
                trigger to lose track of. data-ultron-active pins that
                same centered look whenever Ultron is actually the
                open feature, independent of the cursor. */}
            <div
                className="status-bar__center-carousel"
                data-ultron-active={isUltronActive}
            >
                <button
                    type="button"
                    className="center-tab center-tab--ultron"
                    onClick={onOpenUltron}
                    tabIndex={isUltronActive ? -1 : undefined}
                    aria-label="Open Ultron"
                >
                    <span className="center-tab__title">ULTRON</span>
                    <span className="center-tab__tagline">
                        Universal Learning and Training Research
                        Orchestration Network
                    </span>
                </button>

                <button
                    type="button"
                    className="center-tab center-tab--jarvis"
                    onClick={isUltronActive ? onReturnToJarvis : undefined}
                    tabIndex={isUltronActive ? undefined : -1}
                    aria-label="Return to JARVIS"
                >
                    <span className="center-tab__title">J.A.R.V.I.S.</span>
                    <span className="center-tab__tagline">
                        Just A Rather Very Intelligent System
                    </span>
                </button>
            </div>

            {/* Right zone — pinned to the bar's right edge */}
            <div className="status-bar__zone status-bar__zone--right">
                {voiceControl.isSupported && (
                    <button
                        type="button"
                        className={`status-bar__voice status-bar__voice--${voiceControl.status}`}
                        onClick={voiceControl.toggleListening}
                        title={voiceControl.errorMessage ?? getVoiceLabel(voiceControl.status)}
                        aria-label={getVoiceLabel(voiceControl.status)}
                        aria-pressed={voiceControl.status === "listening"}
                    >
                        <MicIcon />
                    </button>
                )}

                <TaskTray tasks={tasks} onOpenTask={onOpenTask} />

                {wakeWord.isSupported && (
                    <button
                        type="button"
                        className={[
                            "status-bar__voice",
                            "status-bar__wake",
                            wakeWord.isListening ? "status-bar__wake--listening" : "",
                        ].join(" ")}
                        onClick={wakeWord.toggle}
                        title={
                            wakeWord.isEnabled
                                ? "Wake word on — say \"Jarvis\". Click to turn off."
                                : "Turn on the wake word (say \"Jarvis\" to talk)"
                        }
                        aria-label={wakeWord.isEnabled ? "Turn off wake word" : "Turn on wake word"}
                        aria-pressed={wakeWord.isEnabled}
                    >
                        <WakeIcon />
                    </button>
                )}

                <button
                    type="button"
                    className="status-bar__voice status-bar__sound"
                    onClick={() => {
                        setUiSoundEnabled(!isSoundEnabled);

                        if (!isSoundEnabled) {
                            // Turning sound on — play a confirmation so
                            // the change is audible
                            window.setTimeout(() => playUiSound("confirm"), 0);
                        }
                    }}
                    title={isSoundEnabled ? "Mute interface sounds" : "Unmute interface sounds"}
                    aria-label={isSoundEnabled ? "Mute interface sounds" : "Unmute interface sounds"}
                    aria-pressed={!isSoundEnabled}
                >
                    <SoundIcon muted={!isSoundEnabled} />
                </button>

                <div className="status-bar__metrics">
                    <div className="status-bar__clock">
                        <span className="status-bar__clock-time">{formatClockTime(now)}</span>
                        <span className="status-bar__clock-date">{formatClockDate(now)}</span>
                    </div>
                </div>

                <span className="status-bar__edge-icon status-bar__edge-icon--dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                </span>
            </div>
        </header>
    );
}
