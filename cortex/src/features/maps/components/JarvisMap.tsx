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


// Target intelligence panel
import {
    TargetIntelligence,
} from "./TargetIntelligence";


interface JarvisMapProps {
    selectedLocation: LocationResult | null;
}


// Default Austin map position
const DEFAULT_LONGITUDE = -97.7431;
const DEFAULT_LATITUDE = 30.2672;
const DEFAULT_ZOOM = 9;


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
        <span class="jarvis-map__marker-orbit jarvis-map__marker-orbit--outer"></span>
        <span class="jarvis-map__marker-orbit jarvis-map__marker-orbit--inner"></span>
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
}: JarvisMapProps) {
    // Store targeting animation state
    const [isTargeting, setIsTargeting] =
        useState(false);


    // Reveal target intelligence after acquisition completes
    const [showIntel, setShowIntel] =
        useState(false);


    // Store the full tactical map frame
    const frameRef =
        useRef<HTMLDivElement | null>(null);


    // Store the MapLibre canvas container
    const canvasRef =
        useRef<HTMLDivElement | null>(null);


    // Store the active MapLibre map
    const mapRef =
        useRef<maplibregl.Map | null>(null);


    // Store the active location marker
    const markerRef =
        useRef<maplibregl.Marker | null>(null);


    // Store delayed timers
    const resizeTimeoutRef =
        useRef<number | null>(null);

    const initialResizeTimeoutRef =
        useRef<number | null>(null);

    const targetingTimeoutRef =
        useRef<number | null>(null);

    const intelTimeoutRef =
        useRef<number | null>(null);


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

                map.on("style.load", () => {
                    map.resize();
                    map.triggerRepaint();
                });

                map.on("load", () => {
                    map.resize();

                    map.jumpTo({
                        center: [
                            DEFAULT_LONGITUDE,
                            DEFAULT_LATITUDE,
                        ],
                        zoom: DEFAULT_ZOOM,
                        pitch: 0,
                        bearing: 0,
                    });

                    map.triggerRepaint();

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

            markerRef.current?.remove();
            markerRef.current = null;

            mapRef.current?.remove();
            mapRef.current = null;
        };
    }, []);


    // Move to the selected search result
    useEffect(() => {
        const map = mapRef.current;

        if (!map || !selectedLocation) {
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
    }, [selectedLocation]);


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
                    selectedLocation?.displayName ??
                    selectedLocation?.name ??
                    "no-target"
                }

                selectedLocation={selectedLocation}
                isVisible={
                    showIntel &&
                    !isTargeting
                }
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