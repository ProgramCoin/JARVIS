import { HologramCard } from "./HologramCard";

import type { HologramSummary } from "../types/holograms";


interface HologramLibraryProps {
    holograms: HologramSummary[];
    isLoading: boolean;
    error: string | null;
    onSelectHologram: (hologramId: string) => void;
    onNewHologram: () => void;
    onDeleteHologram: (hologramId: string) => Promise<void>;
}


// Grid of generated (and in-progress) holograms
export function HologramLibrary({
    holograms,
    isLoading,
    error,
    onSelectHologram,
    onNewHologram,
    onDeleteHologram,
}: HologramLibraryProps) {
    return (
        <div className="holograms-library">
            <div className="holograms-library__header">
                <div>
                    <h2>Holograms</h2>
                    <p>Describe anything and see it rendered in 3D</p>
                </div>

                <button
                    type="button"
                    className="holograms-library__new"
                    onClick={onNewHologram}
                >
                    New hologram
                </button>
            </div>

            {isLoading && (
                <p className="holograms-library__message">
                    Loading holograms...
                </p>
            )}

            {error && (
                <p className="holograms-library__message holograms-library__message--error">
                    {error}
                </p>
            )}

            {!isLoading && !error && holograms.length === 0 && (
                <div className="holograms-library__empty">
                    <p>No holograms yet.</p>
                    <p>Describe something to see it visualized in 3D.</p>
                </div>
            )}

            {!isLoading && holograms.length > 0 && (
                <div className="holograms-library__grid">
                    {holograms.map((hologram) => (
                        <HologramCard
                            key={hologram.id}
                            hologram={hologram}
                            onSelect={() => onSelectHologram(hologram.id)}
                            onDelete={() => onDeleteHologram(hologram.id)}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
