// Shared Core API types
import type {
    ChatResponse,
    CoreHealth,
    JarvisStreamEvent,
    SystemStats,
    TelemetrySnapshot,
} from "../types/core";
import { CORE_API_URL } from "./apiBase";


// Read the Core API address from the Cortex environment


// Callbacks used while reading a streaming response
type StreamCallbacks = {
    onEvent: (event: JarvisStreamEvent) => void;
    signal?: AbortSignal;
};


// Retrieve the current health of JARVIS Core
export async function getCoreHealth(
    signal?: AbortSignal,
): Promise<CoreHealth> {
    const response = await fetch(
        `${CORE_API_URL}/health`,
        {
            method: "GET",
            headers: {
                Accept: "application/json",
            },
            signal,
        },
    );

    // Reject unsuccessful health responses
    if (!response.ok) {
        throw new Error(
            `Core health check failed with status ${response.status}`,
        );
    }

    // Read and validate the health response
    const data: unknown = await response.json();

    if (
        typeof data !== "object" ||
        data === null ||
        !("status" in data) ||
        data.status !== "online" ||
        !("system" in data) ||
        typeof data.system !== "string" ||
        !("version" in data) ||
        typeof data.version !== "string"
    ) {
        throw new Error(
            "Core returned an invalid health response",
        );
    }

    return {
        status: data.status,
        system: data.system,
        version: data.version,
    };
}


// Retrieve live CPU, memory and GPU utilization from JARVIS Core
export async function getSystemStats(
    signal?: AbortSignal,
): Promise<SystemStats> {
    const response = await fetch(
        `${CORE_API_URL}/system/stats`,
        {
            method: "GET",
            headers: {
                Accept: "application/json",
            },
            signal,
        },
    );

    if (!response.ok) {
        throw new Error(
            `Core system stats request failed with status ${response.status}`,
        );
    }

    const data: unknown = await response.json();

    if (
        typeof data !== "object" ||
        data === null ||
        !("cpuPercent" in data) ||
        typeof data.cpuPercent !== "number" ||
        !("memoryPercent" in data) ||
        typeof data.memoryPercent !== "number" ||
        !("gpuPercent" in data) ||
        (
            typeof data.gpuPercent !== "number" &&
            data.gpuPercent !== null
        ) ||
        !("gpu0Percent" in data) ||
        (
            typeof data.gpu0Percent !== "number" &&
            data.gpu0Percent !== null
        )
    ) {
        throw new Error(
            "Core returned an invalid system stats response",
        );
    }

    return {
        cpuPercent: data.cpuPercent,
        memoryPercent: data.memoryPercent,
        gpuPercent: data.gpuPercent,
        gpu0Percent: data.gpu0Percent,
    };
}


// Retrieve the full live telemetry snapshot (hardware, containers,
// latency, internet, and recent logs) from JARVIS Core
export async function getSystemTelemetry(
    signal?: AbortSignal,
): Promise<TelemetrySnapshot> {
    const response = await fetch(
        `${CORE_API_URL}/system/telemetry`,
        {
            method: "GET",
            headers: {
                Accept: "application/json",
            },
            signal,
        },
    );

    if (!response.ok) {
        throw new Error(
            `Core telemetry request failed with status ${response.status}`,
        );
    }

    const data: unknown = await response.json();

    if (
        typeof data !== "object" ||
        data === null ||
        !("cpuPercent" in data) ||
        typeof data.cpuPercent !== "number" ||
        !("containers" in data) ||
        !Array.isArray(data.containers) ||
        !("llmLatency" in data) ||
        !("recentLogs" in data) ||
        !Array.isArray(data.recentLogs)
    ) {
        throw new Error(
            "Core returned an invalid telemetry response",
        );
    }

    return data as TelemetrySnapshot;
}


