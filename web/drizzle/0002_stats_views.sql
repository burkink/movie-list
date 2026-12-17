-- 03 Stats (spec §6.3). One view per chart, per user; the app filters to the Owner.
-- "Liked" counts liked = true only; a missing verdict counts as not liked.

-- Films watched per month. Only dated rows: dated history starts in April 2025.
CREATE VIEW "stats_watched_per_month" AS
SELECT
  "user_id",
  date_trunc('month', "watched_on")::date AS "month",
  count(*)::int AS "films",
  (count(*) FILTER (WHERE "liked"))::int AS "liked"
FROM "user_films"
WHERE "status" = 'watched' AND "watched_on" IS NOT NULL
GROUP BY "user_id", date_trunc('month', "watched_on");
--> statement-breakpoint
CREATE VIEW "stats_genres" AS
SELECT
  uf."user_id",
  g."genre",
  count(*)::int AS "films",
  (count(*) FILTER (WHERE uf."liked"))::int AS "liked"
FROM "user_films" uf
JOIN "films" f ON f."tmdb_id" = uf."tmdb_id"
CROSS JOIN LATERAL unnest(f."genres") AS g("genre")
WHERE uf."status" = 'watched'
GROUP BY uf."user_id", g."genre";
--> statement-breakpoint
CREATE VIEW "stats_decades" AS
SELECT
  uf."user_id",
  ((f."year" / 10) * 10)::int AS "decade",
  count(*)::int AS "films",
  (count(*) FILTER (WHERE uf."liked"))::int AS "liked"
FROM "user_films" uf
JOIN "films" f ON f."tmdb_id" = uf."tmdb_id"
WHERE uf."status" = 'watched' AND f."year" IS NOT NULL
GROUP BY uf."user_id", (f."year" / 10) * 10;
--> statement-breakpoint
CREATE VIEW "stats_directors" AS
SELECT
  uf."user_id",
  d."director",
  count(*)::int AS "films",
  (count(*) FILTER (WHERE uf."liked"))::int AS "liked"
FROM "user_films" uf
JOIN "films" f ON f."tmdb_id" = uf."tmdb_id"
CROSS JOIN LATERAL unnest(f."directors") AS d("director")
WHERE uf."status" = 'watched'
GROUP BY uf."user_id", d."director";
