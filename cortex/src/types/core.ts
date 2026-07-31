// Health response returned by JARVIS Core
export type CoreHealth = {
    status: "online";
    system: string;
    version: string;
};


// Live system resource usage returned by JARVIS Core
export type SystemStats = {
    cpuPercent: number;
    memoryPercent: number;
    gpuPercent: number | null;
};


// Health snapshot for one monitored Docker container
export type ContainerHealth = {
    name: string;
    found: boolean;
    status: string | null;
    health: string | null;
    cpuPercent: number | null;
    memoryUsedBytes: number | null;
    memoryLimitBytes: number | null;
    restartCount: number | null;
    uptimeSeconds: number | null;
};


// JARVIS's own recent response-time trend
export type LatencySnapshot = {
    lastMs: number | null;
    averageMs: number | null;
    changePercent: number | null;
    sampleCount: number;
};


// One captured application log line
export type LogEntry = {
    timestamp: string;
    level: string;
    logger: string;
    message: string;
};


// Full live telemetry snapshot of JARVIS's operating environment
export type TelemetrySnapshot = {
    updatedAt: string;

    cpuPercent: number;

    memoryPercent: number;
    memoryUsedBytes: number;
    memoryTotalBytes: number;

    diskPercent: number;
    diskUsedBytes: number;
    diskTotalBytes: number;

    networkUploadBytesPerSec: number;
    networkDownloadBytesPerSec: number;

    gpuPercent: number | null;
    gpuTemperatureCelsius: number | null;
    gpuMemoryUsedBytes: number | null;
    gpuMemoryTotalBytes: number | null;

    internetAvailable: boolean | null;
    internetLatencyMs: number | null;

    containers: ContainerHealth[];
    llmLatency: LatencySnapshot;
    recentLogs: LogEntry[];
};


// Current connection state between Cortex and Core
export type CoreConnectionStatus =
    | "checking"
    | "online"
    | "offline";


// Standard non-streaming chat response
export type ChatResponse = {
    response: string;
};


// Events received from the Core streaming endpoint
export type JarvisStreamEvent =
    | {
        type: "command_received";
        message: string;
    }
    | {
        type: "state_changed";
        state: "thinking" | "executing";
        message: string;
    }
    | {
        type: "response_started";
        state: "speaking";
    }
    | {
        type: "response_chunk";
        content: string;
    }
    | {
        type: "response_finished";
        response: string;
        state: "idle";
    }
    | {
        type: "stream_error";
        message: string;
    };


// Identifies who created a conversation message
export type MessageRole = "user" | "jarvis";


// One message displayed in the conversation panel
export type ConversationMessage = {
    id: string;
    role: MessageRole;
    content: string;
    createdAt: string;
    isStreaming?: boolean;
};


// Possible activity timeline states
export type ActivityStatus =
    | "active"
    | "complete"
    | "error";


// One event displayed in the activity timeline
export type ActivityItem = {
    id: string;
    label: string;
    status: ActivityStatus;
    createdAt: string;
};