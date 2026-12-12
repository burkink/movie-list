CREATE TYPE "public"."dismissal_kind" AS ENUM('snooze', 'never');--> statement-breakpoint
CREATE TYPE "public"."film_status" AS ENUM('watched', 'watchlist');--> statement-breakpoint
CREATE TYPE "public"."rec_source" AS ENUM('als', 'tmdb_new');--> statement-breakpoint
CREATE TABLE "dismissals" (
	"user_id" text NOT NULL,
	"tmdb_id" integer NOT NULL,
	"kind" "dismissal_kind" NOT NULL,
	"until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dismissals_user_id_tmdb_id_pk" PRIMARY KEY("user_id","tmdb_id"),
	CONSTRAINT "dismissals_snooze_has_until" CHECK (("dismissals"."kind" = 'snooze') = ("dismissals"."until" is not null))
);
--> statement-breakpoint
CREATE TABLE "films" (
	"tmdb_id" integer PRIMARY KEY NOT NULL,
	"imdb_id" text,
	"title" text NOT NULL,
	"original_title" text,
	"year" smallint,
	"release_date" date,
	"overview" text,
	"poster_path" text,
	"trailer_key" text,
	"genres" text[] DEFAULT '{}'::text[] NOT NULL,
	"directors" text[] DEFAULT '{}'::text[] NOT NULL,
	"writers" text[] DEFAULT '{}'::text[] NOT NULL,
	"top_cast" text[] DEFAULT '{}'::text[] NOT NULL,
	"countries" text[] DEFAULT '{}'::text[] NOT NULL,
	"languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"runtime" smallint,
	"vote_average" real,
	"revenue" bigint,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "films_imdb_id_unique" UNIQUE("imdb_id")
);
--> statement-breakpoint
CREATE TABLE "rec_batches" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "rec_batches_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" text NOT NULL,
	"source" "rec_source" NOT NULL,
	"model_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_items" (
	"batch_id" bigint NOT NULL,
	"tmdb_id" integer NOT NULL,
	"rank" smallint NOT NULL,
	"score" real,
	CONSTRAINT "rec_items_batch_id_tmdb_id_pk" PRIMARY KEY("batch_id","tmdb_id")
);
--> statement-breakpoint
CREATE TABLE "user_films" (
	"user_id" text NOT NULL,
	"tmdb_id" integer NOT NULL,
	"status" "film_status" NOT NULL,
	"liked" boolean,
	"watched_on" date,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_films_user_id_tmdb_id_pk" PRIMARY KEY("user_id","tmdb_id"),
	CONSTRAINT "user_films_watchlist_has_no_verdict" CHECK ("user_films"."status" = 'watched' or ("user_films"."liked" is null and "user_films"."watched_on" is null))
);
--> statement-breakpoint
ALTER TABLE "dismissals" ADD CONSTRAINT "dismissals_tmdb_id_films_tmdb_id_fk" FOREIGN KEY ("tmdb_id") REFERENCES "public"."films"("tmdb_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_items" ADD CONSTRAINT "rec_items_batch_id_rec_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."rec_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_items" ADD CONSTRAINT "rec_items_tmdb_id_films_tmdb_id_fk" FOREIGN KEY ("tmdb_id") REFERENCES "public"."films"("tmdb_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_films" ADD CONSTRAINT "user_films_tmdb_id_films_tmdb_id_fk" FOREIGN KEY ("tmdb_id") REFERENCES "public"."films"("tmdb_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rec_batches_latest_idx" ON "rec_batches" USING btree ("user_id","source","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "user_films_listing_idx" ON "user_films" USING btree ("user_id","status","watched_on" DESC NULLS LAST,"created_at" DESC NULLS LAST);