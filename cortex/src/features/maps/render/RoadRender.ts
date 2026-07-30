// MapLibre style types
import type {
    LayerSpecification,
    LineLayerSpecification,
} from "maplibre-gl";


// Road rendering result
export interface RoadRenderResult {
    layers: LineLayerSpecification[];
}


// Road importance level
type RoadTier =
    | "major"
    | "medium"
    | "minor";


// Read the source-layer name safely
function getSourceLayer(
    layer: LineLayerSpecification,
) {
    return (
        layer["source-layer"]
            ?.toLowerCase() ?? ""
    );
}


// Determine whether a layer contains road geometry
export function isRoadLayer(
    layer: LayerSpecification,
): layer is LineLayerSpecification {
    if (layer.type !== "line") {
        return false;
    }


    const layerId =
        layer.id.toLowerCase();

    const sourceLayer =
        getSourceLayer(layer);


    return (
        sourceLayer === "transportation" ||
        [
            "road",
            "street",
            "highway",
            "motorway",
            "trunk",
            "primary",
            "secondary",
            "tertiary",
            "residential",
            "service",
            "transportation",
            "bridge",
            "tunnel",
        ].some((keyword) =>
            layerId.includes(keyword),
        )
    );
}


// Determine the road hierarchy
function getRoadTier(
    layer: LineLayerSpecification,
): RoadTier {
    const layerId =
        layer.id.toLowerCase();


    if (
        [
            "motorway",
            "trunk",
            "primary",
            "highway",
        ].some((keyword) =>
            layerId.includes(keyword),
        )
    ) {
        return "major";
    }


    if (
        [
            "secondary",
            "tertiary",
        ].some((keyword) =>
            layerId.includes(keyword),
        )
    ) {
        return "medium";
    }


    return "minor";
}


// Set the earliest zoom for each road tier
function getRoadMinZoom(
    tier: RoadTier,
) {
    switch (tier) {
        case "major":
            return 4;

        case "medium":
            return 8;

        case "minor":
            return 12;
    }
}


