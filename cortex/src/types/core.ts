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

    // Discrete GPU ("GPU 1")
    gpuPercent: number | null;

    // Integrated GPU ("GPU 0", e.g. Intel UHD Graphics)
    gpu0Percent: number | null;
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

    // Discrete GPU ("GPU 1"), read directly via NVML
    gpuPercent: number | null;
    gpuTemperatureCelsius: number | null;
    gpuMemoryUsedBytes: number | null;
    gpuMemoryTotalBytes: number | null;

    // Integrated GPU ("GPU 0", e.g. Intel UHD Graphics) — only
    // available while the native host helper is running
    gpu0Percent: number | null;
    gpu0MemoryUsedBytes: number | null;
    gpu0MemoryTotalBytes: number | null;

    // Component names — shown only in the telemetry dashboard's
    // Performance tab. Host-sourced ones are null whenever the native
    // helper isn't running.
    cpuName: string | null;
    memoryType: string | null;
    memorySpeedMts: number | null;
    diskName: string | null;
    diskMediaType: string | null;
    diskBusType: string | null;
    networkAdapterName: string | null;
    gpu0Name: string | null;
    gpuName: string | null;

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
