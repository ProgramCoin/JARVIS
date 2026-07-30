// MapLibre style types
import type {
    LineLayerSpecification,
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

        minzoom:
            4,

        maxzoom:
            13,

        layout: {
            "line-cap":
                "round",

            "line-join":
                "round",
        },

        paint: {
            "line-color":
                "rgba(32, 157, 210, 0.32)",

            "line-opacity": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                4,
                0,

                5,
                0.22,

                7,
                0.38,

                10,
                0.24,

                13,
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

                4,
                1.2,

                7,
                1.8,

                10,
                1.4,

                13,
                0.8,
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

        minzoom:
            4,

        maxzoom:
            13,

        layout: {
            "line-cap":
                "round",

            "line-join":
                "round",
        },

        paint: {
            "line-color":
                "rgba(76, 181, 224, 0.66)",

            "line-opacity": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                4,
                0,

                5,
                0.3,

                7,
                0.52,

                10,
                0.34,

                13,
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

                4,
                0.25,

                7,
                0.5,

                10,
                0.4,

                13,
                0.2,
            ],

            "line-dasharray": [
                3,
                2,
            ],
        },
    };
}


// Build all state and province layers
export function buildStateLayers() {
    return {
        layers: [
            buildStateGlowLayer(),
            buildStateCoreLayer(),
        ],
    };
}