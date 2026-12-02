import { useState } from "react";
import type { FormEvent } from "react";

import { createHologram } from "../services/hologramsApi";
import type { HologramDetail } from "../types/holograms";


interface HologramFormProps {
    onCreated: (hologram: HologramDetail) => void;
    onCancel: () => void;
}


// Form to describe a new hologram — a single free-text description is
// all that's needed; JARVIS's own LLM sharpens it into an image-
// generation prompt server-side (see core/holograms/service.py)
export function HologramForm({ onCreated, onCancel }: HologramFormProps) {
    const [description, setDescription] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(
        event: FormEvent<HTMLFormElement>,
    ): Promise<void> {
        event.preventDefault();

        const trimmed = description.trim();

        if (!trimmed || isSubmitting) {
            return;
        }

        setIsSubmitting(true);
        setError(null);

        try {
            const hologram = await createHologram({ description: trimmed });
            onCreated(hologram);
        } catch (err) {
            console.error("Unable to generate hologram:", err);

            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to start generation.",
            );

            setIsSubmitting(false);
        }
    }

    return (
        <div className="holograms-form">
            <div className="holograms-form__header">
                <h2>New hologram</h2>

                <button
                    type="button"
                    className="holograms-form__cancel"
                    onClick={onCancel}
                >
                    Cancel
                </button>
            </div>

            <form className="holograms-form__body" onSubmit={handleSubmit}>
                <label className="holograms-form__field">
                    <span>Describe the object or prototype</span>
                    <textarea
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        placeholder="e.g. A compact quadcopter drone with folding carbon-fiber arms and a gimbal-mounted camera"
                        maxLength={500}
                        rows={4}
                        disabled={isSubmitting}
                        autoFocus
                    />
                </label>

                {error && <p className="holograms-form__error">{error}</p>}

                <button
                    type="submit"
                    className="holograms-form__submit"
                    disabled={isSubmitting || !description.trim()}
                >
                    {isSubmitting ? "Starting generation..." : "Generate hologram"}
                </button>
            </form>
        </div>
    );
}
