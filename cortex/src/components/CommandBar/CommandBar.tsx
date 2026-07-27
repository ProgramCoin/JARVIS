import { useState } from "react";
import type { SubmitEvent } from "react";

type CommandBarProps = {
    onCommand: (command: string) => Promise<void>;
    disabled?: boolean;
};

export default function CommandBar({
    onCommand,
    disabled = false,
}: CommandBarProps) {
    const [command, setCommand] = useState("");

    async function handleSubmit(
        event: SubmitEvent<HTMLFormElement>,
    ): Promise<void> {
        event.preventDefault();

        const trimmedCommand = command.trim();

        if (!trimmedCommand || disabled) {
            return;
        }

        setCommand("");

        await onCommand(trimmedCommand);
    }

    return (
        <footer className="command-bar">
            <form
                className="command-bar__form"
                onSubmit={handleSubmit}
            >
                <input
                    className="command-bar__input"
                    type="text"
                    value={command}
                    onChange={(event) => setCommand(event.target.value)}
                    placeholder={
                        disabled
                            ? "JARVIS is processing..."
                            : "Speak or type a command..."
                    }
                    aria-label="JARVIS command"
                    autoComplete="off"
                    disabled={disabled}
                />

                <button
                    className="command-bar__button"
                    type="submit"
                    disabled={disabled}
                >
                    {disabled ? "Processing" : "Execute"}
                </button>
            </form>
        </footer>
    );
}