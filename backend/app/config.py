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
    # Local Ollama for embeddings (M4). Optional: without it, search falls back to keywords.
    ollama_url: str = "http://127.0.0.1:11434"
    embedding_model: str = "nomic-embed-text"
    # Local language model for explanations (M5, ADR-0013). Optional: without it an
    # investigation shows the evidence alone.
    llm_model: str = "llama3.2:3b"


@lru_cache
def get_settings() -> Settings:
    return Settings()
