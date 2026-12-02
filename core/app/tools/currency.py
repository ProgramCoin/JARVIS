# Live exchange rates via Frankfurter (ECB-sourced, free, no API key).
# api.frankfurter.app now 301-redirects to api.frankfurter.dev; calling
# the .dev host directly avoids the extra hop.

import httpx


async def convert_currency(
    amount: float,
    from_currency: str,
    to_currency: str,
) -> dict:
    from_code = from_currency.strip().upper()
    to_code = to_currency.strip().upper()

    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(
            "https://api.frankfurter.dev/v1/latest",
            params={
                "amount": amount,
                "from": from_code,
                "to": to_code,
            },
        )

    if response.status_code == 404:
        return {"error": f"Unknown currency code: '{from_code}' or '{to_code}'."}

    response.raise_for_status()
    data = response.json()

    converted = data.get("rates", {}).get(to_code)

    if converted is None:
        return {"error": f"No exchange rate available for '{to_code}'."}

    return {
        "amount": amount,
        "from_currency": from_code,
        "to_currency": to_code,
        "converted": converted,
        "date": data.get("date"),
    }
