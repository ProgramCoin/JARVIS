import { type FormEvent, useCallback, useEffect, useState } from "react";

import {
    addMemory,
    addReminder,
    deleteMemory,
    deleteReminder,
    listMemories,
    listReminders,
    type Memory,
    type Reminder,
} from "../../services/personalApi";
import { DecodeText } from "../Fx/DecodeText";

import "./personal-panel.css";


type Tab = "memory" | "reminders";

// Reminders change on their own (timers fire, repeats move on) — re-read
// while the panel is open
const REFRESH_MS = 20_000;


// What JARVIS remembers about you, and your reminders — viewable,
// addable and deletable by hand (JARVIS also adds to both from chat or
// voice: "remember that…", "remind me in 20 minutes…").
export function PersonalPanel() {
    const [tab, setTab] = useState<Tab>("memory");
    const [memories, setMemories] = useState<Memory[]>([]);
    const [reminders, setReminders] = useState<Reminder[]>([]);
    const [draft, setDraft] = useState("");
    const [minutes, setMinutes] = useState("");
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            const [nextMemories, nextReminders] = await Promise.all([
                listMemories(),
                listReminders(),
            ]);
            setMemories(nextMemories);
            setReminders(nextReminders);
            setError(null);
        } catch (loadError) {
            setError(loadError instanceof Error ? loadError.message : "Unavailable.");
        }
    }, []);

    useEffect(() => {
        const first = window.setTimeout(() => void load(), 0);
        const interval = window.setInterval(() => void load(), REFRESH_MS);

        return () => {
            window.clearTimeout(first);
            window.clearInterval(interval);
        };
    }, [load]);

    async function handleAdd(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault();

        const text = draft.trim();

        if (!text) {
            return;
        }

        try {
            if (tab === "memory") {
                await addMemory(text);
            } else {
                await addReminder({ text, minutesFromNow: Number(minutes) || 30 });
            }

            setDraft("");
            setMinutes("");
            await load();
        } catch (addError) {
            setError(addError instanceof Error ? addError.message : "Couldn't add that.");
        }
    }

    async function remove(id: number): Promise<void> {
        await (tab === "memory" ? deleteMemory(id) : deleteReminder(id));
        await load();
    }

    const items =
        tab === "memory"
            ? memories.map((memory) => ({ id: memory.id, text: memory.text, meta: "" }))
            : reminders.map((reminder) => ({
                  id: reminder.id,
                  text: reminder.kind === "briefing" ? "Briefing" : reminder.text,
                  meta:
                      reminder.when +
                      (reminder.repeat !== "none" ? ` · ${reminder.repeat}` : ""),
              }));

    return (
        <section className="hud-panel dashboard-panel personal-panel">
            <header className="hud-panel__header personal-panel__header">
                <div>
                    <span className="hud-panel__eyebrow">Personal</span>
                    <h2 className="hud-panel__title">
                        <DecodeText
                            text={tab === "memory" ? "Memory" : "Reminders"}
                            delayMs={200}
                        />
                    </h2>
                </div>

                <div className="personal-panel__tabs" role="tablist">
                    {(["memory", "reminders"] as const).map((value) => (
                        <button
                            key={value}
                            type="button"
                            role="tab"
                            aria-selected={tab === value}
                            className={tab === value ? "is-active" : ""}
                            onClick={() => setTab(value)}
                        >
                            {value === "memory" ? "Memory" : "Reminders"}
                        </button>
                    ))}
                </div>
            </header>

            <div className="dashboard-panel__body personal-panel__body">
                {error && <p className="personal-panel__error">{error}</p>}

                {items.length === 0 ? (
                    <p className="hud-panel__empty">
                        {tab === "memory"
                            ? "Nothing yet — say \"remember that…\" or add a fact below."
                            : "No reminders — say \"remind me in 20 minutes…\" or add one below."}
                    </p>
                ) : (
                    <ul className="personal-panel__list">
                        {items.map((item) => (
                            <li key={item.id}>
                                <span className="personal-panel__text">
                                    {item.text}
                                    {item.meta && (
                                        <span className="personal-panel__meta">{item.meta}</span>
                                    )}
                                </span>

                                <button
                                    type="button"
                                    onClick={() => void remove(item.id)}
                                    aria-label={`Delete ${item.text}`}
                                    title="Delete"
                                >
                                    ×
                                </button>
                            </li>
                        ))}
                    </ul>
                )}

                <form className="personal-panel__form" onSubmit={(event) => void handleAdd(event)}>
                    <input
                        type="text"
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        placeholder={tab === "memory" ? "I drive a GR86…" : "Check the oven…"}
                        maxLength={300}
                    />

                    {tab === "reminders" && (
                        <input
                            type="number"
                            className="personal-panel__minutes"
                            value={minutes}
                            onChange={(event) => setMinutes(event.target.value)}
                            placeholder="min"
                            min={1}
                            aria-label="Minutes from now"
                        />
                    )}

                    <button type="submit" disabled={!draft.trim()}>
                        Add
                    </button>
                </form>
            </div>
        </section>
    );
}
