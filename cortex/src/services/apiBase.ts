// Where the JARVIS Core API lives. VITE_CORE_API_URL wins if set;
// otherwise it's port 9000 on whatever host Cortex was opened from — so
// opening Cortex from a phone at http://192.168.1.20:5173 talks to the
// Core at http://192.168.1.20:9000 instead of the phone's own localhost.
export const CORE_API_URL: string =
    import.meta.env.VITE_CORE_API_URL ??
    (typeof window !== "undefined"
        ? `${window.location.protocol}//${window.location.hostname}:9000`
        : "http://localhost:9000");
