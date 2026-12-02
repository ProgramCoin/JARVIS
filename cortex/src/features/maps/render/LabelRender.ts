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


// Determine whether a layer carries country name labels (Liberty ships
// these as `label_country_1/2/3`, filtered on class == "country")
export function isCountryLabelLayer(
    layer: LayerSpecification,
): layer is SymbolLayerSpecification {
    return (
        layer.type === "symbol" &&
        layer.id.toLowerCase().includes("country")
    );
}


/*
 * Resolve the best available Latin-script name.
 *
 * Labels are kept Latin-only on purpose: the map has no RTL text
 * shaping plugin loaded, so a raw `name:nonlatin` in Arabic / Hebrew /
 * Persian renders as disconnected, reversed glyphs. Checking the common
 * property conventions in order also smooths over the fact that
 * different vector sources name these fields differently.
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

        "text-field": ENGLISH_NAME,

        // Cities and capitals hold back until zoom 5 — two steps in from
        // the map's zoom-out floor (3) — so the wide view stays a
        // country-name-only picture
        "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            5,
            majorSettlement ? 9 : 0,
            7,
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
            majorSettlement ? 5 : 7,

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
                5,
                0,
                5.6,
                majorSettlement ? 0.92 : 0,
                8.5,
                majorSettlement ? 1 : 0.5,
                10,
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


// Build the tactical country-name layer. Collapses Liberty's three
// per-rank country label layers into one so a single symbol-sort-key
// (map rank, lower = more prominent) governs which names survive the
// collision test at wide zoom. Country names carry the zoomed-out view
// on their own, then fade out around zoom 8 as settlement labels take
// over.
export function buildCountryLabelLayers(
    layer: LayerSpecification,
): LabelRenderResult {
    if (!isCountryLabelLayer(layer)) {
        return {
            layers: [],
        };
    }

    const symbolLayer = layer;

    const labelLayout:
        SymbolLayerSpecification["layout"] = {
        ...symbolLayer.layout,

        visibility: "visible",

        "text-field": ENGLISH_NAME,
        "text-font": ["Noto Sans Bold"],

        "text-transform": "uppercase",
        "text-letter-spacing": 0.16,

        "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            2,
            9,
            3,
            11,
            5,
            13,
            8,
            15,
        ],

        "text-max-width": 7,
        "text-line-height": 1.1,
        "text-padding": 2,

        "text-allow-overlap": false,
        "text-ignore-placement": false,

        "symbol-sort-key": [
            "to-number",
            ["coalesce", ["get", "rank"], 5],
        ],
    };

    const labelLayer:
        SymbolLayerSpecification = {
        ...symbolLayer,

        id: "jarvis-country-label",

        // Show every country regardless of Liberty's per-rank split —
        // collision handling plus symbol-sort-key thin the field
        filter: ["==", ["get", "class"], "country"],

        minzoom: 1.5,
        maxzoom: 8.5,

        layout: labelLayout,

        paint: {
            ...symbolLayer.paint,

            "icon-opacity": 0,

            "text-color": "rgba(196, 240, 252, 0.96)",

            "text-halo-color": "rgba(0, 10, 17, 0.98)",
            "text-halo-width": 2,
            "text-halo-blur": 0.8,

            "text-opacity": [
                "interpolate",
                ["linear"],
                ["zoom"],
                2,
                0,
                3,
                0.92,
                5.5,
                0.92,
                7,
                0.4,
                8.5,
                0,
            ],
        },
    };

    return {
        layers: [
            labelLayer,
        ],
    };
}