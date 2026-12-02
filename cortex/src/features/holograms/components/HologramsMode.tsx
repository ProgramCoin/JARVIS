import { useCallback, useState } from "react";

import { GenerationProgress } from "./GenerationProgress";
import { HologramForm } from "./HologramForm";
import { HologramLibrary } from "./HologramLibrary";
import { HologramViewer } from "./HologramViewer";

import { useHologramLibrary } from "../hooks/useHologramLibrary";
import { deleteHologram } from "../services/hologramsApi";

import type { HologramDetail } from "../types/holograms";

import "../holograms.css";
import { GeneratorPanel } from "./GeneratorPanel";


type HologramsView =
    | { kind: "library" }
    | { kind: "form" }
    | { kind: "progress"; jobId: string; hologramId: string }
    | { kind: "viewer"; hologramId: string };


// Reusable JARVIS holograms interface layer — entry point mounted by
// Home.tsx, mirrors UltronMode.tsx's role for the deep-research feature
export function HologramsMode() {
    const [view, setView] = useState<HologramsView>({ kind: "library" });
    const library = useHologramLibrary();

    const handleHologramCreated = useCallback(
        (hologram: HologramDetail): void => {
            setView({
                kind: "progress",
                jobId: hologram.jobId,
                hologramId: hologram.id,
            });
        },
        [],
    );

    const handleGenerationComplete = useCallback(
        (hologramId: string): void => {
            library.refresh();
            setView({ kind: "viewer", hologramId });
        },
        [library],
    );

    function handleSelectHologram(hologramId: string): void {
        setView({ kind: "viewer", hologramId });
    }

    async function handleDeleteHologram(hologramId: string): Promise<void> {
        await deleteHologram(hologramId);
        library.refresh();
    }

    function handleBackToLibrary(): void {
        library.refresh();
        setView({ kind: "library" });
    }

    return (
        <div
            className={[
                "holograms-mode",
                view.kind === "viewer" ? "holograms-mode--viewer" : "",
            ]
                .filter(Boolean)
                .join(" ")}
        >
            {view.kind === "library" && <GeneratorPanel />}

            {view.kind === "library" && (
                <HologramLibrary
                    holograms={library.holograms}
                    isLoading={library.isLoading}
                    error={library.error}
                    onSelectHologram={handleSelectHologram}
                    onNewHologram={() => setView({ kind: "form" })}
                    onDeleteHologram={handleDeleteHologram}
                />
            )}

            {view.kind === "form" && (
                <HologramForm
                    onCreated={handleHologramCreated}
                    onCancel={handleBackToLibrary}
                />
            )}

            {view.kind === "progress" && (
                <GenerationProgress
                    jobId={view.jobId}
                    hologramId={view.hologramId}
                    onComplete={handleGenerationComplete}
                    onBack={handleBackToLibrary}
                />
            )}

            {view.kind === "viewer" && (
                <div className="holograms-viewer-shell">
                    <button
                        type="button"
                        className="holograms-viewer-shell__back"
                        onClick={handleBackToLibrary}
                    >
                        Back to library
                    </button>

                    {library.holograms.find((item) => item.id === view.hologramId)
                        ?.isPlaceholder && (
                        <p className="holograms-viewer__placeholder" role="status">
                            Generator offline — this is a stand-in shape, not a
                            generated model. Start the generator and create it again.
                        </p>
                    )}

                    <HologramViewer hologramId={view.hologramId} />
                </div>
            )}
        </div>
    );
}
