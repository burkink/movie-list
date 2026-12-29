# Spec: Movie List site revamp

Status: built and live since 2026-12-25 (tickets 01–18 resolved). Terms in **bold** are defined in [`GLOSSARY.md`](../../GLOSSARY.md). The decisions that are hardest to reverse are recorded as ADRs in [`docs/adr/`](../../docs/adr/).

## 1. Goals and non-goals

**Goals**

- Replace the Streamlit app with a design-led, single-page site in the editorial style of the reference (iamserg.com): sticky anchor nav, large serif headlines with an italic accent, numbered sections, a lot of white space.
- Replace the committed `data/movies_df.parquet` file with a Postgres database that the site updates directly. No more "Add movie" pull requests.
- **Owner** features:
  - Search TMDB by title, then add a **Watched film** or save to the **Watchlist**.
  - **Refresh** recommendations from a button.
  - **Save** (to the Watchlist), **Snooze** ("Not now", 90 days) or mark **Not interested** on any **Recommendation**.
- **Visitors** can browse the watched list, **Liked** verdicts, current Recommendations and stats.
- Run on free tiers ($0; a card on file is acceptable where a provider requires one).
- Move Python tooling from poetry to uv, and from flake8 + isort to ruff.

**Non-goals for v1**

- Accounts for anyone but the Owner. The schema carries a `user_id` column so this stays possible later.
- An RU/EN language switch. The UI is in English; comments stay in whatever language the Owner writes them.
- Numeric ratings. **Liked** stays a yes/no.
- Feeding **Dismissals** back into the model as negative signal.
- A custom domain. The site runs on `*.vercel.app`.

## 2. Decisions at a glance

| Area | Decision | Record |
| --- | --- | --- |
| Migration | Big-bang rewrite. Streamlit keeps running untouched until cutover. | [ADR 0001](../../docs/adr/0001-big-bang-rewrite.md) |
| Frontend | Next.js (App Router) + Tailwind on Vercel Hobby | |
| Database | Neon Postgres (free) | [ADR 0002](../../docs/adr/0002-neon-postgres-with-better-auth.md) |
| Auth | Better Auth with GitHub OAuth, allowlisted to the Owner's GitHub user ID | [ADR 0002](../../docs/adr/0002-neon-postgres-with-better-auth.md) |
| Backend split | Next.js does all reads and writes. A stateless FastAPI service on Cloud Run only scores the **For-you row**. | [ADR 0003](../../docs/adr/0003-stateless-recommendations-api.md) |
| Model | ALS trained in GitHub Actions on MovieLens ml-32m (manual trigger). Factors are built into a private container image. | [ADR 0004](../../docs/adr/0004-model-baked-into-api-image.md) |
| Recommendations | Two rows: **For-you** (ALS) and **New releases** (TMDB, 2024+) | [ADR 0005](../../docs/adr/0005-two-recommendation-rows.md) |
| Film metadata | TMDB only. OMDB and its `imdb_rating` / `box_office` columns are dropped. | |
| Repo | Monorepo: `web/`, `api/`, `ml/`. `api` and `ml` are uv workspace members. | |

## 3. Architecture

```mermaid
flowchart LR
  subgraph Browser
    V[Visitor]
    O[Owner]
  end

  subgraph Vercel["Vercel (Hobby)"]
    W["Next.js app<br/>pages, server actions,<br/>Better Auth"]
  end

  subgraph Neon["Neon (Free)"]
    DB[(Postgres)]
  end

  subgraph GCP["Google Cloud (free tier)"]
    API["FastAPI on Cloud Run<br/>For-you scoring, Plot search"]
    AR[("Artifact Registry<br/>api + model images")]
  end

  subgraph GH["GitHub"]
    CI["Actions: CI, train, deploy"]
  end

  TMDB[(TMDB API + image CDN)]
  ML[(MovieLens ml-32m)]

  V -->|HTML| W
  O -->|HTML + server actions| W
  W <-->|SQL| DB
  W -->|search, details,<br/>similar films| TMDB
  W -->|"POST /v1/recommendations<br/>(shared secret)"| API
  Browser -->|posters| TMDB
  CI -->|download| ML
  CI -->|push images| AR
  AR -->|deploy| API
```

### Components

| Component | Responsibility | Talks to |
| --- | --- | --- |
| `web/`: Next.js on Vercel | Renders every page. Owns all reads and writes. Runs the Better Auth login. Calls TMDB for search, film details and the **New-releases row**. Calls the API for the **For-you row** and **Plot search**. | Neon, TMDB, API |
| `api/`: FastAPI on Cloud Run | Given watched IMDb IDs, **Liked** flags and exclusions, computes the **Taste profile** against the item factors and returns a ranked, sampled list. Also finds **Films** by plot in the **Plot index** ([Plot search spec](../plot-search/spec.md)). No database, no TMDB. | nothing |
| `ml/`: Python package + training workflow | Trains ALS on ml-32m, exports item factors plus the MovieLens ID ↔ IMDb/TMDB ID map, and builds the model image. | MovieLens |
| Neon Postgres | The source of truth for **Films**, **Watched films**, the **Watchlist**, **Dismissals** and **Batches** | |
| GitHub Actions | CI on PRs, the manual training and Plot index workflows, and API deploys | Artifact Registry, Cloud Run |

