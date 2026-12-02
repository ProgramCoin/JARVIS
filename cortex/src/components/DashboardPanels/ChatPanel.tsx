import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";

import type {
    ChangeEvent,
    FormEvent,
} from "react";

import { streamChatCommand } from "../../services/coreApi";
import type { JarvisStreamEvent } from "../../types/core";
import { groupIntoSessions, useChatMessages } from "../../hooks/useChatMessages";

import "./dashboard-panels.css";
import "./chat-panel.css";
import { DecodeText } from "../Fx/DecodeText";


// Text fallback for talking to JARVIS — voice is the primary channel, so
// this panel stays tucked away and only opens on request rather than
// being a persistent, dominant feature. Only the newest conversation
// record shows here; the full archive lives in the history panel.
export function ChatPanel() {
    const { messages, addMessage, setMessageContent } = useChatMessages();

    // The live conversation is just the newest session — anything more
    // than 6 hours old has already become a closed history record
    const displayedMessages = useMemo(
        () => groupIntoSessions(messages).at(-1)?.messages ?? [],
        [messages],
    );

    const [draft, setDraft] =
        useState("");

    const [isSending, setIsSending] =
        useState(false);

    const [statusLabel, setStatusLabel] =
        useState<string | null>(null);

    const [streamingMessageId, setStreamingMessageId] =
        useState<string | null>(null);

    const abortControllerRef =
        useRef<AbortController | null>(null);

    // streamChatCommand holds one onEvent callback for the whole stream,
    // so handleStreamEvent must read the streaming message id from a
    // ref (always current) rather than the streamingMessageId state
    // (which would be stale — a new closure only reaches a *future*
    // streamChatCommand call, not the one already in flight)
    const streamingMessageIdRef =
        useRef<string | null>(null);

    // Accumulates chunk text between renders — setMessageContent always
    // replaces the message wholesale, so the running total has to be
    // tracked locally rather than read back from stored state
    const streamingContentRef =
        useRef("");

    const messagesEndRef =
        useRef<HTMLDivElement | null>(null);


    // Cancel any in-flight request once the panel closes/unmounts
    useEffect(() => {
        return () => {
            abortControllerRef.current?.abort();
        };
    }, []);


    // Keep the newest message in view
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ block: "end" });
    }, [displayedMessages, statusLabel]);


    const handleStreamEvent = useCallback((event: JarvisStreamEvent): void => {
        switch (event.type) {
            case "state_changed":
                setStatusLabel(
                    event.state === "thinking"
                        ? "Thinking…"
                        : "Executing…",
                );
                break;

            case "response_started": {
                setStatusLabel(null);
                streamingContentRef.current = "";

                const id = addMessage("jarvis", "");
                streamingMessageIdRef.current = id;
                setStreamingMessageId(id);
                break;
            }

            case "response_chunk": {
                const id = streamingMessageIdRef.current;

                if (!id) {
                    break;
                }

                streamingContentRef.current += event.content;
                setMessageContent(id, streamingContentRef.current);
                break;
            }

            case "response_finished": {
                const id = streamingMessageIdRef.current;

                setStatusLabel(null);
                setIsSending(false);

                if (id) {
                    setMessageContent(id, event.response);
                }

                streamingMessageIdRef.current = null;
                setStreamingMessageId(null);
                break;
            }

            case "stream_error": {
                streamingMessageIdRef.current = null;

                setStatusLabel(null);
                setIsSending(false);
                setStreamingMessageId(null);

                addMessage("jarvis", event.message || "Something went wrong.");
                break;
            }
        }
    }, [addMessage, setMessageContent]);


    const handleSubmit = useCallback(
        (event: FormEvent<HTMLFormElement>): void => {
            event.preventDefault();

            const trimmed = draft.trim();

            if (!trimmed || isSending) {
                return;
            }

            addMessage("user", trimmed);

            setDraft("");
            setIsSending(true);
            setStatusLabel("Thinking…");

            const controller = new AbortController();
            abortControllerRef.current = controller;

            streamChatCommand(trimmed, {
                onEvent: handleStreamEvent,
                signal: controller.signal,
            }).catch((error: unknown) => {
                if (controller.signal.aborted) {
                    return;
                }

                setIsSending(false);
                setStatusLabel(null);
                setStreamingMessageId(null);

                addMessage(
                    "jarvis",
                    error instanceof Error
                        ? error.message
                        : "Unable to reach JARVIS.",
                );
            });
        },
        [draft, isSending, addMessage, handleStreamEvent],
    );


    function handleDraftChange(event: ChangeEvent<HTMLInputElement>): void {
        setDraft(event.target.value);
    }


    return (
        <section className="hud-panel dashboard-panel chat-panel">
            <header className="hud-panel__header">
                <span className="hud-panel__eyebrow">Communication</span>
                <h2 className="hud-panel__title">
                    <DecodeText text="Chat" delayMs={380} replayOnAssemble />
                </h2>
            </header>

            <div className="dashboard-panel__body chat-panel__body">
                <div className="chat-panel__messages">
                    {displayedMessages.length === 0 ? (
                        <p className="hud-panel__empty">
                            Voice preferred — type if you need to.
                        </p>
                    ) : (
                        displayedMessages.map((message) => (
                            <div
                                key={message.id}
                                className={`chat-panel__message chat-panel__message--${message.role}`}
                            >
                                <span className="chat-panel__message-role">
                                    {message.role === "user" ? "You" : "JARVIS"}
                                </span>

                                <p className="chat-panel__message-content">
                                    {message.content}

                                    {message.id === streamingMessageId && (
                                        <span className="chat-panel__cursor" aria-hidden="true" />
                                    )}
                                </p>
                            </div>
                        ))
                    )}

                    {statusLabel && (
                        <p className="chat-panel__status">{statusLabel}</p>
                    )}

                    <div ref={messagesEndRef} />
                </div>

                <form className="chat-panel__composer" onSubmit={handleSubmit}>
                    <input
                        type="text"
                        className="chat-panel__input"
                        placeholder="Message JARVIS…"
                        value={draft}
                        onChange={handleDraftChange}
                        disabled={isSending}
                    />

                    <button
                        type="submit"
                        className="chat-panel__send"
                        disabled={isSending || draft.trim().length === 0}
                    >
                        Send
                    </button>
                </form>
            </div>
        </section>
    );
}
