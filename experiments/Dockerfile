# Linux environment for the M3 detection experiments. Windows Smart App Control blocks some of
# scikit-learn's unsigned DLLs on the development laptop; a container avoids that and gives every
# machine the same environment. The repository is mounted at /repo at run time:
#
#   docker build -t forgesight-experiments experiments
#   docker run --rm -v "${PWD}:/repo" forgesight-experiments python train_detectors.py
FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /usr/local/bin/uv

# git records the commit a model was trained or evaluated at. The settings make a checkout made
# on Windows (CRLF line endings, no file modes) look clean inside the container.
RUN apt-get update \
    && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/* \
    && git config --system --add safe.directory /repo \
    && git config --system core.autocrlf true \
    && git config --system core.fileMode false

ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PATH=/opt/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /build
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

WORKDIR /repo/experiments