// Send a command and wait for one complete response
export async function sendChatCommand(
    message: string,
): Promise<ChatResponse> {
    const response = await fetch(
        `${CORE_API_URL}/chat`,
        {
            method: "POST",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                message,
            }),
        },
    );

    // Reject unsuccessful chat responses
    if (!response.ok) {
        let errorMessage =
            `Core returned status ${response.status}`;

        try {
            const errorData: unknown =
                await response.json();

            if (
                typeof errorData === "object" &&
                errorData !== null &&
                "detail" in errorData &&
                typeof errorData.detail === "string"
            ) {
                errorMessage = errorData.detail;
            }
        } catch {
            // Keep the default error message
        }

        throw new Error(errorMessage);
    }

    // Read and validate the completed response
    const data: unknown = await response.json();

    if (
        typeof data !== "object" ||
        data === null ||
        !("response" in data) ||
        typeof data.response !== "string"
    ) {
        throw new Error(
            "Core returned an invalid chat response",
        );
    }

    return {
        response: data.response,
    };
}


// Render text as speech in JARVIS's cloned voice, returning playable
// audio — used by voice control to speak command acknowledgments and
// chat replies aloud
export async function speakText(
    text: string,
    signal?: AbortSignal,
): Promise<Blob> {
    const response = await fetch(
        `${CORE_API_URL}/voice/speak`,
        {
            method: "POST",
            headers: {
                Accept: "audio/mpeg",
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                text,
            }),
            signal,
        },
    );

    // Reject unsuccessful voice responses
    if (!response.ok) {
        let errorMessage =
            `Core voice request failed with status ${response.status}`;

        try {
            const errorData: unknown =
                await response.json();

            if (
                typeof errorData === "object" &&
                errorData !== null &&
                "detail" in errorData &&
                typeof errorData.detail === "string"
            ) {
                errorMessage = errorData.detail;
            }
        } catch {
            // Keep the default error message
        }

        throw new Error(errorMessage);
    }

    return response.blob();
}


// Send a command and process live SSE events from Core
export async function streamChatCommand(
    message: string,
    callbacks: StreamCallbacks,
): Promise<void> {
    const response = await fetch(
        `${CORE_API_URL}/chat/stream`,
        {
            method: "POST",
            headers: {
                Accept: "text/event-stream",
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                message,
            }),
            signal: callbacks.signal,
        },
    );

    // Reject unsuccessful streaming responses
    if (!response.ok) {
        let errorMessage =
            `Core stream returned status ${response.status}`;

        try {
            const errorData: unknown =
                await response.json();

            if (
                typeof errorData === "object" &&
                errorData !== null &&
                "detail" in errorData &&
                typeof errorData.detail === "string"
            ) {
                errorMessage = errorData.detail;
            }
        } catch {
            // Keep the default error message
        }

        throw new Error(errorMessage);
    }

    // Make sure the server returned a readable stream
    if (!response.body) {
        throw new Error(
            "Core returned an empty response stream",
        );
    }

    // Prepare to read the SSE response incrementally
    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let buffer = "";

    // Read response chunks until Core closes the stream
    while (true) {
        const result = await reader.read();

        if (result.done) {
            break;
        }

        // Convert the incoming bytes into text
        buffer += decoder.decode(result.value, {
            stream: true,
        });

        // Separate complete SSE event blocks
        const eventBlocks = buffer.split("\n\n");

        buffer = eventBlocks.pop() ?? "";

        // Parse each complete event block
        for (const eventBlock of eventBlocks) {
            const lines = eventBlock.split("\n");

            const eventLine = lines.find((line) =>
                line.startsWith("event:"),
            );

            const dataLines = lines.filter((line) =>
                line.startsWith("data:"),
            );

            // Ignore malformed SSE blocks
            if (!eventLine || dataLines.length === 0) {
                continue;
            }

            // Read the event name
            const eventType = eventLine
                .slice("event:".length)
                .trim();

            // Combine the event data lines
            const rawData = dataLines
                .map((line) =>
                    line.slice("data:".length).trimStart(),
                )
                .join("\n");

            // Convert the JSON payload into an object
            const eventData: unknown =
                JSON.parse(rawData);

            if (
                typeof eventData !== "object" ||
                eventData === null
            ) {
                throw new Error(
                    "Core returned invalid stream event data",
                );
            }

            // Send the parsed event back to the page
            callbacks.onEvent({
                type: eventType,
                ...eventData,
            } as JarvisStreamEvent);
        }
    }
}