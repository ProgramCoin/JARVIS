// React state and reference utilities
import {
    useRef,
    useState,
} from "react";


// JARVIS interface components
import ActivityPanel from "../components/ActivityPanel/ActivityPanel";
import ChatHistory from "../components/ChatHistory/ChatHistory";
//import JarvisCore from "../components/JarvisCore/JarvisCore";
//import CortexWorkspace from "../components/Layout/CortexWorkspace";
import JarvisShell from "../components/Layout/JarvisShell";
import { Reactor } from "../components/reactor";
import { ScreenBorder, } from "../components/ScreenBorder";
import { OverlayManager, } from "../components/OverlayManager";

// JARVIS component types
import type {
    JarvisState,
} from "../components/JarvisCore/JarvisCore";


// Core connection and API utilities
import { useCoreHealth } from "../hooks/useCoreHealth";
import { streamChatCommand } from "../services/coreApi";


// JARVIS feature interfaces
import { MapMode } from "../features/maps/components/MapMode";


// Shared JARVIS application types
import type {
    ActivityItem,
    ConversationMessage,
    JarvisStreamEvent,
} from "../types/core";
import { MissionControl } from "../components/MissionControl";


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
): JarvisState {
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


// Supported Cortex interface modes
type InterfaceMode =
    | "idle"
    | "map";


// Main JARVIS mission-control page
export default function Home() {
    // Read the current Core connection state
    const { status, health } = useCoreHealth();

    // Store the currently displayed Cortex interface mode
    const [interfaceMode, setInterfaceMode] =
        useState<InterfaceMode>("idle");

    // Determine whether Map Mode is currently visible
    const isMapOpen =
        interfaceMode === "map";

    // Store the current animated JARVIS state
    const [activeState, setActiveState] =
        useState<JarvisState>("idle");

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

                const responseMessageId = createId();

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
                appendResponseChunk(event.content);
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

        const controller = new AbortController();

        abortControllerRef.current = controller;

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


    // Show conversation only in idle mode after messages exist
    const showConversationOverlay =
        !isMapOpen &&
        messages.length > 0;


    // Show activity only in idle mode while records exist
    const showActivityOverlay =
        !isMapOpen &&
        (
            isProcessing ||
            activities.length > 0
        );


    // Contextual interface layers shown around the reactor
    const overlays = [
        {
            id: "conversation",
            position: "left" as const,
            visible: showConversationOverlay,
            content: (
                <ChatHistory
                    messages={messages}
                />
            ),
        },
        {
            id: "activity",
            position: "right" as const,
            visible: showActivityOverlay,
            content: (
                <ActivityPanel
                    activities={activities}
                />
            ),
        },
    ];

    // Render the complete mission-control interface
    return (
        <JarvisShell
            coreStatus={status}
            coreVersion={health?.version}
            onCommand={handleCommand}
            commandDisabled={
                isProcessing ||
                status !== "online"
            }
        >

            <ScreenBorder state={displayedState} />


            <MissionControl
                mode={
                    isMapOpen
                        ? "feature"
                        : "idle"
                }
                feature={
                    <MapMode />
                }
                reactor={
                    <Reactor
                        state={displayedState}
                        label="JARVIS"
                        status={displayedMessage}
                    />
                }
                overlays={
                    <OverlayManager
                        overlays={overlays}
                    />
                }
                controls={
                    !isMapOpen ? (
                        <button
                            type="button"
                            onClick={() =>
                                setInterfaceMode("map")
                            }
                        >
                            Open Map
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() =>
                                setInterfaceMode("idle")
                            }
                        >
                            Close Map
                        </button>
                    )
                }
            />
        </JarvisShell>
    );
}