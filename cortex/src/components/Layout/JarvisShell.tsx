import type { ReactNode } from "react";
import type { CoreConnectionStatus } from "../../types/core";
import type { VoiceControlState } from "../../hooks/useVoiceControl";
import type { WakeWordState } from "../../hooks/useWakeWord";
import type { BackgroundTask } from "../CoreEvents/coreEvents";
import { BottomNav } from "../BottomNav/BottomNav";
import type { NavKey } from "../BottomNav/BottomNav";
import StatusBar from "../StatusBar/StatusBar";
import { AmbientBackground, type AmbientMood } from "../Fx/AmbientBackground";
import { ThemeSweep } from "../Fx/ThemeSweep";
import { VoiceCaptions } from "../VoiceCaptions/VoiceCaptions";

type JarvisShellProps = {
    children: ReactNode;
    coreStatus: CoreConnectionStatus;
    activeNav: NavKey;
    onNavigate: (nav: NavKey) => void;

    // Reached by hovering the status bar's wordmark, and by clicking
    // the Home button while it's showing Ultron's teased logo (Jarvis
    // mode only) — two more playful entry points onto Ultron alongside
    // its Active Processes row
    onOpenUltron: () => void;

    // The reverse — closes the active feature (used by the status bar's
    // JARVIS tab once Ultron is open)
    onReturnToJarvis: () => void;

    // True while the Ultron feature is the active view — keeps the
    // wordmark showing ULTRON instead of snapping back to JARVIS the
    // moment the cursor leaves the status bar, themes the status
    // bar/bottom nav silver to match Ultron's own page, and mutes the
    // shell's own cyan edge-glow (see App.css) so it doesn't wash a
    // blue tint across that page
    isUltronActive: boolean;

    // True while JARVIS is generating or speaking a response — sets the
    // shell's edge-glow rippling (see App.css) to echo the reactor core
    isResponding: boolean;

    // Push-to-talk mic control, rendered in the status bar; its live
    // caption shows under the core
    voiceControl: VoiceControlState;

    // "Jarvis" hands-free activation toggle (status bar)
    wakeWord: WakeWordState;

    // Running background work for the status bar's task tray, and what
    // to do when one is clicked
    tasks: BackgroundTask[];
    onOpenTask: (task: BackgroundTask) => void;

    // Tint of the living background (calm / alert / ultron)
    ambientMood: AmbientMood;

    // False while the idle screen covers the shell — pauses the
    // background's animation loop
    isAwake: boolean;
};

export default function JarvisShell({
    children,
    coreStatus,
    activeNav,
    onNavigate,
    onOpenUltron,
    onReturnToJarvis,
    isUltronActive,
    isResponding,
    voiceControl,
    wakeWord,
    tasks,
    onOpenTask,
    ambientMood,
    isAwake,
}: JarvisShellProps) {
    return (
        <div className="jarvis-shell">
            <AmbientBackground mood={ambientMood} active={isAwake} />

            <div
                className="jarvis-shell__edge-glow"
                data-ultron-active={isUltronActive}
                data-responding={isResponding}
                aria-hidden="true"
            />

            <StatusBar
                coreStatus={coreStatus}
                onOpenUltron={onOpenUltron}
                onReturnToJarvis={onReturnToJarvis}
                isUltronActive={isUltronActive}
                voiceControl={voiceControl}
                wakeWord={wakeWord}
                tasks={tasks}
                onOpenTask={onOpenTask}
            />

            <main className="jarvis-main">
                {children}

                <VoiceCaptions caption={voiceControl.caption} />
            </main>

            <BottomNav
                activeNav={activeNav}
                onNavigate={onNavigate}
                onOpenUltron={onOpenUltron}
                isUltronActive={isUltronActive}
            />

            <ThemeSweep isUltronActive={isUltronActive} />
        </div>
    );
}
