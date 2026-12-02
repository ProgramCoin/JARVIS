// JARVIS personal data and the features built on it: memories,
// reminders, saved places, map weather/distance, the morning briefing,
// and telemetry history (see core/app/personal_routes.py).

import { CORE_API_URL } from "./apiBase";


async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${CORE_API_URL}${path}`, {
        ...init,
        headers: {
            Accept: "application/json",
            ...(init?.body ? { "Content-Type": "application/json" } : {}),
        },
    });

    if (!response.ok) {
        let message = `Request failed (${response.status}).`;

        try {
            const body = await response.json();
            if (typeof body?.detail === "string") message = body.detail;
        } catch {
            // Keep the default
        }

        throw new Error(message);
    }

    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}


export type Memory = { id: number; text: string; created_at: string };

export type Reminder = {
    id: number;
    text: string;
    kind: "reminder" | "briefing";
    when: string;
    repeat: "none" | "daily" | "weekdays";
};

export type Place = {
    id: number;
    name: string;
    latitude: number;
    longitude: number;
    note: string | null;
    isHome: boolean;
};

export type Weather = {
    location: string;
    condition: string;
    temperature_f: number | null;
    humidity_percent: number | null;
    wind_mph: number | null;
    high_f_today: number | null;
    low_f_today: number | null;
};

export type DistanceFromHome = {
    home: string | null;
    straightLineMiles?: number;
    drivingMiles?: number;
    drivingMinutes?: number;
};

export type Briefing = {
    spoken: string;
    weather: Weather | null;
    headlines: { title: string; url: string | null }[];
    overnight: string[];
    reminders: string[];
    location: string | null;
};

export type HistoryPoint = {
    ts: string;
    cpu: number | null;
    mem: number | null;
    gpu: number | null;
    gpu0: number | null;
    gpu_temp: number | null;
    net_up: number | null;
    net_down: number | null;
};


export const listMemories = () => request<Memory[]>("/memory");

export const addMemory = (text: string) =>
    request<Memory>("/memory", { method: "POST", body: JSON.stringify({ text }) });

export const deleteMemory = (id: number) =>
    request<void>(`/memory/${id}`, { method: "DELETE" });

export const listReminders = () => request<Reminder[]>("/reminders");

export const addReminder = (body: {
    text: string;
    minutesFromNow?: number;
    time?: string;
    repeat?: Reminder["repeat"];
    kind?: Reminder["kind"];
}) => request<Reminder>("/reminders", { method: "POST", body: JSON.stringify(body) });

export const deleteReminder = (id: number) =>
    request<void>(`/reminders/${id}`, { method: "DELETE" });

export const listPlaces = () => request<Place[]>("/places");

export const addPlace = (place: Omit<Place, "id" | "note"> & { note?: string }) =>
    request<Place>("/places", { method: "POST", body: JSON.stringify(place) });

export const setHomePlace = (id: number) =>
    request<Place>(`/places/${id}/home`, { method: "POST" });

export const deletePlace = (id: number) =>
    request<void>(`/places/${id}`, { method: "DELETE" });

export const distanceFromHome = (lat: number, lon: number, signal?: AbortSignal) =>
    request<DistanceFromHome>(`/places/distance-from-home?lat=${lat}&lon=${lon}`, { signal });

export const weatherAt = (lat: number, lon: number, name: string, signal?: AbortSignal) =>
    request<Weather>(
        `/maps/weather?lat=${lat}&lon=${lon}&name=${encodeURIComponent(name)}`,
        { signal },
    );

export const getBriefing = () => request<Briefing>("/briefing", { method: "POST" });

export const getTelemetryHistory = (range: "1h" | "24h" | "7d") =>
    request<{ range: string; points: HistoryPoint[] }>(`/system/history?range=${range}`);
