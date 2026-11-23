import asyncio
import json
import os
import re
import time
from contextlib import asynccontextmanager, suppress
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from openai import AsyncOpenAI, OpenAIError
from pymongo.errors import PyMongoError

from backend import schemas
from backend.config import get_settings
from database import connection as mongo

settings = get_settings()
rate_limits: dict[str, tuple[float, int]] = {}


@asynccontextmanager
async def lifespan(_: FastAPI):
    await mongo.connect()
    retry_task = asyncio.create_task(mongo.reconnect_loop())
    yield
    retry_task.cancel()
    with suppress(asyncio.CancelledError):
        await retry_task
    await mongo.close()


app = FastAPI(title="ClearDay API", version="2.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin, "http://localhost:5173"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)


def enforce_rate_limit(request: Request) -> None:
    now = time.monotonic()
    key = request.client.host if request.client else "local"
    started, count = rate_limits.get(key, (now, 0))
    if now - started > 600:
        started, count = now, 0
    count += 1
    rate_limits[key] = (started, count)
    if len(rate_limits) > 500:
        for address, (stamp, _) in list(rate_limits.items()):
            if now - stamp > 600:
                rate_limits.pop(address, None)
    if count > 10:
        raise HTTPException(status_code=429, detail="Please wait a few minutes before creating another plan.")


@app.get("/api/health")
async def health() -> dict[str, bool]:
    return {"database": mongo.is_connected(), "aiConfigured": bool(settings.openai_api_key)}


@app.get("/api/geocode")
async def geocode(q: str = Query(min_length=2, max_length=80)) -> dict[str, list[dict[str, Any]]]:
    url = "https://geocoding-api.open-meteo.com/v1/search"
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(url, params={"name": q.strip(), "count": 8, "language": "en", "format": "json"})
            response.raise_for_status()
            places = response.json().get("results", [])
            return {
                "results": [
                    {key: place.get(key) for key in ("name", "country", "admin1", "latitude", "longitude")}
                    for place in places
                ]
            }
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(status_code=502, detail="Location search is temporarily unavailable.") from exc


@app.get("/api/air")
async def air_quality(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
) -> dict[str, Any]:
    url = "https://air-quality-api.open-meteo.com/v1/air-quality"
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "current": "us_aqi,pm2_5,pm10",
        "hourly": "us_aqi,pm2_5",
        "forecast_hours": 24,
        "timezone": "auto",
    }
    try:
        async with httpx.AsyncClient(timeout=12) as client:
            response = await client.get(url, params=params)
            response.raise_for_status()
            data = response.json()
            return {
                "current": data.get("current", {}),
                "hourly": data.get("hourly", {}),
                "timezone": data.get("timezone", "auto"),
                "source": "Open-Meteo / CAMS regional model forecast",
            }
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(status_code=502, detail="The regional air-quality forecast is temporarily unavailable.") from exc


def ai_instructions() -> str:
    return (
        "You are ClearDay, a careful public-information assistant helping families and communities make practical "
        "choices on winter smog and urban air pollution. Tailor a short plan to the supplied regional forecast, "
        "household needs, routine, and home setup. The US AQI is a model estimate, not a street-level sensor; "
        "other countries use different AQI scales. If hourly values show a clearly lower-pollution window, name its "
        "local time as a forecast; otherwise do not invent a cleaner hour. Never invent pollutant values, local laws, "
        "school closures, exact exposure reductions, AQI-point changes, or health outcomes. Clearly distinguish personal "
        "exposure from emissions avoided; a single household action does not change city AQI. Above US AQI 150, advise "
        "avoiding outdoor exertion and moving activity indoors where safe. Above 300, advise staying in filtered indoor "
        "air and keeping activity low, with a heat and ventilation safety caveat. Be more cautious for sensitive groups. "
        "Never advise blocking combustion or required ventilation, or closing windows if that creates dangerous heat or "
        "indoor fumes. Do not recommend walking/cycling into polluted air as automatically safer. A HEPA cleaner is "
        "optional, not required. Return 3–5 concise actions. Each action must explain what to do, why it fits, direct "
        "impact, and impact type (`Personal exposure` or `Shared emissions`). Do not diagnose or replace a clinician's "
        "care plan. Return only valid JSON with keys: summary (string), actions (array of objects with title, do, why_fit, "
        "direct_impact, impact_type), caveat (string). Do not ask for names or other sensitive details."
    )


def parse_plan(text: str) -> schemas.PlanOutput:
    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", text)
        if not match:
            raise HTTPException(status_code=502, detail="The assistant returned an unreadable plan.")
        try:
            payload = json.loads(match.group(0))
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=502, detail="The assistant returned an unreadable plan.") from exc
    try:
        return schemas.PlanOutput.model_validate(payload)
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="The assistant returned an incomplete plan.") from exc


@app.post("/api/assistant", response_model=schemas.PlanOutput)
async def create_plan(body: schemas.AssistantRequest, request: Request) -> schemas.PlanOutput:
    if not settings.openai_api_key:
        raise HTTPException(status_code=503, detail="GenAI is not configured on this server.")
    enforce_rate_limit(request)
    context = {
        "place": f"{body.place.name}{', ' + body.place.country if body.place.country else ''}",
        "household": body.context.household,
        "routines": body.context.routines,
        "home": body.context.home,
        "air": body.air.model_dump() if body.air else None,
    }
    try:
        client = AsyncOpenAI(api_key=settings.openai_api_key, timeout=45, max_retries=1)
        response = await client.responses.create(
            model=settings.openai_model,
            instructions=ai_instructions(),
            input=json.dumps(context, ensure_ascii=False),
            max_output_tokens=1100,
            store=False,
        )
        return parse_plan(response.output_text or "")
    except HTTPException:
        raise
    except OpenAIError as exc:
        raise HTTPException(status_code=502, detail="The AI service could not create a plan right now.") from exc


@app.get("/api/plans")
async def get_saved_plans() -> dict[str, list[dict[str, Any]]]:
    if not mongo.is_connected():
        raise HTTPException(status_code=503, detail="MongoDB is not connected. Start MongoDB to view saved plans.")
    try:
        return {"plans": await mongo.list_plans()}
    except PyMongoError as exc:
        raise HTTPException(status_code=500, detail="Saved plans could not be loaded.") from exc


@app.post("/api/plans", status_code=201)
async def create_saved_plan(plan: schemas.SavedPlanInput) -> dict[str, Any]:
    if not mongo.is_connected():
        raise HTTPException(status_code=503, detail="MongoDB is not connected. Start MongoDB to save this plan.")
    doc = {
        "city": plan.city,
        "aqi": plan.aqi,
        "pm25": plan.pm25,
        "forecastAt": plan.forecast_at,
        "summary": plan.summary,
        "actions": [action.model_dump() for action in plan.actions],
        "caveat": plan.caveat,
    }
    try:
        return {"plan": await mongo.save_plan(doc)}
    except PyMongoError as exc:
        raise HTTPException(status_code=500, detail="This plan could not be saved.") from exc


@app.delete("/api/plans/{plan_id}", status_code=200)
async def remove_saved_plan(plan_id: str, response: Response) -> dict[str, bool]:
    if not mongo.is_connected():
        raise HTTPException(status_code=503, detail="MongoDB is not connected.")
    if not re.fullmatch(r"[a-fA-F0-9]{24}", plan_id):
        raise HTTPException(status_code=400, detail="Invalid saved-plan ID.")
    deleted = await mongo.delete_plan(plan_id)
    if not deleted:
        response.status_code = 404
    return {"deleted": deleted}
