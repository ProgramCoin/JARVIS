import type {
    ReactorState,
} from "../reactor";

import "./screen-border.css";


interface ScreenBorderProps {
    state?: ReactorState;
}


/* Animated border surrounding the JARVIS interface */
export function ScreenBorder({
    state = "idle",
}: ScreenBorderProps) {
    return (
        <div
            className={`screen-border screen-border--${state}`}
            aria-hidden="true"
        >
            {/* Static perimeter */}
            <span className="screen-border__frame" />

            {/* Animated perimeter runners */}
            <span className="screen-border__runner screen-border__runner--top" />
            <span className="screen-border__runner screen-border__runner--right" />
            <span className="screen-border__runner screen-border__runner--bottom" />
            <span className="screen-border__runner screen-border__runner--left" />


            {/* Ambient edge illumination */}
            <span className="screen-border__edge-glow" />
        </div>
    );
}