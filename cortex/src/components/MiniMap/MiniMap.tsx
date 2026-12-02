// React utilities
import {
    useEffect,
    useRef,
    useState,
} from "react";


// MapLibre
import * as maplibregl from "maplibre-gl";

import "maplibre-gl/dist/maplibre-gl.css";


// Tactical style builder — shared with the full JARVIS map so both
// present the same visual language
import {
    buildJarvisTacticalStyle,
} from "../../features/maps/styles/buildJarvisTacticalStyle";

import { useDeviceLocation } from "../../hooks/useDeviceLocation";


// Component styles
import "./mini-map.css";


// Fallback view — the contiguous United States, centered on its
// geographic middle (near Lebanon, Kansas) and framed to keep the whole
// country in view. Used only until (or unless) the device's real
// position resolves.
const DEFAULT_LONGITUDE = -98.5;
const DEFAULT_LATITUDE = 39.5;
const DEFAULT_ZOOM = 2.8;

// Neighborhood-level view once the map is centered on an actual place
// rather than the whole world
const DEVICE_LOCATION_ZOOM = 9;


interface MiniMapProps {
    onOpenMap: () => void;
}


// Small persistent radar-style map shown on the mission-control home
// screen. Locked (read-only) until hovered, at which point it becomes
// pannable and zoomable (scroll, pinch, or double-click) — a quick
// tactical glance rather than a full navigation tool. A genuine click
// (not a drag) opens the full Map Mode.
export function MiniMap({
    onOpenMap,
}: MiniMapProps) {
    // Store whether the pointer is currently over the map
    const [isActive, setIsActive] =
        useState(false);


    // The device's real position, if the browser can resolve one —
    // falls back to the decorative world view (DEFAULT_*) otherwise
    const deviceLocation = useDeviceLocation();


    // Store the MapLibre canvas container
    const canvasRef =
        useRef<HTMLDivElement | null>(null);


    // Store the active MapLibre map
    const mapRef =
        useRef<maplibregl.Map | null>(null);


    // True once the map has been centered on a real device position —
    // guards the correction effect below from re-firing pointlessly
    const hasCenteredOnDeviceRef =
        useRef(false);

    // Snapshot of deviceLocation as of first render — read by the
    // initialization effect below, which intentionally runs only once
    // and so cannot react to deviceLocation resolving later itself
    // (the correction effect after it handles that instead)
    const initialDeviceLocationRef =
        useRef(deviceLocation);


    // Keep the latest callback available to the map's click handler,
    // which is registered once during map initialization
    const onOpenMapRef =
        useRef(onOpenMap);

    useEffect(() => {
        onOpenMapRef.current = onOpenMap;
    }, [onOpenMap]);


    // Initialize the mini map once. A cached device location (from a
    // previous visit) resolves synchronously before this runs, so a
    // returning user's map starts in the right place immediately —
    // a first-ever fix instead arrives after a moment and is applied
    // by the correction effect below.
    useEffect(() => {
        let componentActive = true;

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

                const startingLocation = initialDeviceLocationRef.current;

                if (startingLocation) {
                    hasCenteredOnDeviceRef.current = true;
                }

                const map = new maplibregl.Map({
                    container: canvasContainer,
                    style: tacticalStyle,
                    center: [
                        startingLocation?.longitude ?? DEFAULT_LONGITUDE,
                        startingLocation?.latitude ?? DEFAULT_LATITUDE,
                    ],
                    zoom: startingLocation ? DEVICE_LOCATION_ZOOM : DEFAULT_ZOOM,
                    minZoom: 0,
                    maxZoom: 12,
                    pitch: 0,
                    bearing: 0,
                    fadeDuration: 0,
                    attributionControl: false,
                    maplibreLogo: false,
                    // dragPan / scrollZoom / doubleClickZoom /
                    // touchZoomRotate start disabled and are toggled on
                    // hover (see handleMouseEnter/Leave below). Rotate,
                    // box-zoom, and keyboard nav stay off permanently —
                    // this is a fixed top-down "radar" glance, not a
                    // full navigation widget.
                    dragPan: false,
                    scrollZoom: false,
                    boxZoom: false,
                    dragRotate: false,
                    keyboard: false,
                    doubleClickZoom: false,
                    touchZoomRotate: false,
                });

                mapRef.current = map;

                map.on("load", () => {
                    map.resize();
                });

                map.on("error", (event) => {
                    console.error(
                        "JARVIS mini map error:",
                        event.error,
                    );
                });

                // MapLibre only fires "click" for a genuine click —
                // not after a drag-pan gesture — so this never
                // conflicts with the pan interaction above
                map.on("click", () => {
                    onOpenMapRef.current();
                });
            } catch (error) {
                console.error(
                    "Unable to initialize JARVIS mini map:",
                    error,
                );
            }
        }

        void initializeMap();

        return () => {
            componentActive = false;

            mapRef.current?.remove();
            mapRef.current = null;
        };
    }, []);


    // Once a device position resolves after the map is already up (the
    // common first-visit case, since geolocation is asynchronous),
    // glide the still-showing world view over to it
    useEffect(() => {
        const map = mapRef.current;

        if (!map || !deviceLocation || hasCenteredOnDeviceRef.current) {
            return;
        }

        hasCenteredOnDeviceRef.current = true;

        map.flyTo({
            center: [deviceLocation.longitude, deviceLocation.latitude],
            zoom: DEVICE_LOCATION_ZOOM,
            duration: 1800,
        });
    }, [deviceLocation]);


    // Unlock panning and zooming only while the operator is actively
    // engaging with the mini map, so it never steals scroll/drag from
    // the rest of the interface at rest (a mouse wheel passing over an
    // always-zoomable map would otherwise zoom it instead of scrolling
    // the page)
    function handleMouseEnter(): void {
        setIsActive(true);

        const map = mapRef.current;

        map?.dragPan.enable();
        map?.scrollZoom.enable();
        map?.doubleClickZoom.enable();
        map?.touchZoomRotate.enable();
    }

    function handleMouseLeave(): void {
        setIsActive(false);

        const map = mapRef.current;

        map?.dragPan.disable();
        map?.scrollZoom.disable();
        map?.doubleClickZoom.disable();
        map?.touchZoomRotate.disable();
    }


    return (
        <div
            className={[
                "mini-map",
                isActive
                    ? "mini-map--active"
                    : "",
            ]
                .filter(Boolean)
                .join(" ")}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            aria-label="JARVIS tactical mini map — drag to pan, scroll to zoom, click to open the full map"
            title="Drag to pan, scroll to zoom — click to open the full map"
        >
            <div
                ref={canvasRef}
                className="mini-map__canvas"
            />

            <div
                className="mini-map__scanlines"
                aria-hidden="true"
            />

            <div
                className="mini-map__ring"
                aria-hidden="true"
            />
        </div>
    );
}
