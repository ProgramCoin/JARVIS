import { useEffect, useState } from "react";

import {
    addPlace,
    type DistanceFromHome,
    distanceFromHome,
    listPlaces,
    type Place,
    setHomePlace,
    type Weather,
    weatherAt,
} from "../../../services/personalApi";
import type { LocationResult } from "../types/maps";

import "./target-extras.css";


// Extra rows for the map's target panel: current weather at the target,
// distance and drive time from home, and buttons to save the place or
// make it home. Saved places show as pins on the map (SavedPlacePins).
export function TargetExtras({
    location,
    onPlacesChanged,
}: {
    location: LocationResult;
    onPlacesChanged: () => void;
}) {
    const { latitude, longitude } = location.coordinates;

    const [weather, setWeather] = useState<Weather | null>(null);
    const [distance, setDistance] = useState<DistanceFromHome | null>(null);
    const [saved, setSaved] = useState<Place | null>(null);
    const [message, setMessage] = useState<string | null>(null);

    useEffect(() => {
        const controller = new AbortController();

        weatherAt(latitude, longitude, location.name, controller.signal)
            .then(setWeather)
            .catch(() => setWeather(null));

        distanceFromHome(latitude, longitude, controller.signal)
            .then(setDistance)
            .catch(() => setDistance(null));

        // Already saved? (within ~100 m)
        listPlaces()
            .then((places) =>
                setSaved(
                    places.find(
                        (place) =>
                            Math.abs(place.latitude - latitude) < 0.001 &&
                            Math.abs(place.longitude - longitude) < 0.001,
                    ) ?? null,
                ),
            )
            .catch(() => undefined);

        return () => controller.abort();
    }, [latitude, longitude, location.name]);

    async function save(asHome: boolean): Promise<void> {
        try {
            const place = saved
                ? asHome
                    ? await setHomePlace(saved.id)
                    : saved
                : await addPlace({
                      name: location.name,
                      latitude,
                      longitude,
                      isHome: asHome,
                  });

            setSaved(place);
            setMessage(asHome ? "Set as home." : "Saved.");
            onPlacesChanged();

            if (asHome) {
                setDistance({ home: place.name, straightLineMiles: 0 });
            }
        } catch (saveError) {
            setMessage(saveError instanceof Error ? saveError.message : "Couldn't save.");
        }
    }

    return (
        <div className="target-extras">
            {weather && (
                <div className="target-extras__row">
                    <span className="target-extras__label">Weather</span>
                    <span>
                        <strong>{Math.round(weather.temperature_f ?? 0)}°F</strong>{" "}
                        {weather.condition} · H {Math.round(weather.high_f_today ?? 0)}° L{" "}
                        {Math.round(weather.low_f_today ?? 0)}° · wind{" "}
                        {Math.round(weather.wind_mph ?? 0)} mph
                    </span>
                </div>
            )}

            <div className="target-extras__row">
                <span className="target-extras__label">From home</span>
                <span>
                    {distance === null
                        ? "…"
                        : distance.home === null
                            ? "No home set — save a place as home"
                            : distance.straightLineMiles === 0
                                ? "This is home"
                                : distance.drivingMiles !== undefined
                                    ? `${distance.drivingMiles} mi drive · ${distance.drivingMinutes} min`
                                    : `${distance.straightLineMiles} mi straight line`}
                </span>
            </div>

            <div className="target-extras__actions">
                <button
                    type="button"
                    onClick={() => void save(false)}
                    disabled={saved !== null}
                >
                    {saved ? "Saved" : "Save place"}
                </button>
                <button
                    type="button"
                    onClick={() => void save(true)}
                    disabled={saved?.isHome === true}
                >
                    {saved?.isHome ? "Home" : "Set as home"}
                </button>

                {message && <span className="target-extras__message">{message}</span>}
            </div>
        </div>
    );
}
