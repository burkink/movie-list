// App tables from spec §6.1, plus Better Auth's tables (auth-schema.ts).
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export * from "./auth-schema";

const textArray = (name: string) =>
  text(name)
    .array()
    .notNull()
    .default(sql`'{}'::text[]`);

export const films = pgTable("films", {
  tmdbId: integer("tmdb_id").primaryKey(),
  imdbId: text("imdb_id").unique(),
  title: text("title").notNull(),
  originalTitle: text("original_title"),
  year: smallint("year"),
  releaseDate: date("release_date"),
  overview: text("overview"),
  posterPath: text("poster_path"),
  trailerKey: text("trailer_key"), // YouTube key
  genres: textArray("genres"),
  directors: textArray("directors"),
  writers: textArray("writers"),
  topCast: textArray("top_cast"), // first 10 billed
  countries: textArray("countries"),
  languages: textArray("languages"),
  runtime: smallint("runtime"),
  voteAverage: real("vote_average"),
  revenue: bigint("revenue", { mode: "number" }),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export const filmStatus = pgEnum("film_status", ["watched", "watchlist"]);

export const userFilms = pgTable(
  "user_films",
  {
    userId: text("user_id").notNull(), // Owner's GitHub user ID
    tmdbId: integer("tmdb_id")
      .notNull()
      .references(() => films.tmdbId),
    status: filmStatus("status").notNull(),
    liked: boolean("liked"),
    watchedOn: date("watched_on"),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.tmdbId] }),
    check(
      "user_films_watchlist_has_no_verdict",
      sql`${t.status} = 'watched' or (${t.liked} is null and ${t.watchedOn} is null)`,
    ),
    index("user_films_listing_idx").on(
      t.userId,
      t.status,
      t.watchedOn.desc().nullsLast(),
      t.createdAt.desc(),
    ),
  ],
);

export const dismissalKind = pgEnum("dismissal_kind", ["snooze", "never"]);

export const dismissals = pgTable(
  "dismissals",
  {
    userId: text("user_id").notNull(),
    tmdbId: integer("tmdb_id")
      .notNull()
      .references(() => films.tmdbId),
    kind: dismissalKind("kind").notNull(),
    until: timestamp("until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.tmdbId] }),
    check("dismissals_snooze_has_until", sql`(${t.kind} = 'snooze') = (${t.until} is not null)`),
  ],
);

export const recSource = pgEnum("rec_source", ["als", "tmdb_new"]);

export const recBatches = pgTable(
  "rec_batches",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    userId: text("user_id").notNull(),
    source: recSource("source").notNull(),
    modelVersion: text("model_version"), // ALS image tag, null for tmdb_new
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("rec_batches_latest_idx").on(t.userId, t.source, t.createdAt.desc())],
);

export const recItems = pgTable(
  "rec_items",
  {
    batchId: bigint("batch_id", { mode: "number" })
      .notNull()
      .references(() => recBatches.id, { onDelete: "cascade" }),
    tmdbId: integer("tmdb_id")
      .notNull()
      .references(() => films.tmdbId),
    rank: smallint("rank").notNull(),
    score: real("score"),
  },
  (t) => [primaryKey({ columns: [t.batchId, t.tmdbId] })],
);

/** The only row of the table counts the day's Plot searches. It says nothing about who searched, or for what. */
export const plotSearchUsage = pgTable(
  "plot_search_usage",
  {
    id: smallint("id").primaryKey().default(1),
    day: date("day").notNull(), // in Pacific time
    visitorSearches: integer("visitor_searches").notNull(),
    ownerSearches: integer("owner_searches").notNull(),
    lastVisitorSearchAt: timestamp("last_visitor_search_at", { withTimezone: true }),
  },
  (t) => [check("plot_search_usage_one_row", sql`${t.id} = 1`)],
);

/** Example Plot searches, prepared by a daily job. They are the only searches whose results are stored. */
export const plotExamples = pgTable("plot_examples", {
  description: text("description").primaryKey(),
  plotIndexVersion: text("plot_index_version").notNull(),
  preparedAt: timestamp("prepared_at", { withTimezone: true }).notNull().defaultNow(),
  /** Every candidate with a film page, in the API's order. Wikipedia's text only: titles and posters stay in `films`. */
  candidates: jsonb("candidates").$type<{ tmdbId: number; passage: string; articleUrl: string }[]>().notNull(),
  /** The ones Gemini picked, best first. */
  picks: jsonb("picks").$type<{ tmdbId: number; reason: string }[]>().notNull(),
});

export * from "./stats-views";
