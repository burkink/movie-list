CREATE TABLE "plot_search_usage" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"day" date NOT NULL,
	"visitor_searches" integer NOT NULL,
	"owner_searches" integer NOT NULL,
	"last_visitor_search_at" timestamp with time zone,
	CONSTRAINT "plot_search_usage_one_row" CHECK ("plot_search_usage"."id" = 1)
);