### Rendering and caching

- The public page (`/`) and the film pages (`/film/[tmdbId]`) are rendered on the server and cached. Every mutating server action calls `revalidateTag`/`revalidatePath`, so Visitors always get cached HTML and never wait for Neon to wake.
- Owner-only UI (the Watchlist section, the Save / Watched / Not now / Not interested / Edit buttons, ⌘K search) is a client component. It renders only when the session belongs to the Owner and loads its data through server actions. This keeps the public HTML cacheable and identical for every Visitor.
- A Film without a `poster_path` renders as a **poster placeholder card**: same 2:3 shape, the title in the display serif and the year, on a muted background. This applies everywhere posters appear (recommendation rows, Watchlist, Watched, search results, film page).
- Posters load straight from TMDB's image CDN at TMDB's own sizes (`w185`/`w342`/`w500`), with `next/image` set to `unoptimized` for that host. This keeps the site inside Vercel's image-optimisation quota.

## 4. Pages and UX

### `/`: the main page

Sticky top nav: site name, links (Recommendations, Watched and About jump to sections of `/`; Plot search opens `/search` and Stats opens `/stats`) and, on the right, the theme toggle plus a **Log in** button or a ⌘K search hint for the Owner. The theme follows the system setting, with dark as the default. Typography: a serif display face with an italic accent (Instrument Serif or Fraunces) for headlines, Inter for body text.

| # | Section | Visitor sees | Owner also sees |
| --- | --- | --- | --- |
| | **Hero** | Headline, intro (placeholder copy for the Owner to write) | |
| 01 | **Recommendations** | Two poster rows: **For you** and **New releases**, each labelled "refreshed X ago" | **Refresh** button (refreshes both rows). Save / Watched / Not now / Not interested on each card. |
| | **Watchlist** | (hidden) | Poster grid of saved Films, newest first, with "Mark watched" (the same form as adding a Watched film) and "Remove" |
| 02 | **Watched** | The total count and two rows of the most recently watched Films (12 cards at the widest grid, fewer on narrower screens), then a **See all** link to `/watched` | Edit on each card (Liked, date, comment, remove) |
| | **About** | Bio (placeholder copy) | |
| | Footer | TMDB attribution logo and notice (the only place the logo appears), "back to top" | |

### `/watched`

Every Watched film, with infinite scroll. Sort: recently watched (default), year, title. Filter chips: 👍 only, decade, genre. Sort and filters live in the URL (`/watched?sort=year&liked=1&decade=1990&genre=Drama`). The Owner can edit each card here too.

Infinite scroll: the first 48 Watched films render on the server. Further pages of 48 load through a cursor-based route handler (`GET /api/watched?cursor=…&sort=…&filters…`). The full list lives on its own page so the main page stays short: About is not pushed below 700 posters.

### `/stats`

The four charts of §6.3, on their own page so the main page stays short. The header's **Stats** link opens it.

### `/search`: Plot search

Everyone can describe a plot and get 15 **Plot matches**, each with the passage of its plot that fits best. The site-wide limits, the page and the reasons are in [the Plot search spec](../plot-search/spec.md), §6 to §8. The page sends the description in a `POST` to `/api/plot-search`, which never stores or logs it.

### `/film/[tmdbId]`

A real page with the poster, year, runtime, genres, director(s), top cast, TMDB score, overview and the embedded YouTube trailer. If the Film is watched, it also shows the Liked verdict, watched date and, for the Owner only, the comment. Clicking a poster on `/` opens the page as a modal through Next.js intercepting routes (`@modal/(.)film/[tmdbId]`); a direct visit renders the full page. Each film has a shareable URL.

### ⌘K search (Owner only)

- Opens from a nav button or ⌘K / Ctrl-K. As the Owner types, it calls TMDB search through a server action, debounced at 250 ms.
- Each result shows its poster, title and year. Then:
  - **Already watched**: a "Watched · 👍" badge and **Edit**.
  - **On the Watchlist**: a "Saved" badge with **Mark watched** and **Remove**.
  - **Otherwise**: **Mark watched** opens an inline form (Liked checkbox, date defaulting to today, comment), and **Save** adds it to the Watchlist.
  - Enter runs the first action (Edit or Mark watched) and Shift-Enter the second (Save or Remove). Save and Remove keep the palette open, so several films can be saved in a row. A Watched film can't be saved.
- Visitors never see search: every keystroke would spend the TMDB key. They do get Plot search, which asks TMDB for at most 30 films a search, only for films the site doesn't have yet, and is capped at 400 searches a day for everyone together.

### Refresh UX

