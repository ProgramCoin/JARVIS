// React state utilities
import {
    useEffect,
    useRef,
    useState,
} from "react";


// Map feature components
import {
    JarvisMap,
} from "./JarvisMap";

import {
    MapControls,
} from "./MapControls";


// Map feature types
import type {
    LocationResult,
} from "../types/maps";


// Reverse geocoding, to turn a device fix into a proper LocationResult
import { reverseGeocode } from "../services/mapsApi";
import { useDeviceLocation } from "../../../hooks/useDeviceLocation";


// Map feature styles
import "../maps.css";


// Reusable JARVIS map interface layer
export function MapMode() {
    // Store the currently selected map location
    const [
        selectedLocation,
        setSelectedLocation,
    ] = useState<LocationResult | null>(
        null,
    );


    // The device's real position, if the browser can resolve one
    const deviceLocation = useDeviceLocation();


    // True once a device fix has been applied (or attempted) — read,
    // not a dependency, so a later manual clearSelectedLocation() never
    // re-triggers this and silently snaps the map back to home
    const hasAppliedDeviceLocationRef = useRef(false);


    // Open centered on the device's real position rather than the
    // feature's own hardcoded example city — only until the operator
    // searches or clicks somewhere, at which point their choice wins
    // and this must not override it. hasAppliedDeviceLocationRef is
    // only set once the fetch actually succeeds — not at the top of
    // the effect — because in StrictMode (dev only) React runs this
    // effect, its cleanup, then the effect again; setting the flag
    // early would let the first (StrictMode-cancelled) attempt block
    // the second, legitimate one from ever running.
    useEffect(() => {
        if (!deviceLocation || hasAppliedDeviceLocationRef.current) {
            return;
        }

        let cancelled = false;

        reverseGeocode({
            latitude: deviceLocation.latitude,
            longitude: deviceLocation.longitude,
        })
            .then((location) => {
                if (!cancelled) {
                    hasAppliedDeviceLocationRef.current = true;
                    setSelectedLocation(location);
                }
            })
            .catch((error: unknown) => {
                console.warn(
                    "JARVIS could not identify the device's location:",
                    error,
                );
            });

        return () => {
            cancelled = true;
        };
    }, [deviceLocation]);


    // Clear the active map target
    function clearSelectedLocation(): void {
        setSelectedLocation(
            null,
        );
    }


    return (
        <div className="map-mode">
            <MapControls
                onLocationSelected={
                    setSelectedLocation
                }
                onLocationCleared={
                    clearSelectedLocation
                }
            />

            <JarvisMap
                selectedLocation={
                    selectedLocation
                }
                onLocationSelected={
                    setSelectedLocation
                }
            />
        </div>
    );
}