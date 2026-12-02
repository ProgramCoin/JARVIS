// React state, lifecycle and reference utilities
import {
    lazy,
    Suspense,
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";


// JARVIS interface components
import { ActiveProcessesPanel } from "../components/DashboardPanels/ActiveProcessesPanel";
import { ChatPanel } from "../components/DashboardPanels/ChatPanel";
import { HistoryPanel } from "../components/DashboardPanels/HistoryPanel";
import { NetworkStatusPanel } from "../components/DashboardPanels/NetworkStatusPanel";
import { SystemStatusPanel } from "../components/DashboardPanels/SystemStatusPanel";
import JarvisShell from "../components/Layout/JarvisShell";
import { MissionControl } from "../components/MissionControl";
import { LiquidCore } from "../components/reactor/LiquidCore";
import { SpotifyWidget } from "../components/SpotifyWidget/SpotifyWidget";
import { TelemetryDashboard } from "../components/TelemetryDashboard/TelemetryDashboard";
import type { AmbientMood } from "../components/Fx/AmbientBackground";
import { ASSEMBLE_EVENT } from "../components/Fx/motion";
import {
    type BackgroundTask,
    REMINDER_EVENT,
    type ReminderEvent,
    useCoreEvents,
} from "../components/CoreEvents/coreEvents";
import { BriefingCard } from "../components/Briefing/BriefingCard";
import { PersonalPanel } from "../components/DashboardPanels/PersonalPanel";
import { type Briefing, getBriefing } from "../services/personalApi";


// JARVIS component types
import type { NavKey } from "../components/BottomNav/BottomNav";


// Core connection and API utilities
import { useAmbientMusic } from "../hooks/useAmbientMusic";
import { useWakeWord } from "../hooks/useWakeWord";
import { useVoiceControl } from "../hooks/useVoiceControl";
import { playUiSound, setUiSoundTheme } from "../services/uiSound";


// JARVIS feature interfaces
import { createProfile } from "../features/ultron/services/ultronApi";
import type { Depth } from "../features/ultron/types/ultron";


// The heavy features load on first open rather than at startup — the
// map engine, the 3D viewer and Ultron are most of the app's code
const MapMode = lazy(() =>
    import("../features/maps/components/MapMode").then((module) => ({
        default: module.MapMode,
    })),
);
const HologramsMode = lazy(() =>
    import("../features/holograms/components/HologramsMode").then((module) => ({
        default: module.HologramsMode,
    })),
);
const UltronMode = lazy(() =>
    import("../features/ultron/components/UltronMode").then((module) => ({
        default: module.UltronMode,
    })),
);


// Default JARVIS reactor accent
const REACTOR_ACCENT = "53, 231, 255";


// Props accepted by the mission-control page
interface HomeProps {
    // True only while Mission Control is actually awake (not behind the
    // idle screen) — gates the Spotify widget's polling
    isAwake: boolean;

    onSleep: () => void;
}


// Main JARVIS mission-control page
export default function Home({
    isAwake,
    onSleep,
}: HomeProps) {
    // Live Core state from the /events stream: connection status,
    // telemetry (and the CPU/GPU/RAM stats derived from it), and the
    // background tasks shown in the status bar's task tray
    const { status, systemStats, telemetry, tasks } = useCoreEvents();


    // Track which background feature (if any) is currently open
    const [activeFeature, setActiveFeature] =
        useState<"map" | "telemetry" | "ultron" | "holograms" | null>(null);

    const isMapOpen = activeFeature === "map";
    const isTelemetryOpen = activeFeature === "telemetry";
    const isUltronOpen = activeFeature === "ultron";
    const isHologramsOpen = activeFeature === "holograms";
    const isFeatureOpen = activeFeature !== null;


    // Text fallback chat panel — voice is JARVIS's primary channel, so
    // this stays closed until explicitly opened from the bottom nav
    const [isChatOpen, setIsChatOpen] =
        useState(false);


    // A request to show a particular Ultron profile (from the task tray
    // or a voice command) — the nonce makes repeat requests register
    const [ultronFocus, setUltronFocus] = useState<{
        profileId: string;
        nonce: number;
    } | null>(null);


    // Return Cortex to its cinematic idle entry point
    const sleepInterface = useCallback((): void => {
        onSleep();
    }, [
        onSleep,
    ]);


    // Open the map feature
    function openMap(): void {
        setActiveFeature("map");
    }


    // Open the Ultron deep-research feature
    function openUltron(): void {
        setActiveFeature("ultron");
    }


    // Open whatever a task-tray entry refers to
    function openTask(task: BackgroundTask): void {
        if (task.kind === "research" && task.profileId) {
            setUltronFocus({ profileId: task.profileId, nonce: Date.now() });
            setActiveFeature("ultron");
        } else if (task.kind === "hologram") {
            setActiveFeature("holograms");
        }
    }


    // "Ultron, research X" — start a profile without opening anything;
    // the task tray shows it running and a pop-up says when it's done
    async function startResearch(subject: string, depth: Depth): Promise<void> {
        await createProfile({
            subject,
            goal: `A solid working understanding of ${subject}`,
            depth,
        });
    }


    // Close the active feature and return to the mission-control view
    function closeFeature(): void {
        setActiveFeature(null);
    }


    // Open the system telemetry dashboard
    function openTelemetry(): void {
        setActiveFeature("telemetry");
    }


    // Open the holograms feature
    function openHolograms(): void {
        setActiveFeature("holograms");
    }


    // Open the chat panel — always opens (never toggles closed), unlike
    // handleNavigate's "chat" case, since a voice command asking to open
    // chat shouldn't close it if it's already open
    function openChat(): void {
        if (isFeatureOpen) {
            closeFeature();
        }

        setIsChatOpen(true);
    }


    // Push-to-talk voice control (see hooks/useVoiceControl.ts) — routes
    // a recognized command to one of these same Mission Control actions,
    // or falls through to the normal chat pipeline for anything else
    // Background music stopped by voice command ("stop the music") —
    // lives here rather than in useAmbientMusic because the voice
    // commands that flip it are wired up before the music hook runs
    const [isMusicStopped, setIsMusicStopped] = useState(false);

    const voiceControl = useVoiceControl(
        {
            openMap,
            openUltron,
            openTelemetry,
            openHolograms,
            closeFeature,
            openChat,
            sleepInterface,
            stopMusic: () => setIsMusicStopped(true),
            resumeMusic: () => setIsMusicStopped(false),
            startResearch,
            briefing: () => void runBriefing(),
        },
        isAwake,
    );


    // Ambient background music, silenced for the duration of a voice
    // interaction (being listened to, or JARVIS thinking/speaking) so
    // it doesn't compete with JARVIS's own voice or interfere with
    // speech recognition — see useAmbientMusic.ts
    const isVoiceInteractionActive =
        voiceControl.status !== "idle" &&
        voiceControl.status !== "error";

    useAmbientMusic(isAwake, isVoiceInteractionActive, isMusicStopped);

    // JARVIS is actively answering — composing the reply or speaking it
    // aloud. Drives the reactor core's sound-wave bars and the shell's
    // rippling edge-glow.
    const isResponding =
        voiceControl.status === "thinking" ||
        voiceControl.status === "speaking";


    // Hands-free: saying "Jarvis" starts listening (or "Jarvis, open the
    // map" runs the command directly). Off until enabled in the status
    // bar, since it keeps the microphone open.
    const wakeWord = useWakeWord({
        isAwake,
        voiceStatus: voiceControl.status,
        onWake: voiceControl.toggleListening,
        onCommand: voiceControl.submitTranscript,
        onInterrupt: voiceControl.interrupt,
    });


    // --- morning briefing -------------------------------------------------
    // Weather, what finished overnight, today's reminders and headlines,
    // shown as a card and read aloud. Runs on the first wake of each day,
    // when asked ("good morning", "briefing"), and on schedule.
    const [briefing, setBriefing] = useState<Briefing | null>(null);
    const [isBriefingLoading, setIsBriefingLoading] = useState(false);

    const sayRef = useRef(voiceControl.say);

    useEffect(() => {
        sayRef.current = voiceControl.say;
    }, [voiceControl.say]);

    const runBriefing = useCallback(async (): Promise<void> => {
        setIsBriefingLoading(true);

        try {
            const result = await getBriefing();
            setBriefing(result);
            sayRef.current(result.spoken);
        } catch (briefingError) {
            console.error("Unable to build the briefing:", briefingError);
            setBriefing(null);
        } finally {
            setIsBriefingLoading(false);
        }
    }, [setBriefing, setIsBriefingLoading]);

    useEffect(() => {
        if (!isAwake) {
            return;
        }

        const today = new Date().toDateString();

        try {
            if (window.localStorage.getItem("jarvis.lastBriefingDate") === today) {
                return;
            }

            window.localStorage.setItem("jarvis.lastBriefingDate", today);
        } catch {
            return;
        }

        // A moment after waking, so the wake animation finishes first
        const timer = window.setTimeout(() => void runBriefing(), 2500);
        return () => window.clearTimeout(timer);
    }, [isAwake, runBriefing]);

    // Reminders and scheduled briefings arriving from the Core
    useEffect(() => {
        function handleReminder(event: Event): void {
            const reminder = (event as CustomEvent<ReminderEvent>).detail;

            if (reminder.kind === "briefing") {
                void runBriefing();
            } else {
                sayRef.current(`Reminder: ${reminder.text}`);
            }
        }

        window.addEventListener(REMINDER_EVENT, handleReminder);
        return () => window.removeEventListener(REMINDER_EVENT, handleReminder);
    }, [runBriefing]);


    // Interface sounds: a feature opening/closing, and the mic starting
    // to listen
    const previousFeature = useRef(activeFeature);

    useEffect(() => {
        const previous = previousFeature.current;
        previousFeature.current = activeFeature;

        // Ultron's own sound character while it's open (its open cue
        // already plays in the Ultron voice)
        setUiSoundTheme(activeFeature === "ultron" ? "ultron" : "jarvis");

        if (activeFeature !== previous) {
            playUiSound(activeFeature ? "open" : "close");
        }
    }, [activeFeature]);

    useEffect(() => {
        if (voiceControl.status === "listening") {
            playUiSound("confirm");
        } else if (voiceControl.status === "error") {
            playUiSound("error");
        }
    }, [voiceControl.status]);


    // Panel assembly: each time the dashboard comes into view (waking,
    // closing a feature) the panels rebuild themselves — hud-fx.css
    // replays the animation when data-assemble flips between "a" and
    // "b", and text effects replay on ASSEMBLE_EVENT
    const isDashboardVisible = isAwake && !isFeatureOpen;

    const [assembly, setAssembly] = useState<{
        visible: boolean;
        variant: "a" | "b";
    }>({ visible: isDashboardVisible, variant: "a" });

    if (assembly.visible !== isDashboardVisible) {
        setAssembly({
            visible: isDashboardVisible,
            variant: isDashboardVisible
                ? assembly.variant === "a" ? "b" : "a"
                : assembly.variant,
        });
    }

    useEffect(() => {
        if (assembly.visible) {
            window.dispatchEvent(new Event(ASSEMBLE_EVENT));
        }
    }, [assembly.visible, assembly.variant]);


    // Route a bottom-nav destination to the matching Mission Control action
    function handleNavigate(nav: NavKey): void {
        switch (nav) {
            case "chat":
                // A feature (e.g. the map) hides the whole dashboard,
                // chat panel included — closing it first always makes
                // the panel visible rather than toggling it off unseen
                if (isFeatureOpen) {
                    closeFeature();
                    setIsChatOpen(true);
                } else {
                    setIsChatOpen((previous) => !previous);
                }
                break;

            case "system":
                openTelemetry();
                break;

            case "home":
                closeFeature();
                break;

            case "maps":
                openMap();
                break;

            case "holograms":
                openHolograms();
                break;

            case "files":
            case "media":
                // Placeholder destinations — no feature exists yet
                break;
        }
    }


    // Highlight the bottom-nav item matching the current view. Ultron
    // has no bottom-nav slot of its own (it's opened from the Home
    // button), and isChatOpen can still be true underneath it (chat was
    // one way its shortcut got reached) — so it has to be checked ahead
    // of isChatOpen, or the nav would keep "Chat" highlighted while
    // Ultron's own feature is on screen.
    const activeNav: NavKey =
        isMapOpen
            ? "maps"
            : isTelemetryOpen
                ? "system"
                : isUltronOpen
                    ? "home"
                    : isHologramsOpen
                        ? "holograms"
                        : isChatOpen
                            ? "chat"
                            : "home";


    // Support a global keyboard sleep control
    useEffect(() => {
        function handleGlobalKeyDown(
            event: KeyboardEvent,
        ): void {
            const target =
                event.target as HTMLElement | null;

            const isTyping =
                target?.tagName === "INPUT" ||
                target?.tagName === "TEXTAREA" ||
                target?.isContentEditable;

            if (isTyping) {
                return;
            }

            if (event.key === "Escape") {
                event.preventDefault();

                // First press while JARVIS is answering just cuts it off
                if (isResponding) {
                    voiceControl.interrupt();
                } else if (isFeatureOpen) {
                    closeFeature();
                } else {
                    sleepInterface();
                }
            }
        }

        window.addEventListener(
            "keydown",
            handleGlobalKeyDown,
        );

        return () => {
            window.removeEventListener(
                "keydown",
                handleGlobalKeyDown,
            );
        };
    }, [
        isFeatureOpen,
        isResponding,
        sleepInterface,
        voiceControl,
    ]);


    // Determine the Mission Control visual mode
    const missionControlMode =
        isFeatureOpen
            ? "feature"
            : "awake";


    // Reflect the Core connection in the reactor's energy level
    const reactorIntensity =
        status === "offline"
            ? "urgent"
            : status === "checking"
                ? "active"
                : "calm";


    // The JARVIS core, shared by Mission Control's floating reactor
    // layer and the telemetry dashboard's in-page slot
    const reactorCore = (
        <LiquidCore
            intensity={reactorIntensity}
            accent={REACTOR_ACCENT}
            responding={isResponding}
        />
    );


    // Select which background feature is currently projected
    const activeFeatureContent =
        isMapOpen ? (
            <Suspense fallback={<FeatureLoading />}>
                <MapMode />
            </Suspense>
        ) : isTelemetryOpen ? (
            <TelemetryDashboard
                telemetry={telemetry}
                reactor={reactorCore}
                onReactorClick={closeFeature}
            />
        ) : isUltronOpen ? (
            <Suspense fallback={<FeatureLoading />}>
                <UltronMode focus={ultronFocus} />
            </Suspense>
        ) : isHologramsOpen ? (
            <Suspense fallback={<FeatureLoading />}>
                <HologramsMode />
            </Suspense>
        ) : undefined;


    // Background tint: Ultron's page, something needing attention (Core
    // offline or the CPU pegged), or normal
    const ambientMood: AmbientMood =
        isUltronOpen
            ? "ultron"
            : status === "offline" || (systemStats?.cpuPercent ?? 0) >= 92
                ? "alert"
                : "calm";


    // Render the complete mission-control interface
    return (
        <JarvisShell
            coreStatus={status}
            activeNav={activeNav}
            onNavigate={handleNavigate}
            onOpenUltron={openUltron}
            onReturnToJarvis={closeFeature}
            isUltronActive={isUltronOpen}
            isResponding={isResponding}
            voiceControl={voiceControl}
            wakeWord={wakeWord}
            tasks={tasks}
            onOpenTask={openTask}
            ambientMood={ambientMood}
            isAwake={isAwake}
        >
            <div
                className={[
                    "dashboard-panels",
                    isFeatureOpen ? "dashboard-panels--hidden" : "",
                ].filter(Boolean).join(" ")}
                data-assemble={assembly.variant}
            >
                <div className="dashboard-panels__left">
                    {isChatOpen ? (
                        <>
                            <HistoryPanel />
                            <PersonalPanel />
                        </>
                    ) : (
                        <>
                            <SystemStatusPanel systemStats={systemStats} telemetry={telemetry} onOpenTelemetry={openTelemetry} />
                            <SpotifyWidget isAwake={isAwake} />
                            <ActiveProcessesPanel telemetry={telemetry} onOpenUltron={openUltron} />
                        </>
                    )}
                </div>

                <div className="dashboard-panels__right">
                    <NetworkStatusPanel telemetry={telemetry} onOpenMap={openMap} />
                    {isChatOpen && <ChatPanel />}
                </div>
            </div>

            <BriefingCard
                briefing={briefing}
                isLoading={isBriefingLoading}
                onClose={() => {
                    setBriefing(null);
                    setIsBriefingLoading(false);
                }}
            />

            <MissionControl
                mode={missionControlMode}
                feature={activeFeatureContent}
                compactReactor={isTelemetryOpen}
                reactorBelow={isUltronOpen}
                isUltronActive={isUltronOpen}
                reactor={reactorCore}
                controls={
                    isFeatureOpen ? (
                        <button
                            type="button"
                            className="mission-control__action-button"
                            onClick={closeFeature}
                        >
                            {isMapOpen
                                ? "Close Map"
                                : isUltronOpen
                                    ? "Close Ultron"
                                    : isHologramsOpen
                                        ? "Close Holograms"
                                        : "Close System"}
                        </button>
                    ) : (
                        <div className="mission-control__action-stack">
                            <button
                                type="button"
                                className="mission-control__action-button"
                                onClick={sleepInterface}
                            >
                                Stand By
                            </button>

                            <button
                                type="button"
                                className="mission-control__action-button"
                                onClick={openMap}
                            >
                                Open Map
                            </button>
                        </div>
                    )
                }
            />
        </JarvisShell>
    );
}


// Shown for the moment a feature's code is loading on first open
function FeatureLoading() {
    return (
        <div className="feature-loading" role="status">
            <span className="feature-loading__bar" aria-hidden="true" />
            Loading…
        </div>
    );
}
