// Geographic coordinates
export interface Coordinates {
    latitude: number;
    longitude: number;
}


// Search result used by the JARVIS map
export interface LocationResult {
    // Preferred short English name
    name: string;

    // Preferred full English address
    displayName: string;

    // Original local-language short name
    localName: string | null;

    // Original local-language full address
    localDisplayName: string | null;

    // State/province, used to disambiguate same-named places
    region: string | null;

    // Geographic position
    coordinates: Coordinates;
}


// Current map camera state
export interface MapViewState {
    center: Coordinates;
    zoom: number;
}