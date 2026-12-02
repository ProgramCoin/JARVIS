import type { ReactElement } from "react";

import {
    ChatIcon,
    FilesIcon,
    HologramsIcon,
    HomeIcon,
    MapsIcon,
    MediaIcon,
    SystemIcon,
} from "./icons";

import ultronLogo from "../../assets/Ultron.png";
import jarvisLogo from "../../assets/Jarvis.png";

import "./bottom-nav.css";


export type NavKey =
    | "chat"
    | "system"
    | "files"
    | "home"
    | "maps"
    | "holograms"
    | "media";


interface BottomNavProps {
    activeNav: NavKey;
    onNavigate: (nav: NavKey) => void;

    // Clicking Home from Jarvis mode opens Ultron instead of just
    // re-confirming "home" — matches the logo already teased on hover
    onOpenUltron: () => void;

    // True while Ultron is the active feature — themes the bar silver
    // to match Ultron's own page (see bottom-nav.css's
    // [data-ultron-active] rules)
    isUltronActive: boolean;
}


interface NavItem {
    key: NavKey;
    label: string;
    icon: (props: { size?: number }) => ReactElement;
    // Placeholder items render dimmed and accept no click — Files/Media
    // have no feature behind them yet
    isPlaceholder?: boolean;
}


// Three items either side of the elevated Home button.
const NAV_ITEMS: NavItem[] = [
    { key: "chat", label: "Chat", icon: ChatIcon },
    { key: "system", label: "System", icon: SystemIcon },
    { key: "files", label: "Files", icon: FilesIcon, isPlaceholder: true },
    { key: "home", label: "Home", icon: HomeIcon },
    { key: "maps", label: "Maps", icon: MapsIcon },
    { key: "holograms", label: "Holograms", icon: HologramsIcon },
    { key: "media", label: "Media", icon: MediaIcon, isPlaceholder: true },
];


/* Persistent bottom navigation bar — Home sits elevated/enlarged at
   center, matching the reference layout */
export function BottomNav({ activeNav, onNavigate, onOpenUltron, isUltronActive }: BottomNavProps) {
    return (
        <nav
            className="bottom-nav"
            aria-label="JARVIS navigation"
            data-ultron-active={isUltronActive}
        >
            {NAV_ITEMS.map(({ key, label, icon: Icon, isPlaceholder }) => (
                <button
                    key={key}
                    type="button"
                    className={[
                        "bottom-nav__item",
                        key === "home" ? "bottom-nav__item--home" : "",
                        activeNav === key ? "bottom-nav__item--active" : "",
                        isPlaceholder ? "bottom-nav__item--placeholder" : "",
                    ].filter(Boolean).join(" ")}
                    onClick={
                        isPlaceholder
                            ? undefined
                            : key === "home" && !isUltronActive
                                ? onOpenUltron
                                : () => onNavigate(key)
                    }
                    disabled={isPlaceholder}
                    title={isPlaceholder ? "Coming soon" : label}
                    aria-current={activeNav === key ? "page" : undefined}
                    aria-label={label}
                >
                    <span
                        className={[
                            "bottom-nav__icon",
                            key === "home" ? "bottom-nav__icon--home" : "",
                        ].filter(Boolean).join(" ")}
                    >
                        {key === "home" ? (
                            <>
                                {/* Default — always the resting state */}
                                <span className="bottom-nav__icon-layer bottom-nav__icon-layer--default">
                                    <Icon size={26} />
                                </span>

                                {/* Hovering/focusing Home from Jarvis mode
                                    teases Ultron; from the Ultron page it
                                    teases Jarvis's own core instead — see
                                    bottom-nav.css's [data-ultron-active]
                                    scoped hover rules */}
                                <span
                                    className="bottom-nav__icon-layer bottom-nav__icon-layer--ultron"
                                    aria-hidden="true"
                                >
                                    <img src={ultronLogo} alt="" />
                                </span>

                                <span
                                    className="bottom-nav__icon-layer bottom-nav__icon-layer--jarvis-core"
                                    aria-hidden="true"
                                >
                                    <img src={jarvisLogo} alt="" />
                                </span>
                            </>
                        ) : (
                            <Icon size={22} />
                        )}
                    </span>
                    <span className="bottom-nav__label">{label.toUpperCase()}</span>
                </button>
            ))}
        </nav>
    );
}
