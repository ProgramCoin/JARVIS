// React utilities
import {
    useEffect,
    useRef,
    useState,
} from "react";


// MapLibre
import * as maplibregl from "maplibre-gl";

import "maplibre-gl/dist/maplibre-gl.css";


// Map feature types
import type {
    LocationResult,
} from "../types/maps";


// Tactical style builder
import {
    buildJarvisTacticalStyle,
} from "../styles/buildJarvisTacticalStyle";


// Reverse geocoding for map clicks and for the zoomed-out regional feed
import {
    reverseGeocode,
    reverseGeocodeRegion,
} from "../services/mapsApi";


// Target intelligence panel
import {
    TargetIntelligence,
} from "./TargetIntelligence";
import { useSavedPlacePins } from "../hooks/useSavedPlacePins";


interface JarvisMapProps {
    selectedLocation: LocationResult | null;
    onLocationSelected: (location: LocationResult) => void;
}


// Default Austin map position
const DEFAULT_LONGITUDE = -97.7431;
const DEFAULT_LATITUDE = 30.2672;
const DEFAULT_ZOOM = 9;

// At or below this zoom, a city-level target is meaningless (you're
// looking at a continent), so Target Intelligence switches from the
// explicitly selected place to whatever country — or US state — is
// centered in view, and follows it as the operator pans
const REGIONAL_INTEL_MAX_ZOOM = 3;


// Animation timing
const RESIZE_SETTLE_DELAY_MS = 100;
const INITIAL_RESIZE_DELAY_MS = 500;
const TARGETING_DURATION_MS = 1750;
const INTEL_REVEAL_DELAY_MS = 1500;


// Create the tactical location marker
function createJarvisMarkerElement() {
    const marker = document.createElement("div");

    marker.className = "jarvis-map__marker";

    marker.innerHTML = `
        <span class="jarvis-map__marker-crosshair jarvis-map__marker-crosshair--horizontal"></span>
        <span class="jarvis-map__marker-crosshair jarvis-map__marker-crosshair--vertical"></span>
        <span class="jarvis-map__marker-ring"></span>
        <span class="jarvis-map__marker-core"></span>
    `;

    return marker;
}


// Create safe popup content without injecting HTML strings
function createPopupContent(
    location: LocationResult,
) {
    const container = document.createElement("div");
    container.className = "jarvis-map__popup-content";

    const status = document.createElement("span");
    status.className = "jarvis-map__popup-status";
    status.textContent = "TARGET ACQUIRED";

    const name = document.createElement("strong");
    name.textContent = location.name;

    const address = document.createElement("span");
    address.textContent = location.displayName;

    container.append(status, name, address);

    if (
        location.localDisplayName &&
        location.localDisplayName !== location.displayName
    ) {
        const local = document.createElement("span");
        local.className = "jarvis-map__popup-local";
        local.textContent = location.localDisplayName;
        container.append(local);
    }

    return container;
}


// Display the JARVIS tactical map
export function JarvisMap({
    selectedLocation,
    onLocationSelected,
}: JarvisMapProps) {
    // Store targeting animation state
    const [isTargeting, setIsTargeting] =
        useState(false);


    // True once mapRef.current actually holds a map instance — the
    // fly-to effect below needs this as a real dependency (not just a
    // ref read), or a selectedLocation that resolves before the async
    // map init finishes (e.g. an automatic device-location fix) gets
    // silently missed with no later trigger to retry it
    const [isMapReady, setIsMapReady] =
        useState(false);


    // Reveal target intelligence after acquisition completes
    const [showIntel, setShowIntel] =
        useState(false);


    // The map's live zoom, and the country/US-state resolved for
    // whatever's centered in view once zoom drops to
    // REGIONAL_INTEL_MAX_ZOOM or below — see the moveend handler below
    const [currentZoom, setCurrentZoom] =
        useState(DEFAULT_ZOOM);

    const [regionalLocation, setRegionalLocation] =
        useState<LocationResult | null>(null);


    // Store the full tactical map frame
    const frameRef =
        useRef<HTMLDivElement | null>(null);


    // Store the MapLibre canvas container
    const canvasRef =
        useRef<HTMLDivElement | null>(null);


    // Store the active MapLibre map
    const mapRef =
        useRef<maplibregl.Map | null>(null);


    // Saved places (from the target panel's "Save place") as pins
    useSavedPlacePins(mapRef, isMapReady);


    // Store the active location marker
    const markerRef =
        useRef<maplibregl.Marker | null>(null);


    // Store the targeting reticle element and its live position tracker
    const reticleRef =
        useRef<HTMLDivElement | null>(null);

    const reticleMoveHandlerRef =
        useRef<(() => void) | null>(null);


    // Cancels a regional lookup that's still in flight when a newer
    // one starts (the operator kept panning) or the component unmounts
    const regionalLookupControllerRef =
        useRef<AbortController | null>(null);


    // The map's "load" handler re-asserts the camera after resizing,
    // which would otherwise always snap back to the hardcoded Austin
    // default — clobbering a fly-to that reached the target first (as
    // an automatic device-location fix reliably does). This tracks
    // whatever the fly-to effect last actually pointed the camera at,
    // so "load" re-asserts the real current target instead.
    const currentCenterRef = useRef({
        longitude: DEFAULT_LONGITUDE,
        latitude: DEFAULT_LATITUDE,
        zoom: DEFAULT_ZOOM,
        pitch: 0,
        bearing: 0,
    });


    // Keep the latest callback available to the map's click handler,
    // which is registered once during map initialization
    const onLocationSelectedRef =
        useRef(onLocationSelected);

    useEffect(() => {
        onLocationSelectedRef.current = onLocationSelected;
    }, [onLocationSelected]);


    // Store delayed timers
    const resizeTimeoutRef =
        useRef<number | null>(null);

    const initialResizeTimeoutRef =
        useRef<number | null>(null);

    const targetingTimeoutRef =
        useRef<number | null>(null);

    const intelTimeoutRef =
        useRef<number | null>(null);


    // Reverse-geocode a clicked point and hand the result to whichever
    // component owns selectedLocation, so it flows through exactly like
    // a search result (marker, fly-to and intel reveal all follow
    // automatically from the effect below)
    async function handleMapClick(
        map: maplibregl.Map,
        lngLat: maplibregl.LngLat,
    ): Promise<void> {
        const canvas = map.getCanvas();
        canvas.style.cursor = "progress";

        try {
            const location = await reverseGeocode({
                latitude: lngLat.lat,
                longitude: lngLat.lng,
            });

            onLocationSelectedRef.current(location);
        } catch (error) {
            console.error(
                "Unable to identify the clicked location:",
                error,
            );
        } finally {
            canvas.style.cursor = "";
        }
    }


    // Resolve the country (or US state) for whatever's centered in the
    // current view, whenever zoom is at or below REGIONAL_INTEL_MAX_ZOOM
    // — otherwise just clear it, since selectedLocation takes over
    // above that zoom. Cancels any lookup still in flight so a fast pan
    // only ever applies its most recent result.
    async function refreshRegionalLocation(
        map: maplibregl.Map,
    ): Promise<void> {
        const zoom = map.getZoom();

        setCurrentZoom(zoom);

        regionalLookupControllerRef.current?.abort();

        if (zoom > REGIONAL_INTEL_MAX_ZOOM) {
            regionalLookupControllerRef.current = null;
            return;
        }

        const controller = new AbortController();
        regionalLookupControllerRef.current = controller;

        const center = map.getCenter();

        try {
            const location = await reverseGeocodeRegion(
                {
                    latitude: center.lat,
                    longitude: center.lng,
                },
                controller.signal,
            );

            if (!controller.signal.aborted) {
                setRegionalLocation(location);
            }
        } catch (error) {
            if (
                !(error instanceof DOMException) ||
                error.name !== "AbortError"
            ) {
                console.error(
                    "Unable to resolve the regional intelligence target:",
                    error,
                );
            }
        }
    }


    // Initialize the tactical map once
    useEffect(() => {
        let componentActive = true;
        let resizeObserver: ResizeObserver | null = null;

        async function initializeMap() {
            const canvasContainer = canvasRef.current;

            if (!canvasContainer || mapRef.current) {
                return;
            }

            try {
                const tacticalStyle =
                    await buildJarvisTacticalStyle();

                if (
                    !componentActive ||
                    !canvasRef.current
                ) {
                    return;
                }

                const map = new maplibregl.Map({
                    container: canvasContainer,
                    style: tacticalStyle,
                    center: [
                        DEFAULT_LONGITUDE,
                        DEFAULT_LATITUDE,
                    ],
                    zoom: DEFAULT_ZOOM,
                    minZoom: 3,
                    maxZoom: 19,
                    pitch: 0,
                    bearing: 0,
                    fadeDuration: 0,
                    attributionControl: false,
                    maplibreLogo: false,
                    canvasContextAttributes: {
                        alpha: true,
                    },
                });

                mapRef.current = map;
                setIsMapReady(true);

                map.on("style.load", () => {
                    map.resize();
                    map.triggerRepaint();
                });

                map.on("load", () => {
                    map.resize();

                    const current = currentCenterRef.current;

                    map.jumpTo({
                        center: [
                            current.longitude,
                            current.latitude,
                        ],
                        zoom: current.zoom,
                        pitch: current.pitch,
                        bearing: current.bearing,
                    });

                    map.triggerRepaint();

                    // Covers the (currently unlikely, but not
                    // impossible) case where the map loads already at
                    // or below REGIONAL_INTEL_MAX_ZOOM
                    void refreshRegionalLocation(map);

                    initialResizeTimeoutRef.current =
                        window.setTimeout(() => {
                            if (!componentActive) {
                                return;
                            }

                            map.resize();
                            map.triggerRepaint();

                            initialResizeTimeoutRef.current =
                                null;
                        }, INITIAL_RESIZE_DELAY_MS);
                });

                map.on("error", (event) => {
                    console.error(
                        "JARVIS tactical map error:",
                        event.error,
                    );
                });

                // Identify whatever the operator points at
                map.on("click", (event) => {
                    void handleMapClick(
                        map,
                        event.lngLat,
                    );
                });

                // Keep the regional intelligence target following the
                // view once the camera settles after a pan or zoom
                map.on("moveend", () => {
                    void refreshRegionalLocation(map);
                });

                resizeObserver =
                    new ResizeObserver(() => {
                        if (
                            resizeTimeoutRef.current !== null
                        ) {
                            window.clearTimeout(
                                resizeTimeoutRef.current,
                            );
                        }

                        resizeTimeoutRef.current =
                            window.setTimeout(() => {
                                const activeMap =
                                    mapRef.current;

                                const activeFrame =
                                    frameRef.current;

                                if (
                                    !activeMap ||
                                    !activeFrame
                                ) {
                                    return;
                                }

                                const { width, height } =
                                    activeFrame.getBoundingClientRect();

                                if (
                                    width <= 10 ||
                                    height <= 10
                                ) {
                                    return;
                                }

                                activeMap.resize();
                                activeMap.triggerRepaint();

                                resizeTimeoutRef.current =
                                    null;
                            }, RESIZE_SETTLE_DELAY_MS);
                    });

                if (frameRef.current) {
                    resizeObserver.observe(
                        frameRef.current,
                    );
                }
            } catch (error) {
                console.error(
                    "Unable to initialize JARVIS tactical map:",
                    error,
                );
            }
        }

        void initializeMap();

        return () => {
            componentActive = false;
            resizeObserver?.disconnect();

            if (resizeTimeoutRef.current !== null) {
                window.clearTimeout(
                    resizeTimeoutRef.current,
                );
            }

            if (
                initialResizeTimeoutRef.current !== null
            ) {
                window.clearTimeout(
                    initialResizeTimeoutRef.current,
                );
            }

            if (
                targetingTimeoutRef.current !== null
            ) {
                window.clearTimeout(
                    targetingTimeoutRef.current,
                );
            }

            if (intelTimeoutRef.current !== null) {
                window.clearTimeout(
                    intelTimeoutRef.current,
                );
            }

            regionalLookupControllerRef.current?.abort();

            markerRef.current?.remove();
            markerRef.current = null;

            mapRef.current?.remove();
            mapRef.current = null;
            setIsMapReady(false);
        };
    }, []);


    // Move to the selected search result. isMapReady is a real
    // dependency (not just the mapRef.current read below) precisely so
    // that a selectedLocation which resolves before the async map init
    // finishes — e.g. an automatic device-location fix — gets applied
    // once the map actually becomes ready, instead of this effect
    // firing once against a still-null map and never retrying.
    useEffect(() => {
        const map = mapRef.current;

        if (!map || !isMapReady || !selectedLocation) {
            return;
        }

        const { latitude, longitude } =
            selectedLocation.coordinates;

        markerRef.current?.remove();

        markerRef.current =
            new maplibregl.Marker({
                element:
                    createJarvisMarkerElement(),
                anchor: "center",
            })
                .setLngLat([
                    longitude,
                    latitude,
                ])
                .setPopup(
                    new maplibregl.Popup({
                        offset: 38,
                        closeButton: false,
                        closeOnClick: false,
                        className:
                            "jarvis-map__popup",
                    }).setDOMContent(
                        createPopupContent(
                            selectedLocation,
                        ),
                    ),
                )
                .addTo(map);

        // Keep the targeting reticle pinned to the target's real screen
        // position (rather than the map frame's fixed center) so it
        // visibly tracks the target as the camera flies toward it,
        // landing exactly on the marker instead of floating independently
        if (reticleMoveHandlerRef.current) {
            map.off(
                "move",
                reticleMoveHandlerRef.current,
            );

            reticleMoveHandlerRef.current = null;
        }

        function updateReticlePosition(
            activeMap: maplibregl.Map,
        ): void {
            const reticle = reticleRef.current;

            if (!reticle) {
                return;
            }

            const point = activeMap.project([
                longitude,
                latitude,
            ]);

            reticle.style.left = `${point.x}px`;
            reticle.style.top = `${point.y}px`;
        }

        const handleReticleMove = () => {
            updateReticlePosition(map);
        };

        updateReticlePosition(map);

        map.on(
            "move",
            handleReticleMove,
        );

        reticleMoveHandlerRef.current =
            handleReticleMove;

        setShowIntel(false);
        setIsTargeting(true);

        if (targetingTimeoutRef.current !== null) {
            window.clearTimeout(
                targetingTimeoutRef.current,
            );
        }

        targetingTimeoutRef.current =
            window.setTimeout(() => {
                setIsTargeting(false);
                targetingTimeoutRef.current = null;
            }, TARGETING_DURATION_MS);

        if (intelTimeoutRef.current !== null) {
            window.clearTimeout(
                intelTimeoutRef.current,
            );
        }

        intelTimeoutRef.current =
            window.setTimeout(() => {
                setShowIntel(true);
                intelTimeoutRef.current = null;
            }, INTEL_REVEAL_DELAY_MS);

        // Record the real target so the "load" handler above re-asserts
        // this instead of clobbering it back to the Austin default —
        // relevant when this fly-to reaches the target before the map
        // has finished loading, as an automatic device-location fix
        // reliably does
        currentCenterRef.current = {
            longitude,
            latitude,
            zoom: 11,
            pitch: 22,
            bearing: 0,
        };

        map.flyTo({
            center: [longitude, latitude],
            zoom: 11,
            pitch: 22,
            bearing: 0,
            curve: 1.35,
            speed: 1.1,
            duration: 2200,
            essential: true,
        });

        window.setTimeout(() => {
            markerRef.current?.togglePopup();
        }, 1450);
    }, [selectedLocation, isMapReady]);


    // Zoomed out to REGIONAL_INTEL_MAX_ZOOM or below, an explicitly
    // selected pinpoint stops being meaningful — hand Target
    // Intelligence the country/state resolved for the current view
    // instead, and skip the click-driven reveal delay since there's no
    // targeting animation to wait on for a pan-driven update
    const isZoomedToRegionalScale =
        currentZoom <= REGIONAL_INTEL_MAX_ZOOM;

    const activeIntelLocation =
        isZoomedToRegionalScale
            ? regionalLocation
            : selectedLocation;

    const isIntelVisible =
        isZoomedToRegionalScale
            ? Boolean(regionalLocation)
            : showIntel && !isTargeting;


    return (
        <div
            ref={frameRef}
            className={[
                "jarvis-map",
                isTargeting
                    ? "jarvis-map--targeting"
                    : "",
            ].join(" ")}
            aria-label="JARVIS tactical navigation map"
        >
            <div
                className="jarvis-map__grid"
                aria-hidden="true"
            />

            <div
                ref={canvasRef}
                className="jarvis-map__canvas"
            />

            <div
                className="jarvis-map__scanlines"
                aria-hidden="true"
            />

            <div
                className="jarvis-map__scanner"
                aria-hidden="true"
            />

            <div
                className="jarvis-map__targeting-flash"
                aria-hidden="true"
            />

            <div
                ref={reticleRef}
                className="jarvis-map__reticle"
                aria-hidden="true"
            >
                <span />
                <span />
                <span />
            </div>

            <div
                className="jarvis-map__targeting-status"
                aria-hidden="true"
            >
                <span>Geospatial lock</span>
                <strong>Target acquired</strong>
            </div>



            <TargetIntelligence

                key={
                    activeIntelLocation?.displayName ??
                    activeIntelLocation?.name ??
                    "no-target"
                }

                selectedLocation={activeIntelLocation}
                isVisible={isIntelVisible}
            />

            <div
                className="jarvis-map__atmosphere"
                aria-hidden="true"
            />

            <div
                className="jarvis-map__corners"
                aria-hidden="true"
            />
        </div>
    );
}