// Health response returned by JARVIS Core
export type CoreHealth = {
    status: "online";
    system: string;
    version: string;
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