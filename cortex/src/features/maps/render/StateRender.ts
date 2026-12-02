// MapLibre style types
import type {
    LineLayerSpecification,
    SymbolLayerSpecification,
} from "maplibre-gl";


// State and province GeoJSON source identifier
export const STATE_SOURCE_ID =
    "jarvis-states-provinces";


// State and province GeoJSON source configuration
export const stateSource = {
    type:
        "geojson" as const,

    data:
        "/maps/generated/states-provinces.geojson",

    generateId:
        true,
};


// Natural Earth's Admin-1 set is worldwide and hugely uneven — the US
// has 51 clean states, but many countries (Slovenia, the UK, Malta...)
// are cut down to municipality level, which renders as a county-line
// mesh. Both the borders and the labels are scoped to the US so the
// overlay stays a clean state map.
const US_ONLY_FILTER: LineLayerSpecification["filter"] = [
    "==",
    ["get", "admin"],
    "United States of America",
];


// Build the state and province glow
function buildStateGlowLayer():
    LineLayerSpecification {
    return {
        id:
            "jarvis-state-border-glow",

        type:
            "line",

        source:
            STATE_SOURCE_ID,

        filter:
            US_ONLY_FILTER,

        minzoom:
            3.5,

        maxzoom:
            14,

        layout: {
            "line-cap":
                "round",

            "line-join":
                "round",
        },

        paint: {
            "line-color":
                "rgba(32, 157, 210, 0.4)",

            "line-opacity": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                3.5,
                0,

                4.5,
                0.32,

                7,
                0.5,

                11,
                0.3,

                14,
                0,
            ],

            "line-width": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                3.5,
                1.4,

                7,
                2.2,

                11,
                1.6,

                14,
                0.9,
            ],

            "line-blur":
                1.4,
        },
    };
}


// Build the sharp state and province line
function buildStateCoreLayer():
    LineLayerSpecification {
    return {
        id:
            "jarvis-state-border-core",

        type:
            "line",

        source:
            STATE_SOURCE_ID,

        filter:
            US_ONLY_FILTER,

        minzoom:
            3.5,

        maxzoom:
            14,

        layout: {
            "line-cap":
                "round",

            "line-join":
                "round",
        },

        paint: {
            "line-color":
                "rgba(104, 205, 240, 0.82)",

            "line-opacity": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                3.5,
                0,

                4.5,
                0.5,

                7,
                0.72,

                11,
                0.46,

                14,
                0.16,
            ],

            "line-width": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                3.5,
                0.4,

                7,
                0.75,

                11,
                0.6,

                14,
                0.3,
            ],

            "line-dasharray": [
                2.5,
                2,
            ],
        },
    };
}


// Build the US state-name label layer. Natural Earth Admin-1 covers the
// whole world, so this is scoped to the United States — worldwide
// province names would swamp the wide view. Names sit on each state's
// interior point, uppercase and letter-spaced to read as an atlas
// overlay, and fade out by zoom 9 once the camera is inside one state.
function buildStateLabelLayer():
    SymbolLayerSpecification {
    return {
        id:
            "jarvis-state-label",

        type:
            "symbol",

        source:
            STATE_SOURCE_ID,

        minzoom:
            3.8,

        maxzoom:
            9,

        filter:
            US_ONLY_FILTER,

        layout: {
            "text-field": [
                "coalesce",
                ["get", "name_en"],
                ["get", "name"],
            ],

            "text-font": ["Noto Sans Regular"],

            "text-transform": "uppercase",
            "text-letter-spacing": 0.22,

            "text-size": [
                "interpolate",
                ["linear"],
                ["zoom"],

                4,
                9,

                6,
                11,

                8,
                13,
            ],

            "text-max-width": 8,
            "text-line-height": 1.1,
            "text-padding": 2,

            "text-allow-overlap": false,
            "text-ignore-placement": false,

            "symbol-sort-key": [
                "to-number",
                ["coalesce", ["get", "labelrank"], 5],
            ],
        },

        paint: {
            "text-color": "rgba(126, 200, 224, 0.92)",

            "text-halo-color": "rgba(0, 10, 17, 0.98)",
            "text-halo-width": 1.8,
            "text-halo-blur": 0.7,

            "text-opacity": [
                "interpolate",
                ["linear"],
                ["zoom"],

                3.8,
                0,

                4.6,
                0.88,

                7.5,
                0.88,

                9,
                0,
            ],
        },
    };
}


// Build all state and province border layers
export function buildStateLayers() {
    return {
        layers: [
            buildStateGlowLayer(),
            buildStateCoreLayer(),
        ],
    };
}


// Build the state and province label layers (kept separate so the style
// can place them ahead of settlement labels in collision order)
export function buildStateLabelLayers() {
    return {
        layers: [
            buildStateLabelLayer(),
        ],
    };
}
