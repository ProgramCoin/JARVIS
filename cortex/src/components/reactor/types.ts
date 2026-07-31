/* All supported visual states for the JARVIS reactor */
export type ReactorState =
    | "idle"
    | "listening"
    | "thinking"
    | "executing"
    | "speaking"
    | "success"
    | "warning"
    | "error"
    | "offline";