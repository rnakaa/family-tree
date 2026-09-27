CREATE TABLE "plaza_catches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"species" text NOT NULL,
	"rarity" text NOT NULL,
	"length_cm" integer NOT NULL,
	"weight_g" integer NOT NULL,
	"kept" boolean,
	"caught_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "plaza_catches" ADD CONSTRAINT "plaza_catches_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plaza_catches_user_idx" ON "plaza_catches" USING btree ("user_id","species");