"""`POST /v1/recommendations` and `GET /healthz` (spec §7).

Run locally with:

    REC_API_SECRET=… MODEL_DIR=models/ml-32m uv run uvicorn rec_api.app:app
"""

from __future__ import annotations

import hmac
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from movie_recs.scoring import Model, load_model, recommend
from pydantic import BaseModel, ConfigDict, Field, model_validator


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


class Health(BaseModel):
    model_version: str


def create_app(model: Model | None = None, secret: str | None = None) -> FastAPI:
    """Build the app. With no arguments, the model and secret come from `MODEL_DIR` and `REC_API_SECRET` at startup."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if app.state.secret is None:
            app.state.secret = os.environ.get("REC_API_SECRET") or None
            if app.state.secret is None:
                raise RuntimeError("REC_API_SECRET is not set.")
        if app.state.model is None:
            app.state.model = load_model(os.environ.get("MODEL_DIR", "/model"))
        yield

    app = FastAPI(title="Movie List recommendations", lifespan=lifespan, docs_url=None, redoc_url=None)
    app.state.model = model
    app.state.secret = secret

    def require_secret(request: Request, authorization: Annotated[str | None, Header()] = None) -> None:
        expected = f"Bearer {request.app.state.secret}".encode()
        if authorization is None or not hmac.compare_digest(authorization.encode(), expected):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Missing or wrong secret.",
                headers={"WWW-Authenticate": "Bearer"},
            )

    @app.get("/healthz")
    def healthz(request: Request) -> Health:
        return Health(model_version=request.app.state.model.version)

    @app.post("/v1/recommendations", dependencies=[Depends(require_secret)])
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

    return app


app = create_app()
