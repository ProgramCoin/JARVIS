import { type ChangeEvent, useRef, useState } from "react";

import { addLink, uploadDocument } from "../services/ultronApi";


// "Add document" (PDF / text / Markdown / HTML upload) and "Add link"
// for a profile. The new source is read, cited and folded into the
// subtopic it fits best; onAdded reloads the profile to show it.
export function AddSourceControls({
    profileId,
    onAdded,
}: {
    profileId: string;
    onAdded: (message: string) => void;
}) {
    const fileRef = useRef<HTMLInputElement | null>(null);
    const [isWorking, setIsWorking] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function run(task: () => ReturnType<typeof uploadDocument>): Promise<void> {
        setIsWorking(true);
        setError(null);

        try {
            const result = await task();

            onAdded(
                result.subtopic
                    ? `Added "${result.title}" as source ${result.number} — folded into "${result.subtopic}".`
                    : `Added "${result.title}" as source ${result.number}.`,
            );
        } catch (addError) {
            setError(addError instanceof Error ? addError.message : "Couldn't add that.");
        } finally {
            setIsWorking(false);
        }
    }

    function handleFile(event: ChangeEvent<HTMLInputElement>): void {
        const file = event.target.files?.[0];
        event.target.value = "";

        if (file) {
            void run(() => uploadDocument(profileId, file));
        }
    }

    function handleLink(): void {
        const url = window.prompt("Link to add to this research (https://…)");

        if (url?.trim()) {
            void run(() => addLink(profileId, url.trim()));
        }
    }

    return (
        <div className="ultron-detail__export">
            <input
                ref={fileRef}
                type="file"
                accept=".pdf,.txt,.md,.markdown,.html,.htm,.csv"
                hidden
                onChange={handleFile}
            />

            <button
                type="button"
                className="ultron-detail__resume"
                onClick={() => fileRef.current?.click()}
                disabled={isWorking}
                title="Upload a PDF, text, Markdown or HTML file"
            >
                {isWorking ? "Reading…" : "Add document"}
            </button>

            <button
                type="button"
                className="ultron-detail__resume"
                onClick={handleLink}
                disabled={isWorking}
                title="Add a web page to this research"
            >
                Add link
            </button>

            {error && <span className="ultron-detail__add-error">{error}</span>}
        </div>
    );
}
