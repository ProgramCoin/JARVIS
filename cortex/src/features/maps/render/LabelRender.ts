// MapLibre style types
import type {
    ExpressionSpecification,
    LayerSpecification,
    SymbolLayerSpecification,
} from "maplibre-gl";


// Label rendering result
export interface LabelRenderResult {
    layers: SymbolLayerSpecification[];
}


// Determine whether a layer contains settlement labels
export function isSettlementLayer(
    layer: LayerSpecification,
): layer is SymbolLayerSpecification {
    if (layer.type !== "symbol") {
        return false;
    }

    const layerId = layer.id.toLowerCase();

    return [
        "place",
        "city",
        "town",
        "village",
        "settlement",
        "hamlet",
        "capital",
    ].some((keyword) =>
        layerId.includes(keyword),
    );
}


// Determine whether the layer represents a major city
function isMajorSettlementLayer(
    layer: SymbolLayerSpecification,
) {
    const layerId = layer.id.toLowerCase();

    return [
        "capital",
        "city",
        "place-city",
        "place-capital",
    ].some((keyword) =>
        layerId.includes(keyword),
    );
}


/*
 * Resolve the best available English or international name.
 * Different vector sources use different property conventions,
 * so JARVIS checks the most common variants before falling back.
 */
const ENGLISH_NAME: ExpressionSpecification = [
    "coalesce",
    ["get", "name:en"],
    ["get", "name_en"],
    ["get", "name:latin"],
    ["get", "name_latin"],
    ["get", "int_name"],
    ["get", "name"],
];


// Resolve the original or local designation
const LOCAL_NAME: ExpressionSpecification = [
    "coalesce",
    ["get", "name:local"],
    ["get", "name_local"],
    ["get", "name:nonlatin"],
    ["get", "name_nonlatin"],
    ["get", "name"],
];


// Check whether the local designation adds useful information
const HAS_DISTINCT_LOCAL_NAME: ExpressionSpecification = [
    "all",
    ["!=", LOCAL_NAME, ""],
    ["!=", LOCAL_NAME, ENGLISH_NAME],
];


// Build a two-line English and local designation label
const BILINGUAL_LABEL: ExpressionSpecification = [
    "format",
    ENGLISH_NAME,
    {
        "font-scale": 1,
    },
    [
        "case",
        HAS_DISTINCT_LOCAL_NAME,
        ["concat", "\n", LOCAL_NAME],
        "",
    ],
    {
        "font-scale": 0.76,
    },
];


// Build clean tactical settlement labels
export function buildLabelLayers(
    layer: LayerSpecification,
): LabelRenderResult {
    if (!isSettlementLayer(layer)) {
        return {
            layers: [],
        };
    }

    const symbolLayer = layer;

    const majorSettlement =
        isMajorSettlementLayer(symbolLayer);

    const labelLayout:
        SymbolLayerSpecification["layout"] = {
        ...symbolLayer.layout,

        visibility: "visible",

        "text-field": BILINGUAL_LABEL,

        "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            3,
            majorSettlement ? 10 : 0,
            6,
            majorSettlement ? 11 : 9,
            10,
            majorSettlement ? 13 : 10,
            14,
            majorSettlement ? 16 : 12,
        ],

        "text-line-height": 1.12,

        "text-letter-spacing":
            majorSettlement ? 0.08 : 0.03,

        "text-allow-overlap": false,
        "text-ignore-placement": false,

        "symbol-sort-key":
            majorSettlement ? 1 : 10,
    };

    const labelLayer:
        SymbolLayerSpecification = {
        ...symbolLayer,

        id: `${symbolLayer.id}-jarvis-label`,

        minzoom:
            majorSettlement ? 3 : 7,

        maxzoom: 24,

        layout: labelLayout,

        paint: {
            ...symbolLayer.paint,

            "icon-opacity": 0,

            "text-color":
                majorSettlement
                    ? "rgba(224, 252, 255, 0.98)"
                    : "rgba(162, 211, 220, 0.76)",

            "text-opacity": [
                "interpolate",
                ["linear"],
                ["zoom"],
                3,
                majorSettlement ? 0.9 : 0,
                6,
                majorSettlement ? 0.96 : 0.42,
                9,
                1,
            ],

            "text-halo-color":
                "rgba(0, 10, 17, 0.98)",

            "text-halo-width":
                majorSettlement ? 2 : 1.4,

            "text-halo-blur": 0.8,
        },
    };

    return {
        layers: [
            labelLayer,
        ],
    };
}