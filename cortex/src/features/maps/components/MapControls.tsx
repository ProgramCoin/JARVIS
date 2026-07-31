// React utilities
import {
    type ChangeEvent,
    type FormEvent,
    useState,
} from "react";


// Map search service
import {
    searchLocation,
} from "../services/mapsApi";


// Map feature types
import type {
    LocationResult,
} from "../types/maps";


interface MapControlsProps {
    onLocationSelected: (
        location: LocationResult,
    ) => void;

    onLocationCleared: () => void;
}


// Normalize location text before comparison
function normalizeText(
    value: string | null,
) {
    return (
        value
            ?.trim()
            .replace(/\s+/g, " ")
            .toLocaleLowerCase() ?? ""
    );
}


// Determine whether localized text adds new information
function isDifferentText(
    englishValue: string,
    localValue: string | null,
) {
    if (!localValue?.trim()) {
        return false;
    }

    return (
        normalizeText(englishValue) !==
        normalizeText(localValue)
    );
}


// Build a stable result identifier
function buildLocationKey(
    location: LocationResult,
) {
    return [
        location.coordinates.latitude,
        location.coordinates.longitude,
    ].join(":");
}


// Search and select tactical map locations
export function MapControls({
    onLocationSelected,
    onLocationCleared,
}: MapControlsProps) {
    // Store the active search query
    const [query, setQuery] =
        useState("");


    // Store returned locations
    const [results, setResults] =
        useState<LocationResult[]>([]);


    // Store the active selected result
    const [activeLocationKey, setActiveLocationKey] =
        useState<string | null>(null);


    // Store whether the database panel is retracted
    const [isCollapsed, setIsCollapsed] =
        useState(false);


    // Store request state
    const [isLoading, setIsLoading] =
        useState(false);


    // Store search errors
    const [error, setError] =
        useState<string | null>(null);


    // Clear the current search and selected target
    function clearSearchState(): void {
        setResults([]);
        setError(null);
        setActiveLocationKey(null);
        setIsCollapsed(false);

        onLocationCleared();
    }


    // Keep map state synchronized with the search field
    function handleQueryChange(
        event: ChangeEvent<HTMLInputElement>,
    ): void {
        const nextQuery =
            event.target.value;

        setQuery(nextQuery);

        if (!nextQuery.trim()) {
            clearSearchState();
        }
    }


    // Select a location and retract the panel
    function selectLocation(
        location: LocationResult,
    ): void {
        setActiveLocationKey(
            buildLocationKey(location),
        );

        setQuery(
            location.name,
        );

        onLocationSelected(location);
        setIsCollapsed(true);
    }


    // Search for the submitted location
    async function handleSubmit(
        event: FormEvent<HTMLFormElement>,
    ): Promise<void> {
        event.preventDefault();

        const trimmedQuery =
            query.trim();

        if (trimmedQuery.length < 2) {
            return;
        }

        setIsCollapsed(false);
        setIsLoading(true);
        setError(null);
        setActiveLocationKey(null);

        try {
            const locations =
                await searchLocation(
                    trimmedQuery,
                );

            setResults(locations);

            if (locations.length === 0) {
                onLocationCleared();

                setError(
                    "No matching location signatures were found.",
                );
            }

            if (locations.length === 1) {
                selectLocation(
                    locations[0],
                );
            }
        } catch (caughtError) {
            const message =
                caughtError instanceof Error
                    ? caughtError.message
                    : "Location search failed.";

            setError(message);
            setResults([]);
            setActiveLocationKey(null);

            onLocationCleared();
        } finally {
            setIsLoading(false);
        }
    }


    return (
        <aside
            className={[
                "map-controls",
                isCollapsed
                    ? "map-controls--collapsed"
                    : "",
            ].join(" ")}
        >
            <button
                type="button"
                className="map-controls__toggle"
                onClick={() =>
                    setIsCollapsed(
                        (current) => !current,
                    )
                }
                aria-expanded={!isCollapsed}
                aria-controls="jarvis-location-database-body"
            >
                <span className="map-controls__toggle-copy">
                    <span className="map-controls__eyebrow">
                        JARVIS NAVIGATION
                    </span>

                    <span className="map-controls__title">
                        Location Database
                    </span>
                </span>

                <span className="map-controls__toggle-status">
                    <span
                        className={[
                            "map-controls__status",
                            isLoading
                                ? "map-controls__status--active"
                                : "",
                        ].join(" ")}
                    >
                        <span aria-hidden="true" />

                        {
                            isLoading
                                ? "SCANNING"
                                : "ONLINE"
                        }
                    </span>

                    <span
                        className="map-controls__chevron"
                        aria-hidden="true"
                    >
                        {
                            isCollapsed
                                ? "+"
                                : "−"
                        }
                    </span>
                </span>
            </button>

            <div
                id="jarvis-location-database-body"
                className="map-controls__body"
                aria-hidden={isCollapsed}
            >
                <form
                    className="map-controls__form"
                    onSubmit={handleSubmit}
                >
                    <label htmlFor="jarvis-location-search">
                        Search coordinates or location
                    </label>

                    <div className="map-search-row">
                        <div className="map-search-row__field">
                            <span
                                className="map-search-row__glyph"
                                aria-hidden="true"
                            >
                                +
                            </span>

                            <input
                                id="jarvis-location-search"
                                type="search"
                                value={query}
                                onChange={handleQueryChange}
                                placeholder="Austin, Texas"
                                autoComplete="off"
                                spellCheck="false"
                                tabIndex={
                                    isCollapsed
                                        ? -1
                                        : 0
                                }
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={
                                isLoading ||
                                query.trim().length < 2
                            }
                            tabIndex={
                                isCollapsed
                                    ? -1
                                    : 0
                            }
                        >
                            {
                                isLoading
                                    ? "Scanning"
                                    : "Scan"
                            }
                        </button>
                    </div>
                </form>

                {error && (
                    <p
                        className="map-controls__error"
                        role="alert"
                    >
                        {error}
                    </p>
                )}

                {results.length > 0 && (
                    <div className="map-controls__results-shell">
                        <div className="map-controls__results-heading">
                            <span>
                                Matched signatures
                            </span>

                            <span>
                                {
                                    results.length
                                        .toString()
                                        .padStart(
                                            2,
                                            "0",
                                        )
                                }
                            </span>
                        </div>

                        <ul className="map-search-results">
                            {
                                results.map(
                                    (
                                        location,
                                        index,
                                    ) => {
                                        const key =
                                            buildLocationKey(
                                                location,
                                            );

                                        const isActive =
                                            key ===
                                            activeLocationKey;

                                        const showLocalDisplayName =
                                            isDifferentText(
                                                location.displayName,
                                                location.localDisplayName,
                                            );

                                        const showLocalName =
                                            !showLocalDisplayName &&
                                            isDifferentText(
                                                location.name,
                                                location.localName,
                                            );

                                        return (
                                            <li key={key}>
                                                <button
                                                    type="button"
                                                    className={
                                                        isActive
                                                            ? "is-active"
                                                            : undefined
                                                    }
                                                    onClick={() =>
                                                        selectLocation(
                                                            location,
                                                        )
                                                    }
                                                    tabIndex={
                                                        isCollapsed
                                                            ? -1
                                                            : 0
                                                    }
                                                >
                                                    <span className="map-search-results__index">
                                                        {
                                                            (
                                                                index +
                                                                1
                                                            )
                                                                .toString()
                                                                .padStart(
                                                                    2,
                                                                    "0",
                                                                )
                                                        }
                                                    </span>

                                                    <span className="map-search-results__content">
                                                        <strong>
                                                            {
                                                                location.name
                                                            }
                                                        </strong>

                                                        <span className="map-search-results__address">
                                                            {
                                                                location.displayName
                                                            }
                                                        </span>

                                                        {
                                                            (
                                                                showLocalDisplayName ||
                                                                showLocalName
                                                            ) && (
                                                                <span className="map-search-results__local-block">
                                                                    <span className="map-search-results__local-label">
                                                                        Local designation
                                                                    </span>

                                                                    <span className="map-search-results__local-address">
                                                                        {
                                                                            showLocalDisplayName
                                                                                ? location.localDisplayName
                                                                                : location.localName
                                                                        }
                                                                    </span>
                                                                </span>
                                                            )
                                                        }
                                                    </span>

                                                    <span
                                                        className="map-search-results__lock"
                                                        aria-hidden="true"
                                                    >
                                                        {
                                                            isActive
                                                                ? "LOCKED"
                                                                : "TARGET"
                                                        }
                                                    </span>
                                                </button>
                                            </li>
                                        );
                                    },
                                )
                            }
                        </ul>
                    </div>
                )}
            </div>
        </aside>
    );
}