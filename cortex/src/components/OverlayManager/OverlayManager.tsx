import type {
    ReactNode,
} from "react";

import "./overlay-manager.css";


/* Overlay positions supported by the interface */
export type OverlayPosition =
    | "left"
    | "right"
    | "center"
    | "background";


/* One contextual JARVIS overlay */
export type JarvisOverlay = {
    id: string;
    position: OverlayPosition;
    content: ReactNode;
    visible?: boolean;
    className?: string;
};


interface OverlayManagerProps {
    overlays: JarvisOverlay[];
}


/* Renders contextual interface layers around the reactor */
export function OverlayManager({
    overlays,
}: OverlayManagerProps) {
    return (
        <div
            className="overlay-manager"
            aria-live="polite"
        >
            {overlays.map((overlay) => {
                const isVisible =
                    overlay.visible !== false;

                const classNames = [
                    "overlay-manager__item",
                    `overlay-manager__item--${overlay.position}`,
                    isVisible
                        ? "overlay-manager__item--visible"
                        : "overlay-manager__item--hidden",
                    overlay.className,
                ]
                    .filter(Boolean)
                    .join(" ");

                return (
                    <section
                        key={overlay.id}
                        className={classNames}
                    >
                        <div className="overlay-manager__surface">
                            {overlay.content}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}