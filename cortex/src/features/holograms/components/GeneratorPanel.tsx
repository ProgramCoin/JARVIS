import { type FormEvent, useCallback, useEffect, useState } from "react";

import {
    type GeneratorConfig,
    type GeneratorStatus,
    getGeneratorStatus,
    startGeneratorStudio,
    stopGeneratorStudio,
    updateGeneratorConfig,
} from "../services/generatorApi";


// How often the panel re-checks while open, and while a Studio is
// starting/stopping (that takes minutes, so the panel tracks it)
const POLL_MS = 15_000;
const BUSY_POLL_MS = 4_000;

const BUSY_PHASES = new Set(["starting", "launching", "loading", "stopping"]);

type Draft = {
    endpointUrl: string;
    endpointKey: string;
    userId: string;
    accountKey: string;
    studioName: string;
    teamspace: string;
    owner: string;
};


function draftFrom(config: GeneratorConfig): Draft {
    return {
        endpointUrl: config.endpointUrl,
        endpointKey: "",
        userId: config.userId,
        accountKey: "",
        studioName: config.studioName,
        teamspace: config.teamspace,
        owner: config.owner,
    };
}


// The hologram generator's connection, from the Holograms tab: whether
// the Lightning AI endpoint is online, buttons to start/stop the
// Lightning Studio that runs it (via your Lightning API key), and the
// connection settings. Keys are stored by the hologram service and never
// shown again once saved.
export function GeneratorPanel() {
    const [status, setStatus] = useState<GeneratorStatus | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isExpanded, setIsExpanded] = useState(false);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [isSaving, setIsSaving] = useState(false);

    const refresh = useCallback(async (): Promise<void> => {
        try {
            const next = await getGeneratorStatus();
            setStatus(next);
            setError(null);
        } catch (loadError) {
            setError(
                loadError instanceof Error
                    ? loadError.message
                    : "Unable to reach the hologram service.",
            );
        }
    }, []);

    const isBusy = status ? BUSY_PHASES.has(status.operation.phase) : false;

    useEffect(() => {
        const first = window.setTimeout(() => void refresh(), 0);
        const interval = window.setInterval(
            () => void refresh(),
            isBusy ? BUSY_POLL_MS : POLL_MS,
        );

        return () => {
            window.clearTimeout(first);
            window.clearInterval(interval);
        };
    }, [refresh, isBusy]);

    async function handleStart(): Promise<void> {
        try {
            await startGeneratorStudio();
            await refresh();
        } catch (startError) {
            setError(startError instanceof Error ? startError.message : "Unable to start.");
        }
    }

    async function handleStop(): Promise<void> {
        if (!window.confirm("Stop the Lightning Studio? Holograms will use placeholders until it's started again.")) {
            return;
        }

        try {
            await stopGeneratorStudio();
            await refresh();
        } catch (stopError) {
            setError(stopError instanceof Error ? stopError.message : "Unable to stop.");
        }
    }

    async function handleSave(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault();

        if (!draft) {
            return;
        }

        setIsSaving(true);

        try {
            await updateGeneratorConfig(draft);
            await refresh();
            setIsExpanded(false);
            setDraft(null);
        } catch (saveError) {
            setError(saveError instanceof Error ? saveError.message : "Unable to save.");
        } finally {
            setIsSaving(false);
        }
    }

    function openSettings(): void {
        if (status) {
            setDraft(draftFrom(status.config));
        }

        setIsExpanded((open) => !open);
    }

    const online = status?.endpoint.reachable === true;
    const phase = status?.operation.phase ?? "idle";
    const showOperation =
        status && (isBusy || phase === "error" || phase === "stopped" || phase === "ready");

    return (
        <section className="generator-panel" aria-label="Hologram generator">
            <div className="generator-panel__row">
                <span
                    className={[
                        "generator-panel__dot",
                        online ? "generator-panel__dot--online" : "",
                        isBusy ? "generator-panel__dot--busy" : "",
                    ].join(" ")}
                    aria-hidden="true"
                />

                <div className="generator-panel__summary">
                    <strong>
                        {status === null
                            ? "Checking generator…"
                            : online
                                ? "Generator online"
                                : "Generator offline"}
                    </strong>

                    <span>
                        {status === null
                            ? ""
                            : online
                                ? `Lightning AI · ${status.endpoint.latencyMs ?? "?"} ms`
                                : status.endpoint.detail +
                                  " New holograms will be placeholders until it's online."}
                        {status?.studioStatus && ` · Studio: ${status.studioStatus.toLowerCase()}`}
                    </span>
                </div>

                <div className="generator-panel__actions">
                    {status?.canControlStudio && (
                        online || phase === "ready" ? (
                            <button type="button" onClick={() => void handleStop()} disabled={isBusy}>
                                Stop Studio
                            </button>
                        ) : (
                            <button type="button" onClick={() => void handleStart()} disabled={isBusy}>
                                {isBusy ? "Starting…" : "Start Studio"}
                            </button>
                        )
                    )}

                    <button
                        type="button"
                        onClick={openSettings}
                        aria-expanded={isExpanded}
                    >
                        {status?.canControlStudio ? "Settings" : "Connect Lightning"}
                    </button>
                </div>
            </div>

            {showOperation && status.operation.message && (
                <p
                    className={[
                        "generator-panel__operation",
                        phase === "error" ? "generator-panel__operation--error" : "",
                    ].join(" ")}
                >
                    {status.operation.message}
                </p>
            )}

            {status?.studioError && (
                <p className="generator-panel__operation generator-panel__operation--error">
                    {status.studioError}
                </p>
            )}

            {error && (
                <p className="generator-panel__operation generator-panel__operation--error">
                    {error}
                </p>
            )}

            {isExpanded && draft && status && (
                <form className="generator-panel__form" onSubmit={(event) => void handleSave(event)}>
                    <p className="generator-panel__help">
                        Your Lightning <strong>user ID</strong> and <strong>API key</strong> are under
                        lightning.ai → Settings → Keys. The Studio name, teamspace and owner are shown
                        on your Studios page. The endpoint URL is the public address of port 8000 in
                        the Studio (ending in <code>/predict</code>) — make the port public once in the
                        Studio's Ports panel and it stays the same.
                    </p>

                    {(
                        [
                            ["endpointUrl", "Endpoint URL", "https://8000-….cloudspaces.litng.ai/predict", "text"],
                            ["endpointKey", "Endpoint key (optional)", status.config.endpointKeySet ? "Saved — leave blank to keep" : "Only if the endpoint requires one", "password"],
                            ["userId", "Lightning user ID", "", "text"],
                            ["accountKey", "Lightning API key", status.config.accountKeySet ? "Saved — leave blank to keep" : "", "password"],
                            ["studioName", "Studio name", "scratch-studio-devbox", "text"],
                            ["teamspace", "Teamspace", "default-project", "text"],
                            ["owner", "Owner (your username)", "", "text"],
                        ] as const
                    ).map(([field, label, placeholder, type]) => (
                        <label key={field} className="generator-panel__field">
                            <span>{label}</span>
                            <input
                                type={type}
                                value={draft[field]}
                                placeholder={placeholder}
                                autoComplete="off"
                                onChange={(event) =>
                                    setDraft((current) =>
                                        current ? { ...current, [field]: event.target.value } : current,
                                    )
                                }
                            />
                        </label>
                    ))}

                    <div className="generator-panel__form-actions">
                        <button type="button" onClick={() => setIsExpanded(false)}>
                            Cancel
                        </button>
                        <button type="submit" disabled={isSaving}>
                            {isSaving ? "Saving…" : "Save"}
                        </button>
                    </div>
                </form>
            )}
        </section>
    );
}
