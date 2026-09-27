CREATE TABLE "plaza_matches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"game" text NOT NULL,
	"player_ids" text[] NOT NULL,
	"winner_id" text,
	"kind" text NOT NULL,
	"tournament_id" uuid,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plaza_matches_kind" CHECK ("plaza_matches"."kind" in ('casual', 'duel', 'tournament'))
);
--> statement-breakpoint
CREATE INDEX "plaza_matches_players_idx" ON "plaza_matches" USING gin ("player_ids");