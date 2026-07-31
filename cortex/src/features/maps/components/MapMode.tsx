// React state utilities
import {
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
            />
        </div>
    );
}