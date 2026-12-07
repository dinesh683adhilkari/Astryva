"""HTTP API for the calculation service.

Called only by the Next.js server (service-to-service). Authenticated with a shared secret in
the ``X-Astro-Service-Key`` header. In production the key is mandatory.
"""

from __future__ import annotations

import hmac
import logging
import os
import time as _time
from datetime import date, datetime, time, timezone
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from .ayanamsa import AyanamsaName
from .chart import ChartSettings, HouseSystem, NodeType, birth_chart, sidereal_positions
from .constants import ENGINE_NAME, ENGINE_VERSION
from .dasha import DashaYear, active_periods, vimshottari
from .ephemeris import MAX_SUPPORTED, MIN_SUPPORTED, OutOfRangeError, default_provider
from .panchang import panchang
from .timeconv import TimeConversionError, get_zone, local_to_utc

log = logging.getLogger("astro")
ENV = os.environ.get("ASTRO_ENV", "development")
SERVICE_KEY = os.environ.get("ASTRO_SERVICE_KEY", "")

if ENV == "production" and len(SERVICE_KEY) < 32:
    raise RuntimeError("ASTRO_SERVICE_KEY (>= 32 chars) is required when ASTRO_ENV=production")


def require_key(x_astro_service_key: Annotated[str | None, Header()] = None) -> None:
    if not SERVICE_KEY:
        return  # development without a key configured
    if not x_astro_service_key or not hmac.compare_digest(x_astro_service_key, SERVICE_KEY):
        raise HTTPException(status_code=401, detail={"code": "unauthorized", "message": "Invalid service key"})


app = FastAPI(
    title="Astryva Astrology Calculation Service",
    version=ENGINE_VERSION,
    docs_url=None if ENV == "production" else "/docs",
    redoc_url=None,
    openapi_url=None if ENV == "production" else "/openapi.json",
)


@app.middleware("http")
async def timing(request: Request, call_next):
    start = _time.perf_counter()
    response = await call_next(request)
    ms = (_time.perf_counter() - start) * 1000
    response.headers["Server-Timing"] = f"calc;dur={ms:.1f}"
    log.info("%s %s %s %.1fms", request.method, request.url.path, response.status_code, ms)
    return response


@app.exception_handler(TimeConversionError)
async def _tz_error(_: Request, exc: TimeConversionError):
    return JSONResponse(status_code=422, content={"detail": {"code": exc.code, "message": str(exc), **exc.details}})


@app.exception_handler(OutOfRangeError)
async def _range_error(_: Request, exc: OutOfRangeError):
    return JSONResponse(status_code=422, content={"detail": {"code": "date_out_of_range", "message": str(exc)}})


# ---- schemas ---------------------------------------------------------------------------------
class Settings(BaseModel):
    ayanamsa: AyanamsaName = AyanamsaName.LAHIRI
    node_type: NodeType = NodeType.MEAN
    house_system: HouseSystem = HouseSystem.WHOLE_SIGN

    def to_engine(self) -> ChartSettings:
        return ChartSettings(self.ayanamsa, self.node_type, self.house_system)


class Place(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    timezone: str = Field(min_length=1, max_length=64)

    @field_validator("timezone")
    @classmethod
    def _valid_tz(cls, v: str) -> str:
        get_zone(v)
        return v


class BirthInput(Place):
    date: date
    time: time
    fold: int | None = Field(default=None, ge=0, le=1, description="Disambiguates repeated local times")
    settings: Settings = Settings()

    @field_validator("date")
    @classmethod
    def _date_range(cls, v: date) -> date:
        if not (MIN_SUPPORTED.date() <= v <= MAX_SUPPORTED.date()):
            raise ValueError(f"date must be between {MIN_SUPPORTED.year} and {MAX_SUPPORTED.year}")
        return v


class DashaInput(BirthInput):
    depth: int = Field(default=2, ge=1, le=3)
    year: DashaYear = DashaYear.JULIAN
    at: datetime | None = Field(default=None, description="Instant for the active period chain; default now")


class InstantInput(Place):
    instant: datetime | None = Field(default=None, description="Timezone-aware instant; default now")
    settings: Settings = Settings()

    @field_validator("instant")
    @classmethod
    def _aware(cls, v: datetime | None) -> datetime | None:
        if v is not None and v.tzinfo is None:
            raise ValueError("instant must include a UTC offset")
        return v


def _resolve(body: BirthInput):
    return local_to_utc(body.date, body.time, body.timezone, body.fold)


def _time_block(rt) -> dict:
    return {
        "local": rt.local.isoformat(),
        "utc": rt.utc.isoformat(),
        "utc_offset_minutes": rt.utc_offset_minutes,
        "timezone": rt.timezone,
        "was_ambiguous": rt.was_ambiguous,
    }


# ---- routes ----------------------------------------------------------------------------------
@app.get("/health")
def health() -> dict:
    p = default_provider()
    return {"status": "ok", "engine": ENGINE_NAME, "version": ENGINE_VERSION, "ephemeris": p.name}


@app.post("/v1/chart", dependencies=[Depends(require_key)])
def chart(body: BirthInput) -> dict:
    rt = _resolve(body)
    result = birth_chart(rt.utc, body.latitude, body.longitude, body.settings.to_engine())
    result["birth_time"] = _time_block(rt)
    return result


@app.post("/v1/dasha", dependencies=[Depends(require_key)])
def dasha(body: DashaInput) -> dict:
    rt = _resolve(body)
    planets, _, _ = sidereal_positions(rt.utc, body.settings.to_engine())
    res = vimshottari(planets["Moon"]["longitude"], rt.utc, body.year, body.depth)
    at = (body.at or datetime.now(timezone.utc)).astimezone(timezone.utc)
    return {
        "system": "vimshottari",
        "year_length": body.year.value,
        "moon_nakshatra": res.moon_nakshatra,
        "first_lord": res.first_lord,
        "balance_at_birth_years": round(res.balance_years, 6),
        "active_at": at.isoformat(),
        "active": [{"lord": p.lord, "level": p.level, "start": p.start.isoformat(), "end": p.end.isoformat()}
                   for p in active_periods(res.periods, at)],
        "periods": [p.to_dict() for p in res.periods],
        "birth_time": _time_block(rt),
    }


@app.post("/v1/panchang", dependencies=[Depends(require_key)])
def panchang_route(body: InstantInput) -> dict:
    when = (body.instant or datetime.now(timezone.utc)).astimezone(timezone.utc)
    return panchang(when, body.latitude, body.longitude, body.timezone, body.settings.to_engine())


@app.post("/v1/transits", dependencies=[Depends(require_key)])
def transits(body: InstantInput) -> dict:
    when = (body.instant or datetime.now(timezone.utc)).astimezone(timezone.utc)
    planets, _, meta = sidereal_positions(when, body.settings.to_engine())
    return {"instant_utc": when.isoformat(), "planets": list(planets.values()),
            "calculation": {"settings": body.settings.model_dump(mode="json"), **meta}}
