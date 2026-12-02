// Bottom-nav glyphs as inline SVG (Material Symbols' well-tested outline
// paths), matching the same hand-rolled-icon pattern already used by
// SpotifyWidget/icons.tsx rather than adding an icon-library dependency.

interface IconProps {
    size?: number;
}


export function ChatIcon({ size = 22 }: IconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M20,2H4C2.9,2,2,2.9,2,4v18l4-4h14c1.1,0,2-0.9,2-2V4C22,2.9,21.1,2,20,2z M20,14H5.2L4,15.2V4h16V14z" />
        </svg>
    );
}


export function SystemIcon({ size = 22 }: IconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M5,9.2h3V19H5V9.2z M10.6,5h2.8v14h-2.8V5z M16.2,13h2.8v6h-2.8V13z" />
        </svg>
    );
}


export function FilesIcon({ size = 22 }: IconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M10,4H4C2.9,4,2,4.9,2,6v12c0,1.1,0.9,2,2,2h16c1.1,0,2-0.9,2-2V8c0-1.1-0.9-2-2-2h-8L10,4z" />
        </svg>
    );
}


export function HomeIcon({ size = 26 }: IconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M10,20v-6h4v6h5v-8h3L12,3L2,12h3v8H10z" />
        </svg>
    );
}


export function MapsIcon({ size = 22 }: IconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12,2C8.1,2,5,5.1,5,9c0,5.2,7,13,7,13s7-7.8,7-13C19,5.1,15.9,2,12,2z M12,11.5c-1.4,0-2.5-1.1-2.5-2.5S10.6,6.5,12,6.5S14.5,7.6,14.5,9S13.4,11.5,12,11.5z" />
        </svg>
    );
}


export function MediaIcon({ size = 22 }: IconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12,2C6.5,2,2,6.5,2,12s4.5,10,10,10s10-4.5,10-10S17.5,2,12,2z M10,16.5v-9l6,4.5L10,16.5z" />
        </svg>
    );
}


export function HologramsIcon({ size = 22 }: IconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12,2L20,7v10l-8,5l-8-5V7L12,2z M12,4.3L6,8v8l6,3.7l6-3.7V8L12,4.3z M12,9.5c1.4,0,2.5,1.1,2.5,2.5s-1.1,2.5-2.5,2.5s-2.5-1.1-2.5-2.5S10.6,9.5,12,9.5z" />
        </svg>
    );
}
