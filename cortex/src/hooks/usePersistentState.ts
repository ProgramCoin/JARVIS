import { useCallback, useState } from "react";


const PREFIX = "jarvis.";


function read<T>(key: string, fallback: T): T {
    try {
        const raw = window.localStorage.getItem(PREFIX + key);
        return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
        return fallback;
    }
}


// useState that's remembered in this browser between sessions (the last
// tab, window positions, quiz progress…). Storage can be unavailable
// (private windows, blocked site data) — it then just behaves like
// useState. Changing `key` loads that key's saved value.
export function usePersistentState<T>(
    key: string,
    fallback: T,
): [T, (value: T | ((current: T) => T)) => void] {
    const [state, setState] = useState<{ key: string; value: T }>(() => ({
        key,
        value: read(key, fallback),
    }));

    // Re-read when the key changes (e.g. a different profile opened)
    if (state.key !== key) {
        setState({ key, value: read(key, fallback) });
    }

    const update = useCallback(
        (value: T | ((current: T) => T)) => {
            setState((current) => {
                const next =
                    typeof value === "function"
                        ? (value as (current: T) => T)(current.value)
                        : value;

                try {
                    window.localStorage.setItem(PREFIX + key, JSON.stringify(next));
                } catch {
                    // Not persisted — still works for this session
                }

                return { key, value: next };
            });
        },
        [key],
    );

    return [state.key === key ? state.value : read(key, fallback), update];
}
