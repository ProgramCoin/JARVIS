import { useEffect, useState } from "react";


export interface DeviceLocation {
    latitude: number;
    longitude: number;
}


const STORAGE_KEY = "jarvis-device-location";


function loadCachedLocation(): DeviceLocation | null {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);

        if (!raw) {
            return null;
        }

        const parsed: unknown = JSON.parse(raw);

        if (
            typeof parsed === "object" &&
            parsed !== null &&
            "latitude" in parsed &&
            typeof parsed.latitude === "number" &&
            "longitude" in parsed &&
            typeof parsed.longitude === "number"
        ) {
            return { latitude: parsed.latitude, longitude: parsed.longitude };
        }

        return null;
    } catch {
        return null;
    }
}


// Resolves the device's real-world position via the browser's
// Geolocation API (the user is prompted for permission the first time).
// Returns the last-known cached position immediately, if any, so the
// map centers correctly on reload without waiting on a fresh fix, then
// refreshes it once the browser responds. Returns null — letting the
// caller fall back to whatever default it prefers — if permission is
// denied or the API is unavailable.
export function useDeviceLocation(): DeviceLocation | null {
    const [location, setLocation] =
        useState<DeviceLocation | null>(loadCachedLocation);

    useEffect(() => {
        if (!("geolocation" in navigator)) {
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (position) => {
                const next: DeviceLocation = {
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                };

                setLocation(next);

                try {
                    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
                } catch {
                    // Not critical — the location just won't be cached
                    // for a faster start next time
                }
            },
            (error) => {
                // Permission denied, unavailable, or timed out — the
                // caller's own default stands in for real position
                console.warn(
                    "JARVIS could not resolve device location:",
                    error.message,
                );
            },
            {
                enableHighAccuracy: false,
                timeout: 10000,
                maximumAge: 5 * 60 * 1000,
            },
        );
    }, []);

    return location;
}
