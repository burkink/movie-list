# The API with everything it reads baked in: the trained model (ADR 0004), and the Plot index with its embedding model
# (ADR 0006). Build it from the repo root:
#
#   docker build -f api/Dockerfile --build-arg MODEL_IMAGE=model \
#     --build-context plot-index=data/plot-search/index/bge-small-en-v1.5 \
#     --build-context embedding-model=data/plot-search/models/bge-small-en-v1.5 -t rec-api .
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
COPY --from=model / /model
COPY --from=embedding-model / /embedding-model
COPY --from=plot-index / /plot-index
COPY --from=build /app/.venv /app/.venv
# Cloud Run gives the container one CPU, so more BLAS threads only add overhead.
ENV PATH=/app/.venv/bin:$PATH OPENBLAS_NUM_THREADS=1 PYTHONUNBUFFERED=1 \
    MODEL_DIR=/model PLOT_INDEX_DIR=/plot-index EMBEDDING_MODEL_DIR=/embedding-model
USER app
CMD ["sh", "-c", "exec uvicorn rec_api.app:app --host 0.0.0.0 --port ${PORT:-8080}"]
