import type { VoiceCaption } from "../../hooks/useVoiceControl";

import "./voice-captions.css";


// Longest stretch of a reply shown at once — captions follow the most
// recent words rather than growing into a paragraph
const MAX_CAPTION_CHARS = 220;


function tail(text: string): string {
    if (text.length <= MAX_CAPTION_CHARS) {
        return text;
    }

    const cut = text.slice(-MAX_CAPTION_CHARS);
    const firstSpace = cut.indexOf(" ");

    return `…${firstSpace > 0 ? cut.slice(firstSpace + 1) : cut}`;
}


// Live captions under the core: your words as you speak them, then
// JARVIS's reply as it streams in. Fades away a few seconds after the
// exchange ends (useVoiceControl clears the caption).
export function VoiceCaptions({ caption }: { caption: VoiceCaption | null }) {
    return (
        <div
            className={[
                "voice-captions",
                caption ? "voice-captions--visible" : "",
            ].join(" ")}
            aria-live="polite"
        >
            {caption && (
                <p
                    key={caption.speaker}
                    className={`voice-captions__line voice-captions__line--${caption.speaker}`}
                >
                    <span className="voice-captions__speaker">
                        {caption.speaker === "user" ? "You" : "JARVIS"}
                    </span>

                    <span className="voice-captions__text">
                        {tail(caption.text)}
                    </span>
                </p>
            )}
        </div>
    );
}
