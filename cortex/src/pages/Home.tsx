import { useState } from "react";

import JarvisCore from "../components/JarvisCore/JarvisCore";
import type { JarvisState } from "../components/JarvisCore/JarvisCore";
import JarvisShell from "../components/Layout/JarvisShell";
import { useCoreHealth } from "../hooks/useCoreHealth";
import { sendChatCommand } from "../services/coreApi";

function getInitialState(
    coreStatus: "checking" | "online" | "offline",
): JarvisState {
    return coreStatus === "online" ? "idle" : "offline";
}

function getInitialMessage(
    coreStatus: "checking" | "online" | "offline",
): string {
    switch (coreStatus) {
        case "online":
            return "Awaiting your command.";

        case "checking":
            return "Establishing connection to Core.";

        case "offline":
            return "Core connection unavailable.";
    }
}

export default function Home() {
    const { status, health } = useCoreHealth();

    const [activeState, setActiveState] =
        useState<JarvisState>("idle");

    const [responseMessage, setResponseMessage] =
        useState<string | null>(null);

    const [isProcessing, setIsProcessing] = useState(false);

    async function handleCommand(command: string): Promise<void> {
        if (status !== "online") {
            setActiveState("offline");
            setResponseMessage("Core connection unavailable.");
            return;
        }

        setIsProcessing(true);
        setActiveState("thinking");
        setResponseMessage(`Processing: "${command}"`);

        try {
            const result = await sendChatCommand(command);

            setResponseMessage(result.response);
            setActiveState("speaking");
        } catch (error) {
            const message =
                error instanceof Error
                    ? error.message
                    : "An unknown Core error occurred.";

            setResponseMessage(message);
            setActiveState("idle");
        } finally {
            setIsProcessing(false);
        }
    }

    const displayedState =
        status === "online"
            ? activeState
            : getInitialState(status);

    const displayedMessage =
        responseMessage ?? getInitialMessage(status);

    return (
        <JarvisShell
            coreStatus={status}
            coreVersion={health?.version}
            onCommand={handleCommand}
            commandDisabled={isProcessing || status !== "online"}
        >
            <JarvisCore
                state={displayedState}
                message={displayedMessage}
            />
        </JarvisShell>
    );
}