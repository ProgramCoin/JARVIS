# HTTP client
import httpx


# FastAPI imports
from fastapi import (
    APIRouter,
    HTTPException,
    Query,
    status,
)


# Intelligence service and schemas
from .schemas import (
    LocationIntelligenceResponse,
)

from .service import (
    news_intelligence_service,
)


# News intelligence router
router = APIRouter(
    prefix="/intelligence/news",
    tags=[
        "intelligence",
    ],
)


# Return recent intelligence reports for a location
@router.get(
    "",
    response_model=LocationIntelligenceResponse,
)
async def get_location_news(
    location: str = Query(
        ...,
        min_length=2,
        max_length=200,
        description=(
            "English location name used to gather "
            "recent intelligence reports"
        ),
    ),
    region: str | None = Query(
        None,
        min_length=1,
        max_length=100,
        description=(
            "Optional state/province used to disambiguate "
            "the location name"
        ),
    ),
    limit: int = Query(
        8,
        ge=1,
        le=20,
        description="Maximum number of reports",
    ),
) -> LocationIntelligenceResponse:
    try:
        return (
            await news_intelligence_service
            .get_location_intelligence(
                location=location,
                region=region,
                limit=limit,
            )
        )

    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=(
                status.HTTP_504_GATEWAY_TIMEOUT
            ),
            detail=(
                "The intelligence provider timed out."
            ),
        ) from exc

    except httpx.HTTPStatusError as exc:
        provider_status = (
            exc.response.status_code
        )

        if provider_status in {
            401,
            403,
        }:
            detail = (
                "The intelligence provider rejected "
                "the configured API key."
            )

        elif provider_status == 429:
            detail = (
                "The intelligence provider request "
                "limit has been reached."
            )

        else:
            detail = (
                "The intelligence provider returned "
                "an error."
            )

        raise HTTPException(
            status_code=(
                status.HTTP_502_BAD_GATEWAY
            ),
            detail=detail,
        ) from exc

    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=(
                status.HTTP_502_BAD_GATEWAY
            ),
            detail=(
                "JARVIS could not reach the "
                "intelligence provider."
            ),
        ) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=(
                status.HTTP_503_SERVICE_UNAVAILABLE
            ),
            detail=str(
                exc,
            ),
        ) from exc