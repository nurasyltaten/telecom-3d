from functools import lru_cache
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Config(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="NEXORA_", env_file=".env", extra="ignore")

    env: Literal["development", "production", "test"] = "development"
    database_url: str = "sqlite+aiosqlite:///./nexora.db"
    redis_url: str | None = None
    # External address, e.g. https://live.example.com. Used for Origin checks.
    public_url: str = "http://localhost:8000"
    # The first account can always be created; later ones only when this is on.
    allow_registration: bool = False
    session_days: int = 14
    log_level: str = "INFO"
    frontend_dist: str = "../frontend/dist"

    @property
    def secure_cookies(self) -> bool:
        return self.public_url.startswith("https://")

    @model_validator(mode="after")
    def _production_rules(self):
        if self.env == "production":
            if self.database_url.startswith("sqlite"):
                raise ValueError("Production requires PostgreSQL: set NEXORA_DATABASE_URL")
            if not self.secure_cookies:
                raise ValueError("Production requires an https:// NEXORA_PUBLIC_URL")
        return self


@lru_cache
def get_config() -> Config:
    return Config()
