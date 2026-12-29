CREATE TABLE "plot_examples" (
	"description" text PRIMARY KEY NOT NULL,
	"plot_index_version" text NOT NULL,
	"prepared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"candidates" jsonb NOT NULL,
	"picks" jsonb NOT NULL
);
