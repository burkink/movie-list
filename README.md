# Movie List

My personal film log and what to watch next: **[movie-list-tawny-alpha.vercel.app](https://movie-list-tawny-alpha.vercel.app)**

- **Watched**: every film I've seen, with a 👍 for the ones I liked. Sort, filter and scroll through all of them.
- **Recommendations**: two rows, refreshed when I ask for it. *For you* matches films up to 2023 to my taste. *New releases* finds films from 2024 on that are similar to ones I liked recently.
- **Stats**: films per month, genres, decades and directors.
- **[Plot search](https://movie-list-tawny-alpha.vercel.app/search)**: describe a film in your own words and get 15 that fit, with a reason for each.

Anyone can browse and search. Only I can log in, add films with ⌘K, keep a watchlist and dismiss recommendations.

## How it works

```mermaid
flowchart LR
    Browser --> Web["web/: Next.js on Vercel"]
    Web --> DB[("Neon Postgres")]
    Web --> TMDB["TMDB API: search, details, new releases"]
    Web --> API["api/: FastAPI on Cloud Run"]
    Web --> Gemini["Gemini: picks and explains Plot search results"]
    subgraph training["Train model (GitHub Actions, by hand)"]
        ML["MovieLens ratings"] --> ALS["ml/: ALS training"]
    end
    ALS -- "model baked into the image" --> API
    subgraph index["Build Plot index (GitHub Actions, monthly)"]
        Wiki["Wikipedia and Wikidata"] --> Build["search/: Plot index"]
    end
    Build -- "index baked into the image" --> API
```

| Folder | What it is |
| --- | --- |
| [`web/`](web/README.md) | The site: Next.js, Tailwind, Drizzle, Better Auth |
| `api/` | `rec_api`: a stateless service that ranks films for the *For you* row and finds films by plot |
| `ml/` | `movie_recs`: trains the model on MovieLens and holds the scoring code the API uses |
| `search/` | `plot_search`: builds and searches the Plot index for the site's `/search` page ([spec](.scratch/plot-search/spec.md)) |
| `docs/adr/`, `GLOSSARY.md` | Decisions and vocabulary |
| `.scratch/` | Specs and tickets: `site-revamp/` for the site, `plot-search/` for Plot search |

**For you.** An ALS model ([`implicit`](https://github.com/benfred/implicit)) is trained on 32 million MovieLens ratings. On a refresh, the site sends the watched films to the API, which works out a taste profile from them and samples from the best matches. The API stores nothing.

**New releases.** MovieLens ends in October 2023, so newer films come from TMDB's lists of films similar to the ones I liked recently.

**Plot search.** The Plot index holds about 21,500 films with their plots from Wikipedia. The API compares a description with the plots by meaning and by keywords, prefers better-known films unless *Hidden gems* is on, and returns 30 candidates. Gemini picks the 15 that fit best and says why.

- **Limits**: Visitors share one search a minute, and there are 400 searches a day in total, 50 of them kept for me. Opening an example search doesn't count.
- **Without Gemini**: in the EEA, the UK and Switzerland, or when Gemini doesn't answer, results show a passage of the plot instead of a reason.
- **Left out**: films without a long enough plot on English Wikipedia, films with articles in fewer than 10 languages that I haven't watched, and most films from the countries in the [spec](.scratch/plot-search/spec.md) (§5.1).
- **Privacy**: searches aren't stored on the site. On Gemini's free tier, Google may use them to improve its products.

## Run it locally

**The site** needs Node 24+, pnpm and a Neon database. See [`web/README.md`](web/README.md) for the variables, login and tests.

```bash
cd web
pnpm install
cp .env.example .env.local   # then fill it in
pnpm db:migrate
pnpm dev
```

**The model and the API** need [uv](https://docs.astral.sh/uv/). Put `ratings.csv`, `links.csv` and `checksums.txt` from [ml-32m](https://grouplens.org/datasets/movielens/32m/) in `data/movielens/`, then:

```bash
uv sync --all-packages --all-extras
uv run python -m movie_recs.training                  # writes models/ml-32m
REC_API_SECRET=dev MODEL_DIR=models/ml-32m uv run uvicorn rec_api.app:app --port 8080
```

Plot search also needs the Plot index. Building it takes one to two hours the first time, mostly to read Wikipedia at a polite pace:

```bash
uv run python -m plot_search.build.catalogue          # writes data/plot-search
uv run python -m plot_search.build.index
uv run python -m plot_search.build.evaluate           # runs the test searches
```

Then set `PLOT_INDEX_DIR` and `EMBEDDING_MODEL_DIR` as in `api/.env.example`.

To use it from the local site, set `REC_API_URL=http://localhost:8080` and the same `REC_API_SECRET` in `web/.env.local`.

**Checks**, the same as in CI:

```bash
./scripts/lint.sh                                     # Python: ruff and pytest
./scripts/fix.sh                                      # Python: apply ruff's fixes
cd web && pnpm lint && pnpm typecheck && pnpm test    # the site
```

## Workflows

| Workflow | When | What it does |
| --- | --- | --- |
| `pr-checks.yml` | Every pull request | Lint and tests for Python and the site, a dependency audit, and a browser test against a throwaway database |
| `train-model.yml` | By hand | Trains on MovieLens, publishes the model image, then deploys the API with it |
| `build-plot-index.yml` | On the 1st of each month, started by the site, or by hand | Adds new films to the Plot index, runs the test searches, publishes it as a [release](https://github.com/burkink/movie-list/releases), then deploys the API with it |
| `deploy-api.yml` | API changes on `main`, after the two above, or by hand | Builds the API image, deploys it to Cloud Run and checks it |

To go back to an earlier Plot index, run `deploy-api.yml` by hand with its version: the release's name without `plot-index-`. Later deploys keep it until another version is named, or until the next monthly build. The latest three releases are kept.

### Monthly Plot index

Vercel calls the site's `/api/cron/build-plot-index` on the 1st of each month (`schedules` in [`web/vercel.json`](web/vercel.json)), which starts `build-plot-index.yml` on GitHub. The run adds the films the live index doesn't have yet and takes about 15 minutes, mostly to find films on Wikidata. The films it has keep their plots and themes; only their popularity, the number of Wikipedia languages, is updated. The index also lists the films that had no usable plot. Those over three years old aren't read again; the newer ones are, because their plot often comes later.

It publishes nothing, and the live index stays, when the new one:

- finds under 80% of the films the test searches expect,
- finds fewer of them than the live index, or
- has over 5% fewer films than the live index.

The run's summary says which. If the new index is fine anyway, for example after leaving out more countries, run the workflow by hand and untick the comparison; the 80% still counts.

**Building everything again.** Run the workflow by hand and tick **rebuild**. This takes two to three hours. It is needed after a change to the rules for films, plots, themes or passages in `search/`, and it is the only way to pick up plots that were rewritten on Wikipedia since the film was added or left out, or to drop a film.

When the live index is over 6 weeks old, the Owner sees a note above the recommendations.

**The token.** The site starts the workflow with `GITHUB_WORKFLOW_TOKEN`, which expires. To create or replace it:

1. On GitHub: Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. Choose **Only select repositories** with this one, and under Repository permissions **Actions: Read and write**. Nothing else.
2. In the Vercel project's settings, save it as `GITHUB_WORKFLOW_TOKEN` for Production only, then redeploy, because a running deployment keeps the old value.
3. Vercel project → Schedules → `build-plot-index` → Run Schedule. A new run should appear under [Actions](https://github.com/burkink/movie-list/actions/workflows/build-plot-index.yml). A second start waits for the first; cancel it if you don't need it.
4. Delete the old token on GitHub, and put the new expiry date in your calendar.

Vercel builds the site: a preview for each pull request, production from `main`. It also runs daily jobs that keep TMDB details and the example Plot searches fresh, and the monthly one above.

## Free-tier setup

Everything runs on free plans; the only card on file is Google's.

| Service | Used for | Setup |
| --- | --- | --- |
| Vercel Hobby | The site and its scheduled jobs | Project with root `web/`; variables in [`web/.env.example`](web/.env.example) |
| Neon Free | Postgres | A production and a dev branch, plus a separate empty project for the browser test |
| Google Cloud Run and Artifact Registry | The API and its images | `./scripts/setup_gcp.sh` walks through it, with a $1 budget alert |
| GitHub Actions | CI, training, deploys | Variables `GCP_*` and `NEON_E2E_PROJECT_ID`; secrets `REC_API_SECRET`, `TMDB_API_KEY`, `NEON_E2E_API_KEY` |
| Gemini API, free tier | Picks and explains Plot search results, outside the EEA, the UK and Switzerland ([ADR 0007](docs/adr/0007-gemini-free-tier-for-public-search.md)) | A key from a project without billing, on Vercel |
| TMDB API | Search, details, posters | A free key for non-commercial use |

## Credits

Plot search uses text from [Wikipedia](https://en.wikipedia.org/), written by its contributors and licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See [`search/ATTRIBUTION.md`](search/ATTRIBUTION.md).

This product uses the TMDB API but is not endorsed or certified by [TMDB](https://www.themoviedb.org/).

Recommendations are trained on [MovieLens](https://grouplens.org/datasets/movielens/): F. Maxwell Harper and Joseph A. Konstan. 2015. The MovieLens Datasets: History and Context. *ACM Transactions on Interactive Intelligent Systems* 5, 4, Article 19.

The first version of this project, a Streamlit app with its data files, is kept under the git tag `legacy/streamlit`.
