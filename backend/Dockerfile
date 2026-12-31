# The API, the worker and the migrations run from this image (compose.yaml).
FROM python:3.12-slim AS base
COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /usr/local/bin/uv
ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PATH=/opt/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
# Same folder names as the repository, because the code finds its data files from its own path.
WORKDIR /srv/backend
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY alembic.ini ./
COPY app app
COPY migrations migrations
COPY models models
COPY knowledge knowledge
COPY demo demo
COPY investigations investigations
RUN useradd --system --no-create-home forgesight

FROM base AS tests
RUN uv sync --frozen --no-install-project
COPY scripts scripts
COPY tests tests
USER forgesight

# Last, so it is what a plain build makes.
FROM base AS runtime
USER forgesight
