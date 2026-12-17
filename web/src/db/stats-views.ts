// The 03 Stats views (spec §6.3), created by drizzle/0002_stats_views.sql. Declared with
// .existing() so drizzle-kit leaves them to that hand-written migration.
import { date, integer, pgView, text } from "drizzle-orm/pg-core";

export const statsWatchedPerMonth = pgView("stats_watched_per_month", {
  userId: text("user_id").notNull(),
  month: date("month").notNull(),
  films: integer("films").notNull(),
  liked: integer("liked").notNull(),
}).existing();

export const statsGenres = pgView("stats_genres", {
  userId: text("user_id").notNull(),
  genre: text("genre").notNull(),
  films: integer("films").notNull(),
  liked: integer("liked").notNull(),
}).existing();

export const statsDecades = pgView("stats_decades", {
  userId: text("user_id").notNull(),
  decade: integer("decade").notNull(),
  films: integer("films").notNull(),
  liked: integer("liked").notNull(),
}).existing();

export const statsDirectors = pgView("stats_directors", {
  userId: text("user_id").notNull(),
  director: text("director").notNull(),
  films: integer("films").notNull(),
  liked: integer("liked").notNull(),
}).existing();
