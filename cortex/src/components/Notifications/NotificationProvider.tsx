import { type ReactNode, useCallback, useRef, useState } from "react";

import { playUiSound } from "../../services/uiSound";
import { DecodeText } from "../Fx/DecodeText";

import {
    type Notification,
    type NotificationInput,
    NotificationContext,
} from "./notifications";

import "./notifications.css";


const VISIBLE_MS = 6500;
const EXIT_MS = 320;
const MAX_VISIBLE = 4;


type Entry = Notification & { leaving: boolean };


// Pop-up notifications that slide in from the right edge under the
// status bar — "Research complete", "Hologram ready", "Core
// reconnected" — so finished background work is visible without
// opening anything. Each one dismisses itself after a few seconds, or
// on click.
export function NotificationProvider({ children }: { children: ReactNode }) {
    const [entries, setEntries] = useState<Entry[]>([]);
    const nextId = useRef(1);

    const dismiss = useCallback((id: number) => {
        setEntries((current) =>
            current.map((entry) =>
                entry.id === id ? { ...entry, leaving: true } : entry,
            ),
        );

        window.setTimeout(() => {
            setEntries((current) => current.filter((entry) => entry.id !== id));
        }, EXIT_MS);
    }, []);

    const notify = useCallback(
        (input: NotificationInput) => {
            const id = nextId.current;
            nextId.current += 1;

            const tone = input.tone ?? "info";

            setEntries((current) => [
                ...current.slice(-(MAX_VISIBLE - 1)),
                {
                    id,
                    title: input.title,
                    message: input.message,
                    tone,
                    leaving: false,
                },
            ]);

            playUiSound(tone === "error" ? "error" : "notify");

            window.setTimeout(() => dismiss(id), VISIBLE_MS);
        },
        [dismiss],
    );

    return (
        <NotificationContext.Provider value={notify}>
            {children}

            <div className="toast-stack" role="status" aria-live="polite">
                {entries.map((entry) => (
                    <button
                        key={entry.id}
                        type="button"
                        className={[
                            "toast",
                            `toast--${entry.tone}`,
                            entry.leaving ? "toast--leaving" : "",
                        ].join(" ")}
                        onClick={() => dismiss(entry.id)}
                        title="Dismiss"
                    >
                        <span className="toast__indicator" aria-hidden="true" />

                        <span className="toast__text">
                            <DecodeText
                                className="toast__title"
                                text={entry.title}
                                delayMs={120}
                            />

                            {entry.message && (
                                <span className="toast__message">
                                    {entry.message}
                                </span>
                            )}
                        </span>

                        <span
                            className="toast__timer"
                            style={{ animationDuration: `${VISIBLE_MS}ms` }}
                            aria-hidden="true"
                        />
                    </button>
                ))}
            </div>
        </NotificationContext.Provider>
    );
}
