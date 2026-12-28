"""`POST /v1/recommendations`, `POST /v1/plot-search` and `GET /health` (site spec §7).

Run locally with:

    REC_API_SECRET=… MODEL_DIR=models/ml-32m uv run uvicorn rec_api.app:app

Plot search also needs `PLOT_INDEX_DIR` and `EMBEDDING_MODEL_DIR` (see `.env.example`). Without them it answers 503.
"""

from __future__ import annotations

import hmac
import json
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from movie_recs.scoring import Model, load_model, recommend
from plot_search.embedding import Embedder
from plot_search.index import Filters, PlotIndex
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

# The most Postgres and TMDB use for an ID. Larger numbers don't fit the index's own column either.
MAX_TMDB_ID = 2**31 - 1


class WatchedFilm(BaseModel):
    model_config = ConfigDict(extra="forbid")

    imdb_id: str = Field(pattern=r"^tt\d{1,10}$")
    liked: bool


class RecommendationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    watched: list[WatchedFilm] = Field(min_length=1, max_length=20_000)
    exclude_tmdb_ids: list[Annotated[int, Field(gt=0)]] = Field(default_factory=list, max_length=50_000)
    n: int = Field(default=12, ge=1, le=50)
    pool_size: int = Field(default=100, ge=1, le=1_000)
    temperature: float = Field(default=0.1, gt=0, le=10)
    seed: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def pool_holds_n(self) -> RecommendationRequest:
        if self.pool_size < self.n:
            raise ValueError("pool_size must be at least n")
        return self


class Item(BaseModel):
    tmdb_id: int
    imdb_id: str
    score: float


class RecommendationResponse(BaseModel):
    model_version: str
    matched_watched: int
    items: list[Item]


class PlotSearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=300)]
    decade: int | None = Field(default=None, ge=1880, le=2100, multiple_of=10)
    genre: str | None = Field(default=None, min_length=1, max_length=50)
    language: str | None = Field(default=None, pattern=r"^[a-z]{2}$")
    hidden_gems: bool = False
    exclude_tmdb_ids: list[Annotated[int, Field(gt=0, le=MAX_TMDB_ID)]] = Field(default_factory=list, max_length=50_000)


class Candidate(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    tmdb_id: int
    title: str
    year: int | None
    plot: str
    passage: str
    article_url: str
    score: float


class PlotSearchResponse(BaseModel):
    plot_index_version: str
    candidates: list[Candidate]


class Health(BaseModel):
    model_version: str
    plot_index_version: str | None = None


def load_plot_index() -> PlotIndex | None:
    """The index in `PLOT_INDEX_DIR`, or None when that isn't set."""
    directory = os.environ.get("PLOT_INDEX_DIR")
    if not directory:
        return None
    model_directory = os.environ.get("EMBEDDING_MODEL_DIR")
    if not model_directory:
        raise RuntimeError("PLOT_INDEX_DIR is set, but EMBEDDING_MODEL_DIR is not.")
    return PlotIndex(directory, Embedder(model_directory, threads=1))  # Cloud Run gives the API one CPU


def require_secret(request: Request, authorization: Annotated[str | None, Header()] = None) -> None:
    expected = f"Bearer {request.app.state.secret}".encode()
    if authorization is None or not hmac.compare_digest(authorization.encode(), expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or wrong secret.",
            headers={"WWW-Authenticate": "Bearer"},
        )


def invalid_body(request: Request, error: RequestValidationError) -> Response:
    """Say what is wrong without repeating what was sent, because the site logs errors and searches must not be logged."""
    detail = [{key: problem[key] for key in ("type", "loc", "msg")} for problem in error.errors()]
    # Escaped to ASCII, so half of a surrogate pair in a field name can't fail here and end up in a crash report.
    return Response(
        json.dumps({"detail": detail}),
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        media_type="application/json",
    )


router = APIRouter()


@router.get("/health", response_model_exclude_none=True)
def health(request: Request) -> Health:
    index: PlotIndex | None = request.app.state.plot_index
    return Health(
        model_version=request.app.state.model.version, plot_index_version=None if index is None else index.version
    )


@router.post("/v1/recommendations", dependencies=[Depends(require_secret)])
def recommendations(body: RecommendationRequest, request: Request) -> RecommendationResponse:
    model: Model = request.app.state.model
    result = recommend(
        model,
        [(film.imdb_id, film.liked) for film in body.watched],
        exclude_tmdb_ids=set(body.exclude_tmdb_ids),
        n=body.n,
        pool_size=body.pool_size,
        temperature=body.temperature,
        seed=body.seed,
    )
    if result.matched_watched == 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="None of the Watched films match MovieLens, so there is no Taste profile to score with.",
        )
    return RecommendationResponse(
        model_version=model.version,
        matched_watched=result.matched_watched,
        items=[Item(tmdb_id=p.tmdb_id, imdb_id=p.imdb_id, score=p.score) for p in result.items],
    )


# Never log the description: the site promises that searches aren't stored.
@router.post("/v1/plot-search", dependencies=[Depends(require_secret)])
def plot_search(body: PlotSearchRequest, request: Request) -> PlotSearchResponse:
    index: PlotIndex | None = request.app.state.plot_index
    if index is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="This API runs without a Plot index."
        )
    matches = index.search(
        body.description,
        Filters(decade=body.decade, genre=body.genre, language=body.language),
        exclude_tmdb_ids=set(body.exclude_tmdb_ids),
        hidden_gems=body.hidden_gems,
    )
    return PlotSearchResponse(
        plot_index_version=index.version, candidates=[Candidate.model_validate(match) for match in matches]
    )


def create_app(model: Model | None = None, secret: str | None = None, plot_index: PlotIndex | None = None) -> FastAPI:
    """Build the app. What isn't passed in is loaded at startup, from the places the environment variables name."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if app.state.secret is None:
            app.state.secret = os.environ.get("REC_API_SECRET") or None
            if app.state.secret is None:
                raise RuntimeError("REC_API_SECRET is not set.")
        if app.state.model is None:
            app.state.model = load_model(os.environ.get("MODEL_DIR", "/model"))
        if app.state.plot_index is None:
            app.state.plot_index = load_plot_index()
        yield

    app = FastAPI(title="Movie List API", lifespan=lifespan, docs_url=None, redoc_url=None)
    app.state.model = model
    app.state.secret = secret
    app.state.plot_index = plot_index
    app.add_exception_handler(RequestValidationError, invalid_body)
    app.include_router(router)
    return app


app = create_app()
