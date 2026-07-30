// MapLibre style types
import type {
    FillLayerSpecification,
    LineLayerSpecification,
} from "maplibre-gl";


// Country GeoJSON source identifier
export const COUNTRY_SOURCE_ID =
    "jarvis-countries";


// Country GeoJSON source configuration
export const countrySource = {
    type:
        "geojson" as const,

    data:
        "/maps/generated/countries.geojson",

    generateId:
        true,
};


// Build the subtle country surface layer
function buildCountryFillLayer():
    FillLayerSpecification {
    return {
        id:
            "jarvis-country-fill",

        type:
            "fill",

        source:
            COUNTRY_SOURCE_ID,

        minzoom:
            0,

        maxzoom:
            24,

        paint: {
            "fill-color":
                "rgba(8, 28, 38, 0.18)",

            "fill-opacity": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                0,
                0.42,

                4,
                0.28,

                7,
                0.12,

                10,
                0.04,
            ],
        },
    };
}


// Build the broad country-border glow
function buildCountryGlowLayer():
    LineLayerSpecification {
    return {
        id:
            "jarvis-country-border-glow",

        type:
            "line",

        source:
            COUNTRY_SOURCE_ID,

        minzoom:
            0,

        maxzoom:
            24,

        layout: {
            "line-cap":
                "round",

            "line-join":
                "round",
        },

        paint: {
            "line-color":
                "rgba(39, 191, 255, 0.42)",

            "line-opacity": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                0,
                0.52,

                4,
                0.46,

                7,
                0.32,

                10,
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

                0,
                2.8,

                4,
                3.4,

                7,
                3,

                10,
                2,
            ],

            "line-blur": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                0,
                2.4,

                5,
                2,

                10,
                1.2,
            ],
        },
    };
}


// Build the sharp country-border core
function buildCountryCoreLayer():
    LineLayerSpecification {
    return {
        id:
            "jarvis-country-border-core",

        type:
            "line",

        source:
            COUNTRY_SOURCE_ID,

        minzoom:
            0,

        maxzoom:
            24,

        layout: {
            "line-cap":
                "round",

            "line-join":
                "round",
        },

        paint: {
            "line-color":
                "rgba(96, 218, 255, 0.92)",

            "line-opacity": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                0,
                0.78,

                4,
                0.72,

                7,
                0.52,

                10,
                0.26,
            ],

            "line-width": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                0,
                0.7,

                4,
                0.9,

                7,
                0.8,

                10,
                0.55,
            ],
        },
    };
}


// Build all country rendering layers
export function buildCountryLayers() {
    return {
        baseLayers: [
            buildCountryFillLayer(),
        ],

        overlayLayers: [
            buildCountryGlowLayer(),
            buildCountryCoreLayer(),
        ],
    };
}