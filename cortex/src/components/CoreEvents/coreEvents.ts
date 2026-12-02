import { createContext, useContext } from "react";

import type {
    CoreConnectionStatus,
    SystemStats,
    TelemetrySnapshot,
} from "../../types/core";


// Something running in the background on the Core (see the backend's
// app/activity.py)
export type BackgroundTask = {
    id: string;
    kind: "research" | "hologram";
    label: string;
    title: string;
    // 0-100, or null when there's no meaningful percentage
    progress: number | null;
    profileId?: string;
    hologramId?: string;
    awaitingReview: boolean;
};


// A reminder/timer/scheduled briefing that just came due
export type ReminderEvent = {
    id: number;
    text: string;
    kind: "reminder" | "briefing";
};

// Window event carrying a ReminderEvent (see CoreEventsProvider)
export const REMINDER_EVENT = "jarvis:reminder";


export type CoreEventsState = {
    // From the event stream's connection: open = online
    status: CoreConnectionStatus;
    telemetry: TelemetrySnapshot | null;
    systemStats: SystemStats | null;
    tasks: BackgroundTask[];
};


export const CoreEventsContext = createContext<CoreEventsState>({
    status: "checking",
    telemetry: null,
    systemStats: null,
    tasks: [],
});


// Live Core state from the /events stream — connection status,
// telemetry, and running background tasks
export function useCoreEvents(): CoreEventsState {
    return useContext(CoreEventsContext);
}