// Build tactical road layers
export function buildRoadLayers(
    layer: LayerSpecification,
): RoadRenderResult {
    // Stop if this is not a road line layer
    if (!isRoadLayer(layer)) {
        return {
            layers:
                [],
        };
    }


    /*
     * TypeScript now knows that layer is a
     * LineLayerSpecification after the type guard.
     */
    const lineLayer =
        layer;


    const tier =
        getRoadTier(lineLayer);

    const majorRoad =
        tier === "major";

    const mediumRoad =
        tier === "medium";

    const minzoom =
        getRoadMinZoom(tier);


    /*
     * Shared layout for every road rendering layer.
     *
     * Declaring the correct MapLibre layout type prevents
     * errors on line-cap and line-join.
     */
    const baseLayout:
        LineLayerSpecification["layout"] = {
        ...lineLayer.layout,

        visibility:
            "visible",

        "line-cap":
            "round",

        "line-join":
            "round",
    };


    // Dark shell around the route
    const tunnelEdge:
        LineLayerSpecification = {
        ...lineLayer,

        id:
            `${lineLayer.id}-jarvis-tunnel-edge`,

        minzoom,

        maxzoom:
            24,

        layout:
            baseLayout,

        paint: {
            "line-color":
                "rgba(0, 24, 36, 0.94)",

            "line-opacity": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                3,
                majorRoad
                    ? 0.22
                    : 0,

                5,
                majorRoad
                    ? 0.34
                    : 0,

                7,
                majorRoad
                    ? 0.5
                    : mediumRoad
                        ? 0.12
                        : 0,

                10,
                majorRoad
                    ? 0.72
                    : mediumRoad
                        ? 0.4
                        : 0,

                13,
                majorRoad
                    ? 0.9
                    : mediumRoad
                        ? 0.68
                        : 0.22,
            ],

            "line-width": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                3,
                majorRoad
                    ? 1.4
                    : 0,

                6,
                majorRoad
                    ? 2.4
                    : mediumRoad
                        ? 0.9
                        : 0,

                10,
                majorRoad
                    ? 4.6
                    : mediumRoad
                        ? 2.4
                        : 0.8,

                14,
                majorRoad
                    ? 8
                    : mediumRoad
                        ? 4.5
                        : 2.2,

                18,
                majorRoad
                    ? 14
                    : mediumRoad
                        ? 8
                        : 4.8,
            ],
        },
    };


    // Cyan bloom around the route
    const outerGlow:
        LineLayerSpecification = {
        ...lineLayer,

        id:
            `${lineLayer.id}-jarvis-outer-glow`,

        minzoom,

        maxzoom:
            24,

        layout:
            baseLayout,

        paint: {
            "line-color":
                majorRoad
                    ? "rgba(31, 224, 255, 0.72)"
                    : mediumRoad
                        ? "rgba(34, 187, 224, 0.46)"
                        : "rgba(25, 132, 170, 0.22)",

            "line-opacity": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                3,
                majorRoad
                    ? 0.12
                    : 0,

                5,
                majorRoad
                    ? 0.2
                    : 0,

                7,
                majorRoad
                    ? 0.34
                    : mediumRoad
                        ? 0.08
                        : 0,

                10,
                majorRoad
                    ? 0.52
                    : mediumRoad
                        ? 0.28
                        : 0,

                13,
                majorRoad
                    ? 0.68
                    : mediumRoad
                        ? 0.46
                        : 0.12,
            ],

            "line-blur":
                majorRoad
                    ? 2.8
                    : mediumRoad
                        ? 1.8
                        : 1,

            "line-width": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                3,
                majorRoad
                    ? 1.1
                    : 0,

                6,
                majorRoad
                    ? 2
                    : mediumRoad
                        ? 0.7
                        : 0,

                10,
                majorRoad
                    ? 4
                    : mediumRoad
                        ? 2
                        : 0.6,

                14,
                majorRoad
                    ? 7
                    : mediumRoad
                        ? 3.8
                        : 1.8,

                18,
                majorRoad
                    ? 12
                    : mediumRoad
                        ? 6.5
                        : 3.8,
            ],
        },
    };


    // Main illuminated route body
    const innerConduit:
        LineLayerSpecification = {
        ...lineLayer,

        id:
            `${lineLayer.id}-jarvis-inner-conduit`,

        minzoom,

        maxzoom:
            24,

        layout:
            baseLayout,

        paint: {
            "line-color":
                majorRoad
                    ? "rgba(164, 245, 255, 0.96)"
                    : mediumRoad
                        ? "rgba(62, 215, 242, 0.78)"
                        : "rgba(41, 157, 193, 0.42)",

            "line-opacity": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                3,
                majorRoad
                    ? 0.28
                    : 0,

                5,
                majorRoad
                    ? 0.42
                    : 0,

                7,
                majorRoad
                    ? 0.62
                    : mediumRoad
                        ? 0.18
                        : 0,

                10,
                majorRoad
                    ? 0.82
                    : mediumRoad
                        ? 0.48
                        : 0,

                13,
                majorRoad
                    ? 0.94
                    : mediumRoad
                        ? 0.72
                        : 0.28,

                16,
                majorRoad
                    ? 0.98
                    : mediumRoad
                        ? 0.82
                        : 0.48,
            ],

            "line-width": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                3,
                majorRoad
                    ? 0.45
                    : 0,

                6,
                majorRoad
                    ? 0.75
                    : mediumRoad
                        ? 0.24
                        : 0,

                10,
                majorRoad
                    ? 1.35
                    : mediumRoad
                        ? 0.7
                        : 0.2,

                14,
                majorRoad
                    ? 2.5
                    : mediumRoad
                        ? 1.45
                        : 0.7,

                18,
                majorRoad
                    ? 4.6
                    : mediumRoad
                        ? 2.8
                        : 1.5,
            ],
        },
    };


    // Narrow white core for major routes
    if (majorRoad) {
        const energyCore:
            LineLayerSpecification = {
            ...lineLayer,

            id:
                `${lineLayer.id}-jarvis-energy-core`,

            minzoom,

            maxzoom:
                24,

            layout:
                baseLayout,

            paint: {
                "line-color":
                    "rgba(237, 254, 255, 0.98)",

                "line-opacity":
                    0.9,

                "line-width": [
                    "interpolate",
                    [
                        "linear",
                    ],
                    [
                        "zoom",
                    ],

                    3,
                    0.12,

                    6,
                    0.2,

                    10,
                    0.4,

                    14,
                    0.78,

                    18,
                    1.35,
                ],
            },
        };


        return {
            layers: [
                tunnelEdge,
                outerGlow,
                innerConduit,
                energyCore,
            ],
        };
    }


    return {
        layers: [
            tunnelEdge,
            outerGlow,
            innerConduit,
        ],
    };
}