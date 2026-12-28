# The recommendations API with a trained model baked in (ADR 0004). Build it from the repo root:
#
#   docker build -f api/Dockerfile --build-arg MODEL_IMAGE=model -t rec-api .
ARG MODEL_IMAGE
FROM ${MODEL_IMAGE} AS model

FROM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never UV_PROJECT_ENVIRONMENT=/app/.venv
WORKDIR /src
# Third-party packages first, so a code change reuses this layer.
COPY pyproject.toml uv.lock ./
COPY api/pyproject.toml api/
COPY ml/pyproject.toml ml/
COPY search/pyproject.toml search/
RUN uv sync --locked --no-dev --package rec-api --no-install-workspace
COPY api/src api/src
COPY ml/src ml/src
COPY search/src search/src
RUN uv sync --locked --no-dev --package rec-api --no-editable

FROM python:3.12-slim
RUN useradd --system --no-create-home app
COPY --from=build /app/.venv /app/.venv
COPY --from=model / /model
# Cloud Run gives the container one CPU, so more BLAS threads only add overhead.
ENV PATH=/app/.venv/bin:$PATH MODEL_DIR=/model OPENBLAS_NUM_THREADS=1 PYTHONUNBUFFERED=1
USER app
CMD ["sh", "-c", "exec uvicorn rec_api.app:app --host 0.0.0.0 --port ${PORT:-8080}"]
