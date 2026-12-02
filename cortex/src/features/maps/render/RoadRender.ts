// MapLibre style types
import type {
    ExpressionSpecification,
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


// Set the earliest zoom for each road tier. Held back two zoom levels
// past where the geometry could first appear, so the wide continental
// view stays a clean country / state picture and the road web only
// builds in as the camera drops toward regional range.
function getRoadMinZoom(
    tier: RoadTier,
) {
    switch (tier) {
        case "major":
            return 6;

        case "medium":
            return 10;

        case "minor":
            return 12;
    }
}


// A single [zoom, value] stop in a curve
type ZoomStop = [number, number];


// Zero-based index for each tier, so the settled-opacity tables below
// can be plain arrays
function getRoadTierIndex(
    tier: RoadTier,
) {
    switch (tier) {
        case "major":
            return 0;

        case "medium":
            return 1;

        case "minor":
            return 2;
    }
}


// Linear-sample a value from an ascending stop list, clamping past
// either end
function sampleStops(
    stops: ZoomStop[],
    zoom: number,
): number {
    const first = stops[0];
    const last = stops[stops.length - 1];

    if (zoom <= first[0]) {
        return first[1];
    }

    if (zoom >= last[0]) {
        return last[1];
    }

    for (let i = 0; i < stops.length - 1; i += 1) {
        const [z0, v0] = stops[i];
        const [z1, v1] = stops[i + 1];

        if (zoom >= z0 && zoom <= z1) {
            return v0 + ((zoom - z0) / (z1 - z0)) * (v1 - v0);
        }
    }

    return last[1];
}


// How many zoom levels a road tier takes to wash in from nothing
const ROAD_FADE_SPAN = 2;


// Build a zoom -> opacity curve that eases up from zero across the first
// ROAD_FADE_SPAN levels above `minzoom`, then rejoins `settled`. This is
// what turns the hard `minzoom` cut-in into a smooth fade — the layer
// still isn't drawn below `minzoom`, it's just fully transparent there.
function fadeInOpacity(
    minzoom: number,
    settled: ZoomStop[],
): ExpressionSpecification {
    const fadeEnd =
        minzoom + ROAD_FADE_SPAN;

    const stops: ZoomStop[] = [
        [minzoom, 0],
        [fadeEnd, sampleStops(settled, fadeEnd)],
        ...settled.filter(
            ([zoom]) => zoom > fadeEnd,
        ),
    ];

    const flat: number[] = [];

    for (const [zoom, value] of stops) {
        flat.push(zoom, value);
    }

    return [
        "interpolate",
        ["linear"],
        ["zoom"],
        ...flat,
    ] as ExpressionSpecification;
}


/*
 * Settled opacity curves per layer, indexed by tier
 * (0 major, 1 medium, 2 minor). These are the "fully faded in" ramps;
 * fadeInOpacity() splices the zero-start onto the front.
 */
const TUNNEL_EDGE_OPACITY: ZoomStop[][] = [
    [[3, 0.22], [5, 0.34], [7, 0.5], [10, 0.72], [13, 0.9]],
    [[7, 0.12], [10, 0.4], [13, 0.68]],
    [[13, 0.22]],
];

const OUTER_GLOW_OPACITY: ZoomStop[][] = [
    [[3, 0.12], [5, 0.2], [7, 0.34], [10, 0.52], [13, 0.68]],
    [[7, 0.08], [10, 0.28], [13, 0.46]],
    [[13, 0.12]],
];

const INNER_CONDUIT_OPACITY: ZoomStop[][] = [
    [[3, 0.28], [5, 0.42], [7, 0.62], [10, 0.82], [13, 0.94], [16, 0.98]],
    [[7, 0.18], [10, 0.48], [13, 0.72], [16, 0.82]],
    [[13, 0.28], [16, 0.48]],
];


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

    const tierIndex =
        getRoadTierIndex(tier);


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

            "line-opacity":
                fadeInOpacity(
                    minzoom,
                    TUNNEL_EDGE_OPACITY[tierIndex],
                ),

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
                    ? 1
                    : 0,

                6,
                majorRoad
                    ? 1.7
                    : mediumRoad
                        ? 0.9
                        : 0,

                10,
                majorRoad
                    ? 3.2
                    : mediumRoad
                        ? 2.4
                        : 0.8,

                14,
                majorRoad
                    ? 5.4
                    : mediumRoad
                        ? 4.5
                        : 2.2,

                18,
                majorRoad
                    ? 9.5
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

            "line-opacity":
                fadeInOpacity(
                    minzoom,
                    OUTER_GLOW_OPACITY[tierIndex],
                ),

            "line-blur":
                majorRoad
                    ? 2.2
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
                    ? 0.8
                    : 0,

                6,
                majorRoad
                    ? 1.4
                    : mediumRoad
                        ? 0.7
                        : 0,

                10,
                majorRoad
                    ? 2.8
                    : mediumRoad
                        ? 2
                        : 0.6,

                14,
                majorRoad
                    ? 4.8
                    : mediumRoad
                        ? 3.8
                        : 1.8,

                18,
                majorRoad
                    ? 8.4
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

            "line-opacity":
                fadeInOpacity(
                    minzoom,
                    INNER_CONDUIT_OPACITY[tierIndex],
                ),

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
                    ? 0.32
                    : 0,

                6,
                majorRoad
                    ? 0.52
                    : mediumRoad
                        ? 0.24
                        : 0,

                10,
                majorRoad
                    ? 0.95
                    : mediumRoad
                        ? 0.7
                        : 0.2,

                14,
                majorRoad
                    ? 1.75
                    : mediumRoad
                        ? 1.45
                        : 0.7,

                18,
                majorRoad
                    ? 3.2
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
                    fadeInOpacity(
                        minzoom,
                        [[minzoom + ROAD_FADE_SPAN, 0.9]],
                    ),

                "line-width": [
                    "interpolate",
                    [
                        "linear",
                    ],
                    [
                        "zoom",
                    ],

                    3,
                    0.1,

                    6,
                    0.14,

                    10,
                    0.28,

                    14,
                    0.55,

                    18,
                    0.95,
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