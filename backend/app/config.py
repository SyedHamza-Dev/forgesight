from functools import lru_cache
from pathlib import Path
from typing import Self

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    # Restricted account used by the application.
    database_url: SecretStr
    # Owner account, used only by migrations.
    migration_database_url: SecretStr | None = None
    # Replaces the host in both URLs. Set in compose.yaml, where the database is "db", so that
    # one .env serves both ways of running the backend.
    database_host: str | None = None
    # Local Ollama for embeddings (M4). Optional: without it, search falls back to keywords.
    ollama_url: str = "http://127.0.0.1:11434"
    embedding_model: str = "nomic-embed-text"
    # Local language model for explanations (M5, ADR-0013). Optional: without it an
    # investigation shows the evidence alone.
    llm_model: str = "llama3.2:3b"
    # Open to the internet as a read-only demonstration (ADR-0016). Never set on a computer where
    # people sign in: it closes the password sign-in.
    public_demo: bool = False

    @model_validator(mode="after")
    def use_database_host(self) -> Self:
        if self.database_host:
            self.database_url = _with_host(self.database_url, self.database_host)
            if self.migration_database_url:
                self.migration_database_url = _with_host(
                    self.migration_database_url, self.database_host
                )
        return self


def _with_host(url: SecretStr, host: str) -> SecretStr:
    changed = make_url(url.get_secret_value()).set(host=host)
    return SecretStr(changed.render_as_string(hide_password=False))


@lru_cache
def get_settings() -> Settings:
    return Settings()
