// React state, lifecycle and reference utilities
import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";


// JARVIS interface components
import ActivityPanel from "../components/ActivityPanel/ActivityPanel";
import ChatHistory from "../components/ChatHistory/ChatHistory";
import CommandBar from "../components/CommandBar/CommandBar";
import JarvisShell from "../components/Layout/JarvisShell";
import { MissionControl } from "../components/MissionControl";
import { OverlayManager } from "../components/OverlayManager";
import { Reactor } from "../components/reactor";
import { TelemetryDashboard } from "../components/TelemetryDashboard/TelemetryDashboard";


// JARVIS component types
import type {
    ReactorState,
} from "../components/reactor";


// Core connection and API utilities
import { useCoreHealth } from "../hooks/useCoreHealth";
import { useSystemStats } from "../hooks/useSystemStats";
import { useSystemTelemetry } from "../hooks/useSystemTelemetry";
import { streamChatCommand } from "../services/coreApi";


// JARVIS feature interfaces
import { MapMode } from "../features/maps/components/MapMode";


// Shared JARVIS application types
import type {
    ActivityItem,
    ConversationMessage,
    JarvisStreamEvent,
} from "../types/core";


// Create a unique identifier for interface records
function createId(): string {
    return crypto.randomUUID();
}


// Create a timestamp for messages and activities
function createTimestamp(): string {
    return new Date().toISOString();
}


// Determine the visual state from the Core connection
function getConnectionState(
    status: "checking" | "online" | "offline",
): ReactorState {
    switch (status) {
        case "online":
            return "idle";

        case "checking":
            return "thinking";

        case "offline":
            return "offline";
    }
}


// Determine the main status message from the Core connection
function getConnectionMessage(
    status: "checking" | "online" | "offline",
): string {
    switch (status) {
        case "online":
            return "Awaiting your command.";

        case "checking":
            return "Establishing connection to Core.";

        case "offline":
            return "Core connection unavailable.";
    }
}


// Props accepted by the mission-control page
interface HomeProps {
    onSleep: () => void;
}


