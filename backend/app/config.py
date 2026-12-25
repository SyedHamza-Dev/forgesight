from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    # Restricted account used by the application.
    database_url: SecretStr
    # Owner account, used only by migrations.
    migration_database_url: SecretStr | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
