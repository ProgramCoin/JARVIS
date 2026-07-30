// MapLibre style types
import type {
    StyleSpecification,
} from "maplibre-gl";


// Shared OpenFreeMap vector source name
const MAP_SOURCE =
    "jarvis-world";


// JARVIS tactical vector-map style
export const jarvisTacticalStyle:
    StyleSpecification = {
    version:
        8,


    // OpenFreeMap vector data
    sources: {
        [MAP_SOURCE]: {
            type:
                "vector",

            tiles: [
                "https://tiles.openfreemap.org/planet/20260621_080001_pt/{z}/{x}/{y}.pbf",
            ],

            minzoom:
                0,

            maxzoom:
                14,

            attribution:
                "OpenFreeMap © OpenMapTiles Data from © OpenStreetMap contributors",
        },
    },


    layers: [
        // Transparent background
        {
            id:
                "jarvis-background",

            type:
                "background",

            paint: {
                "background-color":
                    "#000000",

                "background-opacity":
                    0,
            },
        },


        /*
         * Diagnostic road glow.
         *
         * This intentionally renders every feature from the
         * transportation source layer without class filters.
         */
        {
            id:
                "jarvis-road-network-glow",

            type:
                "line",

            source:
                MAP_SOURCE,

            "source-layer":
                "transportation",

            minzoom:
                6,

            layout: {
                visibility:
                    "visible",

                "line-cap":
                    "round",

                "line-join":
                    "round",
            },

            paint: {
                "line-color":
                    "rgba(0, 213, 255, 0.45)",

                "line-opacity":
                    0.8,

                "line-blur":
                    3,

                "line-width": [
                    "interpolate",
                    [
                        "linear",
                    ],
                    [
                        "zoom",
                    ],

                    6,
                    2,

                    10,
                    4,

                    14,
                    7,

                    18,
                    11,
                ],
            },
        },


        /*
         * Diagnostic road core.
         *
         * Every road should now appear as a narrow bright line
         * over the softer cyan glow.
         */
        {
            id:
                "jarvis-road-network-core",

            type:
                "line",

            source:
                MAP_SOURCE,

            "source-layer":
                "transportation",

            minzoom:
                6,

            layout: {
                visibility:
                    "visible",

                "line-cap":
                    "round",

                "line-join":
                    "round",
            },

            paint: {
                "line-color":
                    "rgba(187, 249, 255, 0.95)",

                "line-opacity":
                    0.95,

                "line-width": [
                    "interpolate",
                    [
                        "linear",
                    ],
                    [
                        "zoom",
                    ],

                    6,
                    0.7,

                    10,
                    1.2,

                    14,
                    2,

                    18,
                    3.5,
                ],
            },
        },


        // Rivers, streams, and canals
        {
            id:
                "jarvis-waterways",

            type:
                "line",

            source:
                MAP_SOURCE,

            "source-layer":
                "waterway",

            minzoom:
                4,

            layout: {
                visibility:
                    "visible",

                "line-cap":
                    "round",

                "line-join":
                    "round",
            },

            paint: {
                "line-color":
                    "rgba(34, 130, 255, 0.75)",

                "line-opacity":
                    0.8,

                "line-width": [
                    "interpolate",
                    [
                        "linear",
                    ],
                    [
                        "zoom",
                    ],

                    4,
                    0.4,

                    10,
                    1,

                    14,
                    1.8,

                    18,
                    3,
                ],
            },
        },


        // Administrative boundaries
        {
            id:
                "jarvis-boundaries",

            type:
                "line",

            source:
                MAP_SOURCE,

            "source-layer":
                "boundary",

            minzoom:
                0,

            layout: {
                visibility:
                    "visible",

                "line-cap":
                    "round",

                "line-join":
                    "round",
            },

            paint: {
                "line-color":
                    "rgba(61, 205, 235, 0.55)",

                "line-opacity":
                    0.65,

                "line-width": [
                    "interpolate",
                    [
                        "linear",
                    ],
                    [
                        "zoom",
                    ],

                    0,
                    0.4,

                    7,
                    0.7,

                    12,
                    1,

                    18,
                    1.6,
                ],

                "line-dasharray": [
                    3,
                    3,
                ],
            },
        },
    ],
};