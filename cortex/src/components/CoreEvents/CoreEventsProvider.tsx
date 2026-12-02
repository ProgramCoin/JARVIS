import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import type { CoreConnectionStatus, TelemetrySnapshot } from "../../types/core";
import {
    type NotificationTone,
    useNotify,
} from "../Notifications/notifications";

import {
    type BackgroundTask,
    CoreEventsContext,
    REMINDER_EVENT,
    type ReminderEvent,
} from "./coreEvents";
import { CORE_API_URL } from "../../services/apiBase";




type CoreNotification = {
    title: string;
    message?: string;
    tone?: NotificationTone;
};


// One live connection to the Core (GET /events, Server-Sent Events) in
// place of the separate pollers Cortex used to run. It carries:
//   - telemetry snapshots (System Status panel, telemetry page, stats)
//   - the running-task list (status-bar task tray)
//   - notifications when background work finishes
// and the connection itself is the Core's online/offline status. The
// browser reconnects automatically if the Core restarts.
export function CoreEventsProvider({ children }: { children: ReactNode }) {
    const notify = useNotify();

    const [status, setStatus] = useState<CoreConnectionStatus>("checking");
    const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
    const [tasks, setTasks] = useState<BackgroundTask[]>([]);

    // Current status and whether we've ever been connected — the
    // "Core offline/reconnected" pop-ups compare against these, and only
    // make sense after a first successful connection
    const statusRef = useRef<CoreConnectionStatus>("checking");
    const wasOnline = useRef(false);

    useEffect(() => {
        const source = new EventSource(`${CORE_API_URL}/events`);

        function setConnection(next: CoreConnectionStatus): void {
            const previous = statusRef.current;

            if (previous === next) {
                return;
            }

            statusRef.current = next;
            setStatus(next);

            if (next === "online") {
                if (previous === "offline" && wasOnline.current) {
                    notify({
                        title: "Core reconnected",
                        message: "The JARVIS Core is back online.",
                        tone: "success",
                    });
                }

                wasOnline.current = true;
            } else if (next === "offline" && previous === "online") {
                notify({
                    title: "Core offline",
                    message: "Lost connection to the JARVIS Core. Retrying…",
                    tone: "warning",
                });
            }
        }

        source.addEventListener("hello", () => setConnection("online"));

        source.addEventListener("telemetry", (event) => {
            setTelemetry(JSON.parse((event as MessageEvent).data));
        });

        source.addEventListener("tasks", (event) => {
            setTasks(JSON.parse((event as MessageEvent).data));
        });

        source.addEventListener("notification", (event) => {
            const payload: CoreNotification = JSON.parse(
                (event as MessageEvent).data,
            );

            notify({
                title: payload.title,
                message: payload.message,
                tone: payload.tone ?? "info",
            });
        });

        // Reminders, timers and scheduled briefings coming due. Shown here;
        // Home also listens (REMINDER_EVENT) to speak them or run the
        // briefing.
        source.addEventListener("reminder", (event) => {
            const reminder: ReminderEvent = JSON.parse((event as MessageEvent).data);

            if (reminder.kind === "reminder") {
                notify({ title: "Reminder", message: reminder.text, tone: "info" });
            }

            window.dispatchEvent(new CustomEvent(REMINDER_EVENT, { detail: reminder }));
        });

        source.onerror = () => {
            setConnection("offline");

            // Running tasks are unknown while disconnected
            setTasks([]);
        };

        return () => source.close();
    }, [notify]);

    const value = useMemo(
        () => ({
            status,
            telemetry,
            tasks,
            systemStats: telemetry
                ? {
                      cpuPercent: telemetry.cpuPercent,
                      memoryPercent: telemetry.memoryPercent,
                      gpuPercent: telemetry.gpuPercent,
                      gpu0Percent: telemetry.gpu0Percent,
                  }
                : null,
        }),
        [status, telemetry, tasks],
    );

    return (
        <CoreEventsContext.Provider value={value}>
            {children}
        </CoreEventsContext.Provider>
    );
}
