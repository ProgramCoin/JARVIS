// JARVIS application types
import type {
    ConversationMessage,
} from "../../types/core";


// Props accepted by the conversation panel
type ChatHistoryProps = {
    messages: ConversationMessage[];
};


// Format a stored timestamp for display
function formatTime(timestamp: string): string {
    return new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
    }).format(new Date(timestamp));
}


// Group each user request with the JARVIS reply that follows it
function groupConversationMessages(
    messages: ConversationMessage[],
): ConversationMessage[][] {
    const groups: ConversationMessage[][] = [];

    for (const message of messages) {
        // Begin a new conversation group for every user message
        if (message.role === "user") {
            groups.push([message]);
            continue;
        }

        // Attach a JARVIS reply to the latest user request
        const latestGroup = groups.at(-1);

        if (latestGroup) {
            latestGroup.push(message);
        } else {
            // Preserve any reply that exists without a preceding request
            groups.push([message]);
        }
    }

    return groups;
}


// Display the conversation between the user and JARVIS
export default function ChatHistory({
    messages,
}: ChatHistoryProps) {
    // Reverse conversation groups without reversing messages inside each group
    const newestConversationsFirst = groupConversationMessages(messages)
        .reverse();

    return (
        <section className="hud-panel chat-history">
            <header className="hud-panel__header">
                <span className="hud-panel__eyebrow">
                    Communication
                </span>

                <h2 className="hud-panel__title">
                    Conversation
                </h2>
            </header>

            <div className="chat-history__messages">
                {newestConversationsFirst.length === 0 ? (
                    <p className="hud-panel__empty">
                        No communication records available.
                    </p>
                ) : (
                    newestConversationsFirst.map(
                        (conversation) => (
                            <div
                                className="chat-conversation"
                                key={conversation[0].id}
                            >
                                {conversation.map((message) => (
                                    <article
                                        className={
                                            `chat-message chat-message--${message.role}`
                                        }
                                        key={message.id}
                                    >
                                        <div className="chat-message__header">
                                            <span className="chat-message__role">
                                                {message.role === "user"
                                                    ? "You"
                                                    : "J.A.R.V.I.S."}
                                            </span>

                                            <time className="chat-message__time">
                                                {formatTime(
                                                    message.createdAt,
                                                )}
                                            </time>
                                        </div>

                                        <p className="chat-message__content">
                                            {message.content}

                                            {message.isStreaming && (
                                                <span
                                                    className={
                                                        "chat-message__cursor"
                                                    }
                                                    aria-hidden="true"
                                                />
                                            )}
                                        </p>
                                    </article>
                                ))}
                            </div>
                        ),
                    )
                )}
            </div>
        </section>
    );
}