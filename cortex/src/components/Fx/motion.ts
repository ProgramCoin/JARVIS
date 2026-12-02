// Shared motion helpers for the interface effects.

// Fired on window each time the dashboard panels re-assemble (wake,
// closing a feature) so text effects can replay in step with the panels
export const ASSEMBLE_EVENT = "jarvis:assemble";


export function prefersReducedMotion(): boolean {
    return (
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
}
