// MapLibre style types
import type {
    LayerSpecification,
    LineLayerSpecification,
    StyleSpecification,
} from "maplibre-gl";


// Tactical road rendering
import {
    buildRoadLayers,
    isRoadLayer,
} from "../render/RoadRender";


// Tactical country rendering
import {
    buildCountryLayers,
    COUNTRY_SOURCE_ID,
    countrySource,
} from "../render/CountryRender";


// Tactical state and province rendering
import {
    buildStateLabelLayers,
    buildStateLayers,
    STATE_SOURCE_ID,
    stateSource,
} from "../render/StateRender";


// Tactical label rendering
import {
    buildCountryLabelLayers,
    buildLabelLayers,
    isCountryLabelLayer,
    isSettlementLayer,
} from "../render/LabelRender";


// Official OpenFreeMap style
const LIBERTY_STYLE_URL =
    "https://tiles.openfreemap.org/styles/liberty";


// Determine whether a layer should disappear
function shouldHideLayer(
    layer: LayerSpecification,
) {
    const layerId =
        layer.id.toLowerCase();


    return (
        layer.type === "background" ||
        layer.type === "fill" ||
        layer.type === "fill-extrusion" ||
        layer.type === "raster" ||
        layer.type === "hillshade" ||
        [
            "building",
            "landcover",
            "landuse",
            "terrain",
            "park",
            "forest",
            "grass",
            "water-fill",
            "poi",
            "transit",
            "airport",
            "aeroway",
            "indoor",
            "boundary",
            "administrative",
        ].some((keyword) =>
            layerId.includes(keyword),
        )
    );
}


// Determine whether a layer contains waterways
function isWaterwayLayer(
    layer: LayerSpecification,
): layer is LineLayerSpecification {
    if (layer.type !== "line") {
        return false;
    }


    const layerId =
        layer.id.toLowerCase();


    const sourceLayer =
        layer["source-layer"]
            ?.toLowerCase() ?? "";


    return (
        sourceLayer === "waterway" ||
        [
            "waterway",
            "river",
            "stream",
            "canal",
        ].some((keyword) =>
            layerId.includes(keyword),
        )
    );
}


// Determine whether a Liberty layer is an old boundary
function isOriginalBoundaryLayer(
    layer: LayerSpecification,
) {
    const layerId =
        layer.id.toLowerCase();


    const sourceLayer =
        "source-layer" in layer
            ? layer["source-layer"]
                ?.toLowerCase() ?? ""
            : "";


    return (
        sourceLayer === "boundary" ||
        sourceLayer === "administrative" ||
        layerId.includes("boundary") ||
        layerId.includes("administrative")
    );
}


// Build a subtle tactical waterway layer
function buildWaterwayLayer(
    layer: LineLayerSpecification,
): LineLayerSpecification {
    const waterwayLayout:
        LineLayerSpecification["layout"] = {
        ...layer.layout,

        visibility:
            "visible",

        "line-cap":
            "round",

        "line-join":
            "round",
    };


    return {
        ...layer,

        id:
            `${layer.id}-jarvis-waterway`,

        minzoom:
            Math.max(
                layer.minzoom ?? 0,
                5,
            ),

        maxzoom:
            24,

        layout:
            waterwayLayout,

        paint: {
            "line-color":
                "rgba(33, 139, 184, 0.32)",

            "line-opacity": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                5,
                0.12,

                8,
                0.22,

                12,
                0.38,

                16,
                0.55,
            ],

            "line-width": [
                "interpolate",
                [
                    "linear",
                ],
                [
                    "zoom",
                ],

                5,
                0.25,

                9,
                0.45,

                13,
                0.8,

                17,
                1.4,
            ],
        },
    };
}


// Build the JARVIS tactical style
export async function buildJarvisTacticalStyle():
    Promise<StyleSpecification> {
    // Load the OpenFreeMap base style
    const response =
        await fetch(
            LIBERTY_STYLE_URL,
        );


    if (!response.ok) {
        throw new Error(
            `Unable to load OpenFreeMap style: ${response.status}`,
        );
    }


    const style =
        await response.json() as StyleSpecification;


    // Ground detail — roads and waterways (drawn beneath every label)
    const tacticalLayers:
        LayerSpecification[] = [];


    // Country name labels, kept in their own bucket so they can be
    // placed ahead of settlement labels in the final layer list — symbol
    // collision resolves in render order, so country names must come
    // first to survive over the dense field of city labels
    const countryLabelLayers:
        LayerSpecification[] = [];


    // Settlement labels (towns, cities, capitals)
    const settlementLabelLayers:
        LayerSpecification[] = [];


    // Build independent Natural Earth geometry
    const countryRender =
        buildCountryLayers();


    const stateRender =
        buildStateLayers();


    const stateLabelRender =
        buildStateLabelLayers();


    for (
        const layer
        of style.layers ?? []
    ) {
        // Remove Liberty's original boundary geometry
        if (isOriginalBoundaryLayer(layer)) {
            continue;
        }


        // Remove terrain, land, buildings, and clutter
        if (shouldHideLayer(layer)) {
            continue;
        }


        // Convert waterways into subtle geographic context
        if (isWaterwayLayer(layer)) {
            tacticalLayers.push(
                buildWaterwayLayer(layer),
            );


            continue;
        }


        // Convert roads into tactical tunnel routes
        if (isRoadLayer(layer)) {
            const roadRender =
                buildRoadLayers(layer);


            tacticalLayers.push(
                ...roadRender.layers,
            );


            continue;
        }


        // Revive country names, tactical-styled (Liberty's own are
        // otherwise dropped by the exclusion below). Liberty ships three
        // per-rank country layers; collapse them into the one built here
        // the first time one is seen.
        if (isCountryLabelLayer(layer)) {
            if (countryLabelLayers.length === 0) {
                const countryLabelRender =
                    buildCountryLabelLayers(layer);


                countryLabelLayers.push(
                    ...countryLabelRender.layers,
                );
            }


            continue;
        }


        // Convert cities and towns into tactical labels
        if (isSettlementLayer(layer)) {
            const labelRender =
                buildLabelLayers(layer);


            settlementLabelLayers.push(
                ...labelRender.layers,
            );


            continue;
        }


        /*
         * Everything else is intentionally excluded.
         *
         * This prevents Liberty from restoring railways,
         * POIs, businesses, airports, road names,
         * conventional terrain, and visual clutter.
         */
    }


    return {
        ...style,

        // Register the Natural Earth GeoJSON sources
        sources: {
            ...style.sources,

            [COUNTRY_SOURCE_ID]:
                countrySource,

            [STATE_SOURCE_ID]:
                stateSource,
        },

        // Disable terrain elevation
        terrain:
            undefined,

        // Disable sky rendering
        sky:
            undefined,

        // Replace Liberty's visual layers
        layers: [
            {
                id:
                    "jarvis-background",

                type:
                    "background",

                paint: {
                    "background-color":
                        "rgba(0, 0, 0, 0)",

                    "background-opacity":
                        0,
                },
            },


            // Faint country surfaces
            ...countryRender.baseLayers,


            // Roads and waterways
            ...tacticalLayers,


            // State and province boundaries (line work sits beneath the
            // labels)
            ...stateRender.layers,


            // Labels, in descending geographic scale. Symbol collision
            // resolves in render order, so country names get first pick,
            // then state names, then the dense settlement field.
            ...countryLabelLayers,


            ...stateLabelRender.layers,


            ...settlementLabelLayers,


            // Country borders remain visually dominant
            ...countryRender.overlayLayers,
        ],
    };
}