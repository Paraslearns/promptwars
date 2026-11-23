from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[1]
load_dotenv(PROJECT_ROOT / ".env")


class Settings(BaseSettings):
    mongodb_uri: str = "mongodb://127.0.0.1:27017"
    mongo_database: str = "promptwars_clearday"
    mongo_collection: str = "saved_plans"
    openai_api_key: str | None = None
    openai_model: str = "gpt-5-mini"
    frontend_origin: str = "http://127.0.0.1:5173"
    model_config = SettingsConfigDict(env_file=None, extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()
