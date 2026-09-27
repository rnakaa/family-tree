CREATE TABLE "plaza_tournament_entries" (
	"tournament_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"available" integer[] NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plaza_tournament_entries_tournament_id_user_id_pk" PRIMARY KEY("tournament_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "plaza_tournament_matches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tournament_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"slot" integer NOT NULL,
	"player_a" text,
	"player_b" text,
	"winner_id" text,
	"state" text DEFAULT 'waiting' NOT NULL,
	"deadline" timestamp with time zone,
	"came" text[] DEFAULT '{}'::text[] NOT NULL,
	"match_id" uuid,
	CONSTRAINT "plaza_tournament_matches_state" CHECK ("plaza_tournament_matches"."state" in ('waiting', 'open', 'done', 'bye'))
);
--> statement-breakpoint
CREATE TABLE "plaza_tournaments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"game" text NOT NULL,
	"size" integer NOT NULL,
	"mode" text NOT NULL,
	"round_hours" integer DEFAULT 48 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"organizer_id" text NOT NULL,
	"candidates" timestamp with time zone[] NOT NULL,
	"state" text DEFAULT 'recruiting' NOT NULL,
	"starts_at" timestamp with time zone,
	"decided_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"winner_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plaza_tournaments_state" CHECK ("plaza_tournaments"."state" in ('recruiting', 'decided', 'running', 'finished', 'cancelled', 'expired')),
	CONSTRAINT "plaza_tournaments_mode" CHECK ("plaza_tournaments"."mode" in ('gathering', 'deadline')),
	CONSTRAINT "plaza_tournaments_size" CHECK ("plaza_tournaments"."size" between 2 and 8)
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "notifyPlaza" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "plaza_tournament_entries" ADD CONSTRAINT "plaza_tournament_entries_tournament_id_plaza_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."plaza_tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_tournament_entries" ADD CONSTRAINT "plaza_tournament_entries_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_tournament_matches" ADD CONSTRAINT "plaza_tournament_matches_tournament_id_plaza_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."plaza_tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_tournaments" ADD CONSTRAINT "plaza_tournaments_organizer_id_user_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "plaza_tournament_matches_slot_idx" ON "plaza_tournament_matches" USING btree ("tournament_id","round","slot");--> statement-breakpoint
CREATE INDEX "plaza_tournaments_state_idx" ON "plaza_tournaments" USING btree ("state");