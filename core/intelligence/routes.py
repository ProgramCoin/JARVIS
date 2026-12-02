import httpx
from fastapi import APIRouter, HTTPException, Query, status

from .schemas import LocationResult
from .service import maps_service


router = APIRouter(
    prefix="/maps",
    tags=["maps"],
)


@router.get(
    "/search",
    response_model=list[LocationResult],
)
async def search_location(
    q: str = Query(
        ...,
        min_length=2,
        max_length=200,
        description="City, landmark, business or address",
    ),
) -> list[LocationResult]:
    try:
        return await maps_service.search(q)

    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="The map provider timed out.",
        ) from exc

    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The map provider returned an error.",
        ) from exc

    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="JARVIS could not reach the map provider.",
        ) from exc


@router.get(
    "/reverse",
    response_model=LocationResult,
)
async def reverse_location(
    lat: float = Query(
        ...,
        ge=-90,
        le=90,
        description="Latitude of the clicked map point",
    ),
    lon: float = Query(
        ...,
        ge=-180,
        le=180,
        description="Longitude of the clicked map point",
    ),
) -> LocationResult:
    try:
        result = await maps_service.reverse(lat, lon)

        if result is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No known location was found at that point.",
            )

        return result

    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="The map provider timed out.",
        ) from exc

    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The map provider returned an error.",
        ) from exc

    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="JARVIS could not reach the map provider.",
        ) from exc


# Same as /reverse, but scoped to country level (or US state level —
# see MapsService.reverse_region) rather than city level. Used when the
# map is zoomed out too far for a city-level target to mean anything.
@router.get(
    "/reverse-region",
    response_model=LocationResult,
)
async def reverse_location_region(
    lat: float = Query(
        ...,
        ge=-90,
        le=90,
        description="Latitude at the center of the map view",
    ),
    lon: float = Query(
        ...,
        ge=-180,
        le=180,
        description="Longitude at the center of the map view",
    ),
) -> LocationResult:
    try:
        result = await maps_service.reverse_region(lat, lon)

        if result is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No known location was found at that point.",
            )

        return result

    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="The map provider timed out.",
        ) from exc

    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The map provider returned an error.",
        ) from exc

    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="JARVIS could not reach the map provider.",
        ) from exc