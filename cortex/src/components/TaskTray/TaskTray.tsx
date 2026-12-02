import { useEffect, useRef, useState } from "react";

import type { BackgroundTask } from "../CoreEvents/coreEvents";

import "./task-tray.css";


// Status-bar indicator for background work (research, holograms). Hidden
// when nothing is running; otherwise a pill with the count that opens a
// list of tasks with their progress. Clicking a task opens it.
export function TaskTray({
    tasks,
    onOpenTask,
}: {
    tasks: BackgroundTask[];
    onOpenTask: (task: BackgroundTask) => void;
}) {
    const [isOpen, setIsOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement | null>(null);

    // Close when clicking anywhere else
    useEffect(() => {
        if (!isOpen) {
            return;
        }

        function handlePointerDown(event: PointerEvent): void {
            if (!rootRef.current?.contains(event.target as Node)) {
                setIsOpen(false);
            }
        }

        window.addEventListener("pointerdown", handlePointerDown);
        return () => window.removeEventListener("pointerdown", handlePointerDown);
    }, [isOpen]);

    if (tasks.length === 0) {
        return null;
    }

    const needsAttention = tasks.some((task) => task.awaitingReview);

    return (
        <div className="task-tray" ref={rootRef}>
            <button
                type="button"
                className={[
                    "task-tray__pill",
                    needsAttention ? "task-tray__pill--attention" : "",
                ].join(" ")}
                onClick={() => setIsOpen((open) => !open)}
                aria-expanded={isOpen}
                aria-haspopup="true"
                title="Background tasks"
            >
                <span className="task-tray__spinner" aria-hidden="true" />
                {tasks.length} task{tasks.length === 1 ? "" : "s"}
            </button>

            {isOpen && (
                <div className="task-tray__panel" role="menu">
                    {tasks.map((task) => (
                        <button
                            key={task.id}
                            type="button"
                            role="menuitem"
                            className="task-tray__item"
                            onClick={() => {
                                setIsOpen(false);
                                onOpenTask(task);
                            }}
                        >
                            <span className="task-tray__label">{task.label}</span>
                            <span className="task-tray__title">{task.title}</span>

                            {task.progress !== null ? (
                                <span className="task-tray__bar" aria-hidden="true">
                                    <span style={{ width: `${task.progress}%` }} />
                                </span>
                            ) : (
                                <span className="task-tray__bar task-tray__bar--indeterminate" aria-hidden="true">
                                    <span />
                                </span>
                            )}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