// Main JARVIS mission-control page
export default function Home({
    onSleep,
}: HomeProps) {
    // Read the current Core connection state
    const { status, health } = useCoreHealth();

    // Read live CPU, GPU and memory utilization
    const systemStats = useSystemStats();


    // Track which background feature (if any) is currently open
    const [activeFeature, setActiveFeature] =
        useState<"map" | "telemetry" | null>(null);

    const isMapOpen = activeFeature === "map";
    const isTelemetryOpen = activeFeature === "telemetry";
    const isFeatureOpen = activeFeature !== null;


    // Only poll telemetry from Core while the dashboard is visible
    const telemetry = useSystemTelemetry(isTelemetryOpen);


    // Store the current animated JARVIS state
    const [activeState, setActiveState] =
        useState<ReactorState>("idle");


    // Store the message displayed beneath the central core
    const [responseMessage, setResponseMessage] =
        useState<string | null>(null);


    // Prevent multiple commands from running simultaneously
    const [isProcessing, setIsProcessing] =
        useState(false);


    // Store the visible conversation history
    const [messages, setMessages] = useState<
        ConversationMessage[]
    >([]);


    // Store the visible Core activity timeline
    const [activities, setActivities] = useState<
        ActivityItem[]
    >([]);


    // Store the active streaming response message ID
    const streamingMessageIdRef =
        useRef<string | null>(null);


    // Store the active request controller
    const abortControllerRef =
        useRef<AbortController | null>(null);


    // Return Cortex to its cinematic idle entry point
    const sleepInterface = useCallback((): void => {
        if (isProcessing) {
            return;
        }

        onSleep();
    }, [
        isProcessing,
        onSleep,
    ]);


    // Open the map feature
    function openMap(): void {
        setActiveFeature("map");
    }


    // Close the active feature and return to the mission-control view
    function closeFeature(): void {
        setActiveFeature(null);
    }


    // Open the system telemetry dashboard, or close it if already open
    function toggleTelemetry(): void {
        setActiveFeature((current) =>
            current === "telemetry" ? null : "telemetry",
        );
    }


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

                if (isFeatureOpen) {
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
        sleepInterface,
    ]);


    // Add a new activity to the beginning of the timeline
    function addActivity(
        label: string,
        activityStatus: ActivityItem["status"],
    ): string {
        const activityId = createId();

        const activity: ActivityItem = {
            id: activityId,
            label,
            status: activityStatus,
            createdAt: createTimestamp(),
        };

        setActivities((currentActivities) => [
            activity,
            ...currentActivities,
        ]);

        return activityId;
    }


    // Mark all active timeline events as completed
    function completeActiveActivities(): void {
        setActivities((currentActivities) =>
            currentActivities.map((activity) =>
                activity.status === "active"
                    ? {
                        ...activity,
                        status: "complete",
                    }
                    : activity,
            ),
        );
    }


    // Append text to the current streaming JARVIS response
    function appendResponseChunk(
        content: string,
    ): void {
        const streamingMessageId =
            streamingMessageIdRef.current;

        if (!streamingMessageId) {
            return;
        }

        setMessages((currentMessages) =>
            currentMessages.map((message) =>
                message.id === streamingMessageId
                    ? {
                        ...message,
                        content:
                            message.content + content,
                    }
                    : message,
            ),
        );
    }


    // Finalize the current streaming response
    function finishStreamingResponse(
        response: string,
    ): void {
        const streamingMessageId =
            streamingMessageIdRef.current;

        if (!streamingMessageId) {
            return;
        }

        setMessages((currentMessages) =>
            currentMessages.map((message) =>
                message.id === streamingMessageId
                    ? {
                        ...message,
                        content: response,
                        isStreaming: false,
                    }
                    : message,
            ),
        );

        streamingMessageIdRef.current = null;
    }


    // Mark an unfinished streaming response as failed
    function failStreamingResponse(): void {
        const streamingMessageId =
            streamingMessageIdRef.current;

        if (!streamingMessageId) {
            return;
        }

        setMessages((currentMessages) =>
            currentMessages.map((message) =>
                message.id === streamingMessageId
                    ? {
                        ...message,
                        isStreaming: false,
                    }
                    : message,
            ),
        );

        streamingMessageIdRef.current = null;
    }


    // Respond to lifecycle events sent by Core
    function handleStreamEvent(
        event: JarvisStreamEvent,
    ): void {
        switch (event.type) {
            case "command_received":
                completeActiveActivities();

                addActivity(
                    "Command received by Core",
                    "complete",
                );

                setActiveState("thinking");

                setResponseMessage(
                    "Command received. Beginning analysis.",
                );
                break;

            case "state_changed":
                completeActiveActivities();

                addActivity(
                    event.message,
                    "active",
                );

                setActiveState(event.state);
                setResponseMessage(event.message);
                break;

            case "response_started": {
                completeActiveActivities();

                addActivity(
                    "Generating response",
                    "active",
                );

                const responseMessageId =
                    createId();

                streamingMessageIdRef.current =
                    responseMessageId;

                setMessages((currentMessages) => [
                    ...currentMessages,
                    {
                        id: responseMessageId,
                        role: "jarvis",
                        content: "",
                        createdAt: createTimestamp(),
                        isStreaming: true,
                    },
                ]);

                setActiveState("speaking");

                setResponseMessage(
                    "Formulating response.",
                );

                break;
            }

            case "response_chunk":
                appendResponseChunk(
                    event.content,
                );
                break;

            case "response_finished":
                completeActiveActivities();

                addActivity(
                    "Response generated",
                    "complete",
                );

                finishStreamingResponse(
                    event.response,
                );

                setActiveState("idle");

                setResponseMessage(
                    "Awaiting your command.",
                );
                break;

            case "stream_error":
                completeActiveActivities();
                failStreamingResponse();

                addActivity(
                    `Core error: ${event.message}`,
                    "error",
                );

                setActiveState("error");

                setResponseMessage(
                    `Core error: ${event.message}`,
                );
                break;
        }
    }


    // Send a user command through the Core event stream
    async function handleCommand(
        command: string,
    ): Promise<void> {
        // Prevent commands while Core is unavailable
        if (status !== "online") {
            setActiveState("offline");

            setResponseMessage(
                "Core connection unavailable.",
            );

            return;
        }

        // Cancel any previous unfinished request
        abortControllerRef.current?.abort();

        const controller =
            new AbortController();

        abortControllerRef.current =
            controller;

        // Add the user's command to conversation history
        const userMessage: ConversationMessage = {
            id: createId(),
            role: "user",
            content: command,
            createdAt: createTimestamp(),
        };

        setMessages((currentMessages) => [
            ...currentMessages,
            userMessage,
        ]);

        // Begin the visible command lifecycle
        setIsProcessing(true);
        setActiveState("thinking");

        setResponseMessage(
            "Transmitting command to Core.",
        );

        addActivity(
            "Transmitting command to Core",
            "active",
        );

        try {
            // Open the streaming response from Core
            await streamChatCommand(command, {
                signal: controller.signal,
                onEvent: handleStreamEvent,
            });
        } catch (error) {
            // Ignore intentional stream cancellation
            if (
                error instanceof DOMException &&
                error.name === "AbortError"
            ) {
                return;
            }

            const message =
                error instanceof Error
                    ? error.message
                    : "An unknown streaming error occurred.";

            completeActiveActivities();
            failStreamingResponse();

            addActivity(
                message,
                "error",
            );

            setActiveState("error");
            setResponseMessage(message);
        } finally {
            // Clear only the controller owned by this request
            if (
                abortControllerRef.current === controller
            ) {
                abortControllerRef.current = null;
            }

            // Return the command bar to its usable state
            setIsProcessing(false);
        }
    }


    // Override the visual state when Core is unavailable
    const displayedState =
        status === "online"
            ? activeState
            : getConnectionState(status);


    // Select the central status message
    const displayedMessage =
        responseMessage ??
        getConnectionMessage(status);


    // Contextual interface layers shown around the reactor
    const overlays = [
        {
            id: "conversation",
            position: "left" as const,
            visible: messages.length > 0,
            content: (
                <ChatHistory
                    messages={messages}
                />
            ),
        },
        {
            id: "activity",
            position: "right" as const,
            visible:
                isProcessing ||
                activities.length > 0,
            content: (
                <ActivityPanel
                    activities={activities}
                />
            ),
        },
    ];


    // Determine the Mission Control visual mode
    const missionControlMode =
        isFeatureOpen
            ? "feature"
            : "awake";


    // Select which background feature is currently projected
    const activeFeatureContent =
        isMapOpen ? (
            <MapMode />
        ) : isTelemetryOpen ? (
            <TelemetryDashboard telemetry={telemetry} />
        ) : undefined;


    // Render the complete mission-control interface
    return (
        <JarvisShell
            coreStatus={status}
            coreVersion={health?.version}
            systemStats={systemStats}
            isTelemetryOpen={isTelemetryOpen}
            onToggleTelemetry={toggleTelemetry}
        >
            <MissionControl
                mode={missionControlMode}
                feature={activeFeatureContent}
                compactReactor={isTelemetryOpen}
                reactor={
                    <Reactor
                        state={displayedState}
                        status={displayedMessage}
                        footer={
                            <CommandBar
                                onCommand={handleCommand}
                                disabled={
                                    isProcessing ||
                                    status !== "online"
                                }
                            />
                        }
                    />
                }
                overlays={
                    <OverlayManager
                        overlays={overlays}
                    />
                }
                controls={
                    isFeatureOpen ? (
                        <button
                            type="button"
                            className="mission-control__action-button"
                            onClick={closeFeature}
                        >
                            {isMapOpen ? "Close Map" : "Close System"}
                        </button>
                    ) : (
                        <div className="mission-control__action-stack">
                            <button
                                type="button"
                                className="mission-control__action-button"
                                onClick={sleepInterface}
                                disabled={isProcessing}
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
