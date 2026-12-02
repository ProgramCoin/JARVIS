import { type RefObject, useEffect } from "react";
import * as maplibregl from "maplibre-gl";

import { listPlaces } from "../../../services/personalApi";


// Fired when a place is saved/changed, so the pins redraw
export const PLACES_EVENT = "jarvis:places-changed";


// Shows every saved place (home in amber) as a labelled pin on the map,
// redrawn whenever PLACES_EVENT fires
export function useSavedPlacePins(
    mapRef: RefObject<maplibregl.Map | null>,
    isMapReady: boolean,
): void {
    useEffect(() => {
        const map = mapRef.current;

        if (!map || !isMapReady) {
            return;
        }

        let markers: maplibregl.Marker[] = [];
        let cancelled = false;

        async function draw(): Promise<void> {
            let places;

            try {
                places = await listPlaces();
            } catch {
                return;
            }

            if (cancelled || !map) {
                return;
            }

            markers.forEach((marker) => marker.remove());
            markers = places.map((place) => {
                const element = document.createElement("div");
                element.className = `saved-place-pin${place.isHome ? " saved-place-pin--home" : ""}`;

                const dot = document.createElement("span");
                dot.className = "saved-place-pin__dot";

                const label = document.createElement("span");
                label.className = "saved-place-pin__label";
                label.textContent = place.isHome ? `⌂ ${place.name}` : place.name;

                element.append(dot, label);

                return new maplibregl.Marker({ element, anchor: "top" })
                    .setLngLat([place.longitude, place.latitude])
                    .addTo(map);
            });
        }

        const redraw = () => void draw();

        void draw();
        window.addEventListener(PLACES_EVENT, redraw);

        return () => {
            cancelled = true;
            window.removeEventListener(PLACES_EVENT, redraw);
            markers.forEach((marker) => marker.remove());
        };
    }, [mapRef, isMapReady]);
}
