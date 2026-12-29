import re
import zlib

from app.modules.knowledge.embeddings import EmbeddingUnavailable

DIMENSIONS = 64


class FakeEmbedder:
    """Deterministic stand-in for Ollama: a bag of hashed words, so shared words mean similar
    vectors. Records how many texts it embedded."""

    def __init__(self, model: str = "fake-embed") -> None:
        self.model = model
        self.embedded = 0

    def _vector(self, text: str) -> list[float]:
        vector = [0.0] * DIMENSIONS
        for word in re.findall(r"[a-z]+", text.lower()):
            vector[zlib.crc32(word.encode()) % DIMENSIONS] += 1.0
        return vector

    def documents(self, texts):
        self.embedded += len(texts)
        return [self._vector(t) for t in texts]

    def query(self, text):
        return self._vector(text)


class DownEmbedder:
    model = "down-embed"

    def documents(self, texts):
        raise EmbeddingUnavailable("Ollama is not running")

    def query(self, text):
        raise EmbeddingUnavailable("Ollama is not running")
