// Playback control icons as SVG paths (Material Symbols' well-tested
// play/pause/skip glyphs) rather than Unicode media symbols — Unicode
// glyphs like ⏸/▶ render with inconsistent, font-dependent visual
// weight and are not reliably centered within their character cell,
// which is exactly what made the pause icon look off-center inside its
// circular button. An SVG in a square viewBox centers precisely
// regardless of font/platform.

interface IconProps {
    size?: number;
}


export function PlayIcon({ size = 16 }: IconProps) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
        >
            <path d="M8 5v14l11-7z" />
        </svg>
    );
}


export function PauseIcon({ size = 16 }: IconProps) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
        >
            <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
        </svg>
    );
}


export function SkipPreviousIcon({ size = 16 }: IconProps) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
        >
            <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
        </svg>
    );
}


export function SkipNextIcon({ size = 16 }: IconProps) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
        >
            <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
        </svg>
    );
}
