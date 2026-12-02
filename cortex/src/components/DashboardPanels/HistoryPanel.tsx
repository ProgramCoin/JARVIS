import { useMemo, useState } from "react";

import { groupIntoSessions, useChatMessages } from "../../hooks/useChatMessages";
import type { ChatSession } from "../../hooks/useChatMessages";

import "./dashboard-panels.css";
import "./history-panel.css";
import { DecodeText } from "../Fx/DecodeText";


function formatSessionDate(timestamp: number): string {
    return new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
    }).format(new Date(timestamp));
}


function sessionPreview(session: ChatSession): string {
    const firstUserMessage =
        session.messages.find((message) => message.role === "user") ??
        session.messages[0];

    return firstUserMessage.content;
}


function HistoryRecord({ session }: { session: ChatSession }) {
    const [isExpanded, setIsExpanded] = useState(false);

    const first = session.messages[0];
    const messageCount = session.messages.length;

    return (
        <div className="history-record">
            <button
                type="button"
                className="history-record__summary"
                onClick={() => setIsExpanded((previous) => !previous)}
                aria-expanded={isExpanded}
            >
                <span className="history-record__meta">
                    <span className="history-record__date">
                        {formatSessionDate(first.timestamp)}
                    </span>

                    <span className="history-record__count">
                        {messageCount} {messageCount === 1 ? "message" : "messages"}
                    </span>
                </span>

                <span className="history-record__preview">
                    {sessionPreview(session)}
                </span>
            </button>

            {isExpanded && (
                <div className="history-record__transcript">
                    {session.messages.map((message) => (
                        <div
                            key={message.id}
                            className={`history-record__message history-record__message--${message.role}`}
                        >
                            <span className="history-record__role">
                                {message.role === "user" ? "You" : "JARVIS"}
                            </span>

                            <p className="history-record__content">
                                {message.content}
                            </p>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}


// Swaps in for System Status/Spotify/Active Processes while chat is
// open — a record of every conversation, one entry per session. A gap
// of more than 6 hours between messages starts a new record rather
// than continuing the last one (see SESSION_GAP_MS).
export function HistoryPanel() {
    const { messages } = useChatMessages();

    const sessionsNewestFirst = useMemo(
        () => groupIntoSessions(messages).reverse(),
        [messages],
    );

    return (
        <section className="hud-panel dashboard-panel dashboard-panel--grow history-panel">
            <header className="hud-panel__header">
                <span className="hud-panel__eyebrow">Archive</span>
                <h2 className="hud-panel__title">
                    <DecodeText text="Chat History" delayMs={380} replayOnAssemble />
                </h2>
            </header>

            <div className="dashboard-panel__body history-panel__body">
                {sessionsNewestFirst.length === 0 ? (
                    <p className="hud-panel__empty">No conversations yet.</p>
                ) : (
                    sessionsNewestFirst.map((session) => (
                        <HistoryRecord key={session.id} session={session} />
                    ))
                )}
            </div>
        </section>
    );
}