- Clicking **Refresh** puts both rows into a card-shaped loading state, and they refresh in parallel.
- Each row updates as soon as it is ready. The page calls one owner-only route handler per row (`POST /api/refresh/for-you`, `POST /api/refresh/new-releases`) rather than server actions, because Next runs a browser's server actions one at a time: the second row, and any Save or Not now, would wait for the first.
- If the For-you call fails or times out, that row keeps its previous **Batch** and shows a toast with the reason ("Couldn't refresh For you: the recommendation service took too long. Showing the previous set."). New releases refreshes on its own regardless.

## 5. Recommendation rules

### 5.1 For-you row (ALS, in `api/`)

1. **Inputs from Next.js**: every Watched film's `imdb_id` with its Liked flag, plus `exclude_tmdb_ids`. Next.js builds the exclusion list from:
   - every Watched film
   - the Watchlist
   - active **Snoozes** (`until > now()`)
   - all **Not interested** Dismissals
   - Films in the last 3 For-you Batches (**Recently shown**)
2. **Matching**: Watched films are matched to MovieLens items via `links.csv` (`imdbId`). Unmatched films are ignored by this row. That covers most films released after 2023 and the 4 rows with no IMDb ID; the New-releases row covers them instead.
3. **Taste profile**: a one-off ALS fold-in (the same method as `implicit`'s `recalculate_user`), implemented in numpy so the API image doesn't need `implicit`. Confidence weights stay as today: Liked = 4.5, not Liked = 3.0. A test checks that the numpy fold-in matches `implicit`'s output on a fixture model.
4. **Scoring**: score every item, drop the matched Watched films, everything in `exclude_tmdb_ids` and items with no TMDB ID in `links.csv` (the site can't show them), and keep the top `pool_size` (default 100). When several MovieLens items share a TMDB ID, only the best-scoring one is kept, so a Batch never repeats a Film.
5. **Sampling**: draw `n` items (default 12) without replacement, with weights proportional to `exp((score - max_score) / T)`, T = 0.1 on scores divided by the largest absolute score in the pool (the same normalising as the New-releases row). The request accepts an optional `seed` so tests are deterministic.
6. **Output**: the items ordered by score, each with `tmdb_id` (from `links.csv`), `imdb_id` and `score`.
7. **Next.js side**:
   - Enrich each returned `tmdb_id` with TMDB details, upserting into `films`.
   - Store all 12 as a For-you Batch. Nothing is filtered out after scoring: a Film without a poster still shows, as a poster placeholder card (see §3, Rendering and caching). The one exception is a Film TMDB has deleted since: it has no title or page to show, so it is left out and the row is one shorter.

### 5.2 New-releases row (TMDB, in `web/`)

1. **Seeds**: the 30 most recent Liked Watched films, ordered by `watched_on` (newest first, undated last), then by `created_at`. The first plan was 5, but the Owner's recent likes are mostly older films, and 5 seeds gave only 7 films from 2024 on (ticket 11). 30 seeds gave 38.
2. **Candidates**: for each seed, call `GET /movie/{id}/recommendations` (first page) and pool the results.
3. **Filter**:
   - keep only films with a release year ≥ 2024
   - drop anything excluded by the same rules as For-you (Watched, Watchlist, active Snoozes, Not interested)
   - **Recently shown** (the last 3 New-releases Batches) is soft here: those films are left out while enough others exist, and only fill the row up to 12 otherwise. The pool is too small to exclude 36 films outright.
4. **Rank**: by `seed_hits × vote_average`. `seed_hits` is how many seeds recommended the Film, which rewards films several of the Owner's likes point to.
5. **Sample**: draw 12 from the top 40 by the same weighted method (in TypeScript), with scores normalised by the best one (`exp((score / max − 1) / 0.1)`), and store them as a New-releases Batch, ordered by score.
6. **Details**: fetch full TMDB details (credits, videos) only for picked Films that are missing or were fetched more than 5 months ago, so every card opens a complete film page.

### 5.3 Actions on a Recommendation

| Action | Effect |
| --- | --- |
| **Save** | Insert a `user_films` row with status `watchlist`, and delete any Dismissal of the Film in the same statement. The card leaves the row immediately (optimistic UI). |
| **Watched** | Opens the Mark watched form (Liked, date, comment) for a Film the Owner has already seen. The date starts empty, not today, because it was probably seen long ago. Adding it takes the card out of the row and has every effect of adding a Watched film, so it does feed the Taste profile. Removing it again from Watched brings the card back. |
| **Not now** (Snooze) | Upsert into `dismissals` with kind `snooze` and `until = now() + 90 days`, and delete any Watchlist row in the same statement. |
| **Not interested** | Upsert into `dismissals` with kind `never`, and delete any Watchlist row in the same statement. |
| **Undo** | A toast with Undo for 10 s after Save, Not now or Not interested. The action returns the Film's Watchlist row and Dismissal from before (with their original dates), and Undo writes exactly that back. Dismissals can also be removed later from a "Dismissed" list. In v1 that list is a small owner-only drawer reached from the Recommendations section; it shows each Film's kind and, for a Snooze, its end date. |

The latest action wins: a Film is on the Watchlist or dismissed, never both. A Watched film can't be saved or dismissed, and marking a Film Watched deletes its Dismissal. Undo never touches a Watched row.

Apart from **Watched**, none of these touch the Taste profile. A Refresh is the only thing that replaces a row; acting on cards just removes them from the current view. Save, Not now and Not interested change only private rows, so no cached page changes: Visitors keep seeing the whole Batch until the next Refresh, while the Owner's view hides the cards they have acted on (fetched after load, so it survives a reload).

## 6. Data model

### 6.1 Tables (Postgres)

```sql
create table films (
  tmdb_id        integer primary key,
  imdb_id        text unique,
  title          text not null,
  original_title text,
  year           smallint,
  release_date   date,
  overview       text,
  poster_path    text,
  trailer_key    text,                    -- YouTube key
  genres         text[] not null default '{}',
  directors      text[] not null default '{}',
  writers        text[] not null default '{}',
  top_cast       text[] not null default '{}',   -- first 10 billed
  countries      text[] not null default '{}',
  languages      text[] not null default '{}',
  runtime        smallint,
  vote_average   real,
  revenue        bigint,
  fetched_at     timestamptz not null default now()
);

create type film_status as enum ('watched', 'watchlist');

create table user_films (
  user_id     text not null,              -- Owner's GitHub user ID
  tmdb_id     integer not null references films,
  status      film_status not null,
  liked       boolean,
  watched_on  date,
  comment     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, tmdb_id),
  check (status = 'watched' or (liked is null and watched_on is null))
);
create index on user_films (user_id, status, watched_on desc nulls last, created_at desc);

create type dismissal_kind as enum ('snooze', 'never');

create table dismissals (
  user_id    text not null,
  tmdb_id    integer not null references films,
  kind       dismissal_kind not null,
  until      timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, tmdb_id),
  check ((kind = 'snooze') = (until is not null))
);

create type rec_source as enum ('als', 'tmdb_new');

create table rec_batches (
  id            bigint generated always as identity primary key,
  user_id       text not null,
  source        rec_source not null,
  model_version text,                     -- ALS image tag, null for tmdb_new
  created_at    timestamptz not null default now()
);
create index on rec_batches (user_id, source, created_at desc);

create table rec_items (
  batch_id bigint not null references rec_batches on delete cascade,
  tmdb_id  integer not null references films,
  rank     smallint not null,
  score    real,
  primary key (batch_id, tmdb_id)
);

create table plot_search_usage (          -- one row: the day's Plot searches, nothing about who or what
  id                     smallint primary key default 1 check (id = 1),
  day                    date not null,   -- in Pacific time
  visitor_searches       integer not null,
  owner_searches         integer not null,
  last_visitor_search_at timestamptz
);
```

Rows are never deleted when a Film's status changes: a Watchlist film that gets watched flips to `watched` in place. Batches older than the last 20 per source are pruned by the refresh action, which keeps the database tiny.

### 6.2 Access rules (enforced in server code)

- Login: Better Auth with the GitHub provider and the Drizzle adapter. Better Auth's `user.validateUserInfo` hook sees the raw GitHub profile before a user is created and on every sign-in, and rejects any GitHub account other than `OWNER_GITHUB_ID`, so no second user can exist. (`databaseHooks.user.create.before` was the first plan, but it never sees the GitHub id.) The Owner's GitHub id is also stored on the user row as `github_id`, which `requireOwner()` checks. Better Auth's `user`, `session`, `account` and `verification` tables live in Neon next to the app's tables (`web/src/db/auth-schema.ts`, written to match Better Auth's own table definitions).
- Every mutating server action, and the Refresh route handler, calls `requireOwner()`. It checks that the session belongs to the Owner's GitHub user ID, and throws otherwise.
- Preview deploys get a new URL each time, but a GitHub OAuth app allows one callback URL. Better Auth's OAuth proxy plugin sends preview logins through the production callback. Local development uses a second GitHub OAuth app with a `localhost` callback.
- Public queries select only public columns. `comment`, Watchlist rows and Dismissals never appear in a Visitor's query.

### 6.3 Stats views

| Chart | View |
| --- | --- |
| Films watched per month | `count(*)` and Liked count of watched rows grouped by `date_trunc('month', watched_on)`, where `watched_on is not null`. The chart runs from April 2025 to the current month, says so, and counts the few earlier dates in its note. |
| Genre mix | `unnest(genres)` over Watched films, with count and Liked share |
| Release decades | `(year / 10) * 10`, with count and Liked share |
| Top directors | `unnest(directors)`, top 10 by count, with Liked share |

Charts are plain HTML and CSS rendered on the server (no chart library, no client JavaScript), styled to the theme. Every bar counts Watched films, with the Liked ones at its base in the stronger shade of one blue ramp. Hover shows the numbers, and each chart has a "Show the numbers" table. The views are in `web/drizzle/0002_stats_views.sql`, and the data is cached under the `watched` and `stats` tags.

## 7. API contract (`api/`)

`POST /v1/recommendations`. Header `Authorization: Bearer ${REC_API_SECRET}`.

```json
{
  "watched": [{ "imdb_id": "tt0111161", "liked": true }],
  "exclude_tmdb_ids": [550, 27205],
  "n": 12,
  "pool_size": 100,
  "temperature": 0.1,
  "seed": null
}
```

`200 OK`:

```json
{
  "model_version": "ml-32m-2026-12-12-a1b2c3d",
  "matched_watched": 612,
  "items": [{ "tmdb_id": 13, "imdb_id": "tt0109830", "score": 0.83 }]
}
```

- `401`: missing or wrong secret.
- `422`: invalid body, or `matched_watched == 0` (nothing to build a Taste profile from). The body is invalid when `watched` is empty, an `imdb_id` isn't `tt` + digits, a TMDB ID isn't positive, `n` is outside 1–50, `pool_size` is outside 1–1000 or smaller than `n`, `temperature` isn't above 0, `seed` is negative, or there's an unknown field. If fewer than `n` Films are left after the exclusions, the API returns what is left.
- The secret is checked before the body, so an unauthenticated request always gets `401`.
- Error answers say what is wrong but don't repeat what was sent.
- `GET /health` returns `{ "model_version": "…" }`, plus `plot_index_version` when the API has a Plot index. Use it for warm-up and deploy checks. (Not `/healthz`: Cloud Run [reserves some paths ending in `z`](https://docs.cloud.google.com/run/docs/known-issues) and advises against all of them.)

Next.js calls the API with a 60 s timeout (well under Vercel's 300 s function limit, see §9; a cold start takes a few seconds) and treats a timeout like any other failure: the previous Batch stays.

`POST /v1/plot-search`, with the same header. It finds the candidates for a **Plot search** ([its spec](../plot-search/spec.md), §6).

```json
{
  "description": "heist with a twist ending",
  "decade": 1970,
  "genre": "Crime",
  "language": "en",
  "hidden_gems": false,
  "exclude_tmdb_ids": [550]
}
```

Only `description` is required. `200 OK`, with up to 30 candidates, best first:

```json
{
  "plot_index_version": "2026-12-25-1724-bge-small-en-v1.5",
  "candidates": [
    {
      "tmdb_id": 9277,
      "title": "The Sting",
      "year": 1973,
      "plot": "…",
      "passage": "…",
      "article_url": "https://en.wikipedia.org/wiki/The_Sting",
      "score": 13.2
    }
  ]
}
```

- `passage` is the part of the plot that fits best. `year` can be `null`. A score only means something within one search.
- Filters that no film passes, or a genre the index doesn't have, give an empty list.
- `401`: missing or wrong secret, checked before the body.
- `422`: invalid body: the description isn't 3–300 characters after trimming, `decade` isn't the first year of a decade from 1880 on, `language` isn't two lowercase letters, a TMDB ID isn't positive, or there's an unknown field.
- `503`: this API runs without a Plot index.
- Descriptions are never logged.

## 8. Flows

### Add a Watched film

```mermaid
sequenceDiagram
  actor O as Owner
  participant W as Next.js
  participant T as TMDB
  participant D as Neon
  O->>W: ⌘K "sorry baby"
  W->>T: search/movie
  T-->>W: results
  O->>W: Watched (liked, date, comment)
  W->>W: requireOwner()
  W->>T: movie/{id}?append=credits,videos,external_ids
  W->>D: upsert films; upsert user_films (watched)
  W->>W: revalidateTag("watched","stats")
  W-->>O: card appears at top of 02 Watched
```

### Refresh

```mermaid
sequenceDiagram
  actor O as Owner
  participant W as Next.js
  participant D as Neon
  participant A as Cloud Run API
  participant T as TMDB
  O->>W: Refresh (one request per row, in parallel)
  W->>W: requireOwner()
  W->>D: watched + liked, watchlist, dismissals, last 3 batches per source
  par For you
    W->>A: POST /v1/recommendations
    A-->>W: 12 sampled items
    W->>T: details for new tmdb_ids
    W->>D: upsert films; insert batch (als) + 12 items
  and New releases
    W->>T: movie/{seed}/recommendations ×30
    W->>D: upsert films; insert batch (tmdb_new) + 12 items
  end
  W->>W: revalidateTag("recs")
  W-->>O: rows update one by one
```

### Train and deploy the model

1. The Owner runs the **Train model** workflow (`workflow_dispatch`).
2. It downloads `ml-32m.zip` (cached with `actions/cache`), checks it against a SHA-256 saved in the workflow, trains ALS (factors 64, reg 0.05, 15 iterations, as today), and exports:
   - `item_factors.npy` (float32)
   - `items.csv` (MovieLens ID ↔ IMDb ↔ TMDB, one row per factor row; CSV rather than parquet so scoring needs only numpy)
   - `meta.json` (version, hyperparameters, data cutoff)
3. It builds a **model image** (`FROM scratch`, only those files) tagged `ml-32m-<date>-<sha>` and `latest`, and pushes it to Artifact Registry.
4. It calls **Deploy API** with that tag.

### Build the Plot index

1. The Owner runs the **Build plot index** workflow (`workflow_dispatch`, `main` only).
2. It builds the catalogue and the index and runs the test searches. If they miss the bar, it stops here.
3. It publishes the index, its checksum and the Wikipedia attribution as the GitHub Release `plot-index-<version>` ([ADR 0006](../../docs/adr/0006-plot-index-as-a-public-release.md)).
4. It calls **Deploy API** with that version.

### Deploy the API

1. Runs on push to `main` touching the API, the scoring module, the Plot search module or `uv.lock`, when called by the training or Plot index workflow, or by hand with a model tag and an index version. It does nothing until the Google Cloud setup is done, and a model image and a Plot index exist.
2. The API image is built `FROM python:3.12-slim`. It copies its model files from a model image (`latest` unless a tag is given), so code-only deploys reuse the latest model. The Plot index comes from its release, checked against its checksum: the live one unless a version is given. The embedding model is downloaded from Hugging Face and checked too. The image is pushed to Artifact Registry.
3. `gcloud run deploy` with min instances 0, max 1, 1 GiB memory and `REC_API_SECRET` from an environment variable.
4. A smoke check hits `/health`, verifies `model_version` and `plot_index_version`, asks for one set of 12 recommendations with the secret, and runs one plot search.
5. Artifact Registry cleanup policies keep the latest 2 versions of each image, to stay inside the free storage (an API image is about 230 MB compressed, a model image 21 MB; two API images share the parts that didn't change).

GitHub authenticates to Google Cloud with Workload Identity Federation, so no service-account JSON key is stored anywhere. Only this repository's `main` branch can sign in. `scripts/setup_gcp.sh` walks the Owner through the whole setup and can be re-run safely.

## 9. Free-tier infrastructure

Checked against the providers' pages on 2026-12-10. Free tiers change often, so re-check before each phase.

| Service | Used for | Free allowance (relevant parts) | What happens at the limit | Card? |
| --- | --- | --- | --- | --- |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby) | Next.js hosting, server actions, preview deploys | Personal/non-commercial use only. 1M function invocations, 4 h Active CPU, 360 GB-h memory, 100 GB transfer per month. Functions run up to **300 s** (2 GB / 1 vCPU). 45 min per build, 100 deploys/day. Image Optimization 5K transformations/month (we don't use it for posters). | The feature pauses for 30 days, with no automatic resume | No |
| [Neon Free](https://neon.com/docs/introduction/plans) | Postgres | Per project: 1 GB storage, 100 CU-hours/month (autoscaling to 2 CU), 5 GB egress. 10 branches per project. Scales to zero after 5 min idle and wakes in a few hundred ms. | Compute suspended until next month; data kept | No |
| [Cloud Run](https://docs.cloud.google.com/free/docs/free-cloud-features) | Recommendations API | Request-based billing: 2M requests, 180,000 vCPU-s, 360,000 GiB-s and 1 GB North-America egress per month, pooled per billing account. Request timeout up to 60 min. | Billed per use (set a $1 budget alert and max instances 1) | **Yes** (billing account) |
| [Artifact Registry](https://docs.cloud.google.com/free/docs/free-cloud-features) | API and model images | 0.5 GB storage/month | Billed per GB | Yes (same account) |
| [GitHub Actions](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) | CI, training, deploys | The repo is **public**, so standard runners are free with no minute cap. `ubuntu-latest` has 4 vCPU / 16 GB RAM / 14 GB SSD. 6 h max per job. | n/a | No |
| [TMDB API](https://www.themoviedb.org/api-terms-of-use) | Search, metadata, posters, New-releases row | Free for non-commercial use. About 40 req/s. Logo and notice required. Cached data no older than **6 months**. | Rate-limited | No |
| [MovieLens ml-32m](https://grouplens.org/datasets/movielens/32m/) | ALS training data | Ratings from 1995 to 12 Oct 2023. Research and non-commercial use; no redistribution; cite Harper & Konstan (2015). | n/a | No |

Region: run Cloud Run in `us-east1` and pin Vercel functions and Neon to US East as well, so the three hops between them stay short. This also keeps Cloud Run egress inside the free North-America allowance. Visitors only ever talk to Vercel's CDN.

Running cost at this traffic is **$0**. The only card on file is Google's.

## 10. Secrets and configuration

Names only; values live in each platform's secret store.

| Where | Variables |
| --- | --- |
| Vercel (web) | `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `OWNER_GITHUB_ID`, `TMDB_API_TOKEN` (v4 read token) or `TMDB_API_KEY` (v3 key), `REC_API_URL`, `REC_API_SECRET`, `CRON_SECRET` (Production only) |
| Cloud Run (api) | `REC_API_SECRET` |
| GitHub Actions | Variables (not secret): `GCP_PROJECT_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `NEON_E2E_PROJECT_ID`. Secrets: `REC_API_SECRET`, plus `NEON_E2E_API_KEY` (limited to the separate, empty Neon project for tests) and `TMDB_API_KEY` for the Playwright job |
| Local dev | `.env` files per app, ignored by git. `web/.env.example` and `api/.env.example` list the names. |

The Streamlit-era secrets (`APP_PASSWORD`, `GITHUB_TOKEN`, `OMDB_API_KEY`) are retired at cutover. Revoke the GitHub token and the OMDB key once Streamlit is shut down.

## 11. Repo layout and tooling

```
/
├── pyproject.toml        # uv workspace root: members = ["api", "ml", "search"]; ruff + pytest config
├── uv.lock
├── GLOSSARY.md
├── docs/adr/
├── web/                  # Next.js (pnpm), Tailwind, Better Auth, Drizzle ORM + drizzle-kit migrations
├── api/                  # package `rec_api`: FastAPI app; depends on ml for scoring and on search for Plot search
│   └── Dockerfile
├── ml/                   # package `movie_recs`: training, export, numpy fold-in + sampling
│   └── Dockerfile.model
├── search/               # package `plot_search`: searches the Plot index; builds it with the `build` extra
└── .github/workflows/    # pr-checks.yml, train-model.yml, deploy-api.yml
```

- **Python**: 3.12, uv workspace, ruff (lint + format, replacing flake8 + isort), pytest with the 65% coverage gate kept.
  - `movie_recs` keeps scoring (`movie_recs.scoring`, numpy only) separate from training (`movie_recs.training`, which needs the `train` extra: `implicit`, `polars`, `scipy`), so the API image installs only numpy on top of FastAPI.
- **Web**: pnpm, TypeScript strict, ESLint, Vitest, Playwright.
  - Drizzle ORM with the Neon serverless driver. Schema migrations live in `web/drizzle/`, and the SQL in §6.1 is their source.
- **CI** (`pr-checks.yml`, on PRs):
  - web: lint, typecheck, Vitest
  - python: `uv sync --locked`, `ruff check`, `ruff format --check`, pytest + coverage
  - e2e: Playwright smoke against `next start`, using a throwaway branch of a separate, empty Neon project and a test-only password login enabled by `E2E_AUTH=1`, which is never set on Vercel and is ignored there. TMDB is real; a small stand-in plays the recommendations API
- **Vercel** builds a preview deploy for every PR, wired to a Neon dev branch.

## 12. Testing

| Layer | What | Tool |
| --- | --- | --- |
| `ml/` scoring | Fold-in matches `implicit` on a fixture model. Exclusions are respected. Sampling is deterministic with a seed and never returns duplicates or excluded IDs. Unmatched IMDb IDs are ignored. | pytest |
| `api/` | Auth (401), validation (422), happy path with a tiny fixture model and a tiny Plot index. Descriptions never reach the log. | pytest + FastAPI TestClient |
| `web/` | `requireOwner()`, building the exclusion list, New-releases ranking and sampling, Snooze expiry, status transitions (watchlist → watched) | Vitest |
| End to end | Log in → ⌘K search → add Watched → Refresh → both rows render. The Owner saves and dismisses films from a Plot search. A Visitor runs one, sees none of that, and has to wait for the next. | Playwright (three smoke tests) |

## 13. Migrating the 700 existing films

A one-off script, `ml/scripts/migrate_legacy.py`, run locally against Neon:

1. Read `data/movies_df.parquet` (700 rows).
2. For each `omdb_id` (really an IMDb ID), call TMDB `GET /find/{imdb_id}?external_source=imdb_id`, then `GET /movie/{id}?append_to_response=credits,videos` to fill `films`. Rate-limit politely and cache responses on disk so reruns are cheap.
3. Insert `user_films` rows:
   - `status = 'watched'`, with `liked` and `comment` carried over.
   - `watched_on` from `viewed`: 85 rows have a date, the rest stay null.
   - `created_at` synthesised from the legacy `index`, so "recently watched" keeps today's order for undated rows.
4. Print a **manual-fix list**: the 4 rows whose IMDb ID is "Not found", plus any `/find` misses. The Owner resolves them through ⌘K after launch, or by editing a small CSV the script reads on a second run.
5. `imdb_rating` and `box_office` are dropped. `vote_average`, `revenue` and `runtime` come from TMDB.
6. Recommendation history starts empty. `recommended_history.json` is not imported.

The script is idempotent (upserts). It was run on dev and production on 2026-12-17. At cutover a read-only comparison showed that another run would change nothing, so it was removed with the rest of the old app; it is kept under the tag `legacy/streamlit`.

## 14. Delivery plan

| Phase | Scope | Done when |
| --- | --- | --- |
| **P0: uv** | Replace poetry with uv. Declare the missing dependencies (`streamlit`, `pandas`, `scipy`, `openpyxl`). Switch to ruff and update `pr-checks.yml`. Separate PR on the current repo. | CI is green on uv and Streamlit Cloud still deploys |
| **P1: Foundations** | Monorepo skeleton (`web/`, `api/`, `ml/`). Next.js + Tailwind + theme + typography. Neon + Drizzle schema. Better Auth owner login (with the OAuth proxy for previews). Vercel project and preview deploys. | Owner can log in on a preview deploy, and a Visitor sees the empty sections |
| **P2: Data + public page** | Migration script. 02 Watched preview and the `/watched` page (infinite scroll, sort and filter chips). `/film/[tmdbId]` page and modal. The `/stats` page. Hero/About placeholders. TMDB attribution. | All 700 films browsable with correct order, and stats render |
| **P3: Owner editing** | ⌘K search, add/edit/remove Watched film, Watchlist section, cache revalidation | Owner can add *Sorry, Baby* end to end |
| **P4: Recommendations** | `ml` training workflow and model image. `api` with fold-in and sampling, deployed to Cloud Run. Refresh action. Both rows. Save / Not now / Not interested / Undo. Dismissed drawer. | Refresh shows two fresh rows, and dismissed films stay away |
| **P5: Cutover** | Playwright smoke in CI, accessibility pass, final data load, `legacy/` tag, delete Streamlit / `github_sync.py` / poetry / `scheduled_retrain.sh` / OMDB code, shut down the Streamlit Cloud app, revoke the old secrets, update the README | The new site is the only one, and the repo has no dead code |

## 15. Risks and open items

| Risk | Mitigation |
| --- | --- |
| A Cloud Run cold start plus loading the model exceeds the Vercel function timeout | Small image (numpy-only scoring, factors loaded once at startup). The API call's timeout sits under the Vercel limit. The previous Batch stays on failure. Optionally, Next.js can hit `/health` when the Owner logs in to warm the API. |
| The MovieLens catalogue ends in 2023 | The New-releases row ([ADR 0005](../../docs/adr/0005-two-recommendation-rows.md)). Retrain when GroupLens publishes a newer dataset. |
| Artifact Registry's free storage is small | Cleanup policies keep only 2 versions per image. The model image holds only float32 factors and a small CSV file. The Plot index lives in GitHub Releases, not in an image of its own. |
| Cloud Run needs a billing account | Add a $1 budget alert. Set max instances to 1. |
| Neon free compute | One user. Public pages are served from cache, so Neon only wakes on Owner actions, cache misses and refreshes. |
| TMDB terms: attribution and caching | Approved TMDB logo (less prominent than the site's own) plus the notice *"This product uses the TMDB API but is not endorsed or certified by TMDB"* in the About section and footer. Use the v4 read token server-side only. TMDB data may not be cached for more than 6 months, so a refresh re-fetches any Film it touches whose `fetched_at` is older than 5 months, and a daily Vercel schedule (`refresh-films` in `web/vercel.json`, calling `/api/cron/refresh-films`, up to 800 Films a run, so that a month of runs covers every film Plot search can store) re-fetches the rest. It runs on Vercel, not GitHub Actions, because GitHub switches off scheduled workflows in a public repo after 60 days without activity. A Film TMDB no longer has is kept, and the Owner sees a note on the main page once any Film is 2 weeks overdue. |
| **TMDB terms: ML clause (decided: accepted)** | TMDB's terms (last updated 20 Oct 2023) forbid using its content "in connection with, including for training" an ML or AI application, and count training or validating a model on TMDB content as commercial use. On 6 Nov 2026 TMDB staff (Travis Bell) answered on the forum that the clause is about "not permitting the use of TMDB when training AI models": an app that sends ratings to another AI model and then shows TMDB data for the titles it returns "should be fine" ([thread](https://www.themoviedb.org/talk/6ac52980139e3595c9d6817c)). This site follows that pattern: ALS trains only on MovieLens, matching uses MovieLens's `links.csv`, and TMDB supplies only what is shown. **Decision (Owner, 18 Dec 2026): accept the risk** for this non-commercial site, with three rules: (1) never train, validate or tune a model on TMDB content, so no TMDB field (genres, overview, cast, scores, popularity) becomes a model feature; (2) the API receives only the Owner's IMDb IDs and Liked verdicts, and for a Plot search the description, the filters and the TMDB IDs to leave out, so never TMDB content; (3) no revenue: no ads, tips or subscriptions. Revisit if TMDB changes its terms or says otherwise. |
| Not decided during design, defaulted here | The current pipeline drops **franchise/collection films** and films **without posters**. v1 drops **both filters**: every scored Film can appear. Revisit the collection filter if the rows fill up with sequels. Drizzle as the ORM is a default, not discussed. Charts ended up as plain server-rendered HTML instead of Observable Plot or Recharts (ticket 07). |
