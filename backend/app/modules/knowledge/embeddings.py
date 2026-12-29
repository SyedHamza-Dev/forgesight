"""Turn text into vectors with a local Ollama model. Optional: callers fall back to keywords."""

import json
import math
import urllib.error
import urllib.request
from collections.abc import Sequence
from typing import Protocol

from app.config import get_settings

# nomic-embed-text was trained with these task prefixes; other models get none.
PREFIXES = {"nomic-embed-text": ("search_document: ", "search_query: ")}
TIMEOUT_SECONDS = 60


class EmbeddingUnavailable(Exception):
    """Ollama is not reachable or did not return usable vectors."""


class Embedder(Protocol):
    model: str

    def documents(self, texts: Sequence[str]) -> list[list[float]]: ...

    def query(self, text: str) -> list[float]: ...


class OllamaEmbedder:
    def __init__(self, url: str | None = None, model: str | None = None) -> None:
        settings = get_settings()
        self.url = (url or settings.ollama_url).rstrip("/") + "/api/embed"
        self.model = model or settings.embedding_model
        self._document_prefix, self._query_prefix = PREFIXES.get(self.model, ("", ""))

    def documents(self, texts: Sequence[str]) -> list[list[float]]:
        return self._embed([self._document_prefix + t for t in texts])

    def query(self, text: str) -> list[float]:
        return self._embed([self._query_prefix + text])[0]

    def _embed(self, texts: list[str]) -> list[list[float]]:
        body = json.dumps({"model": self.model, "input": texts}).encode()
        request = urllib.request.Request(
            self.url, data=body, method="POST", headers={"Content-Type": "application/json"}
        )
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
                vectors = json.load(response)["embeddings"]
        except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError, KeyError) as e:
            raise EmbeddingUnavailable(f"{self.model} at {self.url}: {e}") from e
        if len(vectors) != len(texts) or not all(
            v and all(math.isfinite(x) for x in v) for v in vectors
        ):
            raise EmbeddingUnavailable(f"{self.model} returned unusable vectors")
        return vectors


def cosine(a: Sequence[float], b: Sequence[float]) -> float:
    """Similarity of direction, from -1 to 1. Zero vectors give 0."""
    norm = math.hypot(*a) * math.hypot(*b)
    return sum(x * y for x, y in zip(a, b, strict=True)) / norm if norm else 0.0
