"""Ask a local language model through Ollama (ADR-0013). Optional: without it an investigation
shows the evidence alone."""

import json
import urllib.error
import urllib.request
from typing import Any, Protocol

from app.config import get_settings

TIMEOUT_SECONDS = 300  # one answer takes about 70 s on this laptop's CPU
# Same settings as the model spike: repeatable answers, room for the package, a capped answer.
OPTIONS = {"temperature": 0, "seed": 1, "num_ctx": 4096, "num_predict": 900}


class ExplainerUnavailable(Exception):
    """The model is not reachable or did not answer."""


class Explainer(Protocol):
    model: str

    def answer(self, messages: list[dict[str, str]], schema: dict[str, Any]) -> str:
        """The model's reply to a chat, constrained to the JSON schema."""
        ...


class OllamaExplainer:
    def __init__(self, url: str | None = None, model: str | None = None) -> None:
        settings = get_settings()
        self.url = (url or settings.ollama_url).rstrip("/") + "/api/chat"
        self.model = model or settings.llm_model

    def answer(self, messages: list[dict[str, str]], schema: dict[str, Any]) -> str:
        body = json.dumps(
            {
                "model": self.model,
                "messages": messages,
                "format": schema,
                "stream": False,
                "options": OPTIONS,
                "keep_alive": "10m",
            }
        ).encode()
        request = urllib.request.Request(
            self.url, data=body, method="POST", headers={"Content-Type": "application/json"}
        )
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
                content = json.load(response)["message"]["content"]
        except (
            urllib.error.URLError,
            TimeoutError,
            ConnectionError,
            ValueError,
            KeyError,
            TypeError,
        ) as e:
            raise ExplainerUnavailable(f"{self.model} at {self.url}: {e}") from e
        if not isinstance(content, str):
            raise ExplainerUnavailable(f"{self.model} returned no text")
        return content
