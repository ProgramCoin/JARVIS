import { useState } from "react";
import type { MouseEvent } from "react";

import type { HologramSummary } from "../types/holograms";


interface HologramCardProps {
    hologram: HologramSummary;
    onSelect: () => void;
    onDelete: () => Promise<void>;
}


function formatDate(iso: string): string {
    const date = new Date(iso);

    if (Number.isNaN(date.getTime())) {
        return "Unknown";
    }

    return date.toLocaleDateString([], {
        month: "short",
        day: "numeric",
    });
}


// One hologram card in the library grid. A plain div (not a button)
// since it hosts its own nested delete button — a <button> cannot
// contain interactive content — with role/tabIndex/onKeyDown
// reproducing native button semantics for the card's own click target.
export function HologramCard({ hologram, onSelect, onDelete }: HologramCardProps) {
    const [isDeleting, setIsDeleting] = useState(false);

    const isReady = hologram.status === "ready";

    function handleSelect(): void {
        if (isReady && !isDeleting) {
            onSelect();
        }
    }

    async function handleDeleteClick(
        event: MouseEvent<HTMLButtonElement>,
    ): Promise<void> {
        event.stopPropagation();

        if (isDeleting) {
            return;
        }

        const confirmed = window.confirm(
            `Delete "${hologram.description}"? This removes its generated model permanently.`,
        );

        if (!confirmed) {
            return;
        }

        setIsDeleting(true);

        try {
            await onDelete();
        } catch (error) {
            console.error("Unable to delete hologram:", error);
            window.alert("Unable to delete this hologram. Please try again.");
            setIsDeleting(false);
        }
    }

    return (
        <div
            className={[
                "holograms-card",
                `holograms-card--${hologram.status}`,
                isDeleting ? "holograms-card--deleting" : "",
            ].join(" ")}
            role="button"
            tabIndex={isReady ? 0 : -1}
            aria-disabled={!isReady}
            onClick={handleSelect}
            onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    handleSelect();
                }
            }}
        >
            <button
                type="button"
                className="holograms-card__delete"
                onClick={handleDeleteClick}
                disabled={isDeleting}
                aria-label={`Delete ${hologram.description}`}
                title="Delete this hologram"
            >
                {isDeleting ? "…" : "×"}
            </button>

            <span
                className={`holograms-card__status holograms-card__status--${hologram.status}`}
            >
                {hologram.status}
            </span>

            {hologram.isPlaceholder && (
                <span
                    className="holograms-card__placeholder"
                    title="The generator was offline, so a stand-in shape was used. Generate it again once the generator is online."
                >
                    Placeholder
                </span>
            )}

            <p className="holograms-card__description">{hologram.description}</p>

            <div className="holograms-card__footer">
                <span>{formatDate(hologram.createdAt)}</span>
            </div>
        </div>
    );
}
