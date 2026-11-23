from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Household = Literal["children", "older adult", "asthma or heart/lung condition", "outdoor worker"]
Routine = Literal[
    "school or childcare commute",
    "commute by road or transit",
    "outdoor exercise",
    "cooking on a gas or solid-fuel stove",
    "limited budget or no air purifier",
]
HomeSetup = Literal[
    "no air cleaner; use low-cost steps",
    "a portable HEPA air cleaner",
    "a recirculating air conditioner or HVAC filter",
    "windows that must stay open for ventilation",
]


class Place(BaseModel):
    model_config = ConfigDict(extra="ignore")

    name: str = Field(min_length=1, max_length=80)
    country: str = Field(default="", max_length=80)
    admin1: str | None = Field(default=None, max_length=80)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class HouseholdContext(BaseModel):
    model_config = ConfigDict(extra="ignore")

    household: list[Household] = Field(default_factory=list, max_length=4)
    routines: list[Routine] = Field(default_factory=list, max_length=5)
    home: HomeSetup = "no air cleaner; use low-cost steps"


class CurrentAir(BaseModel):
    model_config = ConfigDict(extra="ignore")

    us_aqi: float | None = Field(default=None, ge=0, le=1000)
    pm2_5: float | None = Field(default=None, ge=0, le=10000)
    pm10: float | None = Field(default=None, ge=0, le=10000)
    time: str | None = Field(default=None, max_length=40)


class HourlyAir(BaseModel):
    model_config = ConfigDict(extra="ignore")

    time: list[str] = Field(default_factory=list, max_length=24)
    us_aqi: list[float | None] = Field(default_factory=list, max_length=24)
    pm2_5: list[float | None] = Field(default_factory=list, max_length=24)


class AirSnapshot(BaseModel):
    model_config = ConfigDict(extra="ignore")

    current: CurrentAir = Field(default_factory=CurrentAir)
    hourly: HourlyAir = Field(default_factory=HourlyAir)
    timezone: str = "auto"


class AssistantRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    place: Place
    air: AirSnapshot | None = None
    context: HouseholdContext


class AdviceAction(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    do: str = Field(min_length=8, max_length=600)
    why_fit: str = Field(min_length=8, max_length=400)
    direct_impact: str = Field(min_length=8, max_length=400)
    impact_type: Literal["Personal exposure", "Shared emissions"]


class PlanOutput(BaseModel):
    summary: str = Field(min_length=8, max_length=350)
    actions: list[AdviceAction] = Field(min_length=3, max_length=5)
    caveat: str = Field(min_length=8, max_length=400)


class SavedPlanInput(PlanOutput):
    city: str = Field(min_length=1, max_length=100)
    aqi: float | None = Field(default=None, ge=0, le=1000)
    pm25: float | None = Field(default=None, ge=0, le=10000)
    forecast_at: str | None = Field(default=None, max_length=40)
