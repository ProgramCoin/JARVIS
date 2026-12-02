import {
    useCallback,
    useEffect,
    useState,
} from "react";


// One message exchanged with JARVIS, persisted across reloads so the
// history panel has something real to show
export interface StoredChatMessage {
    id: string;
    role: "user" | "jarvis";
    content: string;

    // Epoch milliseconds — the sole input to session grouping below
    timestamp: number;
}


// A single conversation — a run of messages with no gap longer than
// SESSION_GAP_MS between consecutive timestamps
export interface ChatSession {
    id: string;
    messages: StoredChatMessage[];
}


// A new message more than 6 hours after the previous one starts a new
// conversation record rather than continuing the last one
export const SESSION_GAP_MS = 6 * 60 * 60 * 1000;


const STORAGE_KEY = "jarvis-chat-messages";


function isStoredChatMessage(value: unknown): value is StoredChatMessage {
    return (
        typeof value === "object" &&
        value !== null &&
        "id" in value && typeof value.id === "string" &&
        "role" in value && (value.role === "user" || value.role === "jarvis") &&
        "content" in value && typeof value.content === "string" &&
        "timestamp" in value && typeof value.timestamp === "number"
    );
}


function loadStoredMessages(): StoredChatMessage[] {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);

        if (!raw) {
            return [];
        }

        const parsed: unknown = JSON.parse(raw);

        if (!Array.isArray(parsed)) {
            return [];
        }

        return parsed.filter(isStoredChatMessage);
    } catch {
        // Corrupt or inaccessible storage — start with a clean slate
        // rather than breaking the chat panel
        return [];
    }
}


// A collision-free id that stays unique across reloads, unlike a
// counter that would restart from 1 every time the page loads
function createMessageId(): string {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
        return crypto.randomUUID();
    }

    return `msg-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}


// Split a flat, chronological message list into conversation records —
// pure and derived, so there is no separate "current session id" to
// keep in sync by hand
export function groupIntoSessions(
    messages: StoredChatMessage[],
): ChatSession[] {
    const sessions: ChatSession[] = [];

    for (const message of messages) {
        const lastSession = sessions.at(-1);
        const lastMessage = lastSession?.messages.at(-1);

        if (
            !lastSession ||
            !lastMessage ||
            message.timestamp - lastMessage.timestamp > SESSION_GAP_MS
        ) {
            sessions.push({
                id: `session-${message.timestamp}-${message.id}`,
                messages: [message],
            });
        } else {
            lastSession.messages.push(message);
        }
    }

    return sessions;
}


// The full conversation record, persisted to localStorage — shared by
// the live chat panel (which only shows the newest session) and the
// history panel (which lists all of them)
export function useChatMessages() {
    const [messages, setMessages] =
        useState<StoredChatMessage[]>(loadStoredMessages);

    useEffect(() => {
        try {
            window.localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(messages),
            );
        } catch {
            // Storage full or unavailable — the conversation still
            // works for the rest of this session, it just won't persist
        }
    }, [messages]);

    const addMessage = useCallback(
        (role: StoredChatMessage["role"], content: string): string => {
            const id = createMessageId();

            setMessages((previous) => [
                ...previous,
                { id, role, content, timestamp: Date.now() },
            ]);

            return id;
        },
        [],
    );

    // Used while a response is streaming in — replaces the target
    // message's content wholesale, since the caller already tracks the
    // accumulated text
    const setMessageContent = useCallback(
        (id: string, content: string): void => {
            setMessages((previous) =>
                previous.map((message) =>
                    message.id === id
                        ? { ...message, content }
                        : message,
                ),
            );
        },
        [],
    );

    return {
        messages,
        addMessage,
        setMessageContent,
    };
}
