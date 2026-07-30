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