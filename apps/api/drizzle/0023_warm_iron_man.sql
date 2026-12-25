CREATE TABLE "plaza_garden_bouquets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"from_user" text,
	"stems" jsonb NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"day" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plaza_garden_finds" (
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"found_by" text,
	"day" date NOT NULL,
	CONSTRAINT "plaza_garden_finds_kind_key_pk" PRIMARY KEY("kind","key")
);
--> statement-breakpoint
CREATE TABLE "plaza_garden_hybrids" (
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"flower" text NOT NULL,
	"variety" text NOT NULL,
	"planted_at" timestamp with time zone,
	CONSTRAINT "plaza_garden_hybrids_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
CREATE TABLE "plaza_garden_stems" (
	"user_id" text NOT NULL,
	"flower" text NOT NULL,
	"variety" text NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "plaza_garden_stems_user_id_flower_variety_pk" PRIMARY KEY("user_id","flower","variety"),
	CONSTRAINT "plaza_garden_stems_count_check" CHECK ("plaza_garden_stems"."count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "plaza_garden_beds" ADD COLUMN "variety" text;--> statement-breakpoint
ALTER TABLE "plaza_garden_beds" ADD COLUMN "bloomed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "plaza_garden_beds" ADD COLUMN "cut_days" integer;--> statement-breakpoint
ALTER TABLE "plaza_garden_beds" ADD COLUMN "hybrid" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "plaza_garden_bouquets" ADD CONSTRAINT "plaza_garden_bouquets_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_garden_bouquets" ADD CONSTRAINT "plaza_garden_bouquets_from_user_user_id_fk" FOREIGN KEY ("from_user") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_garden_finds" ADD CONSTRAINT "plaza_garden_finds_found_by_user_id_fk" FOREIGN KEY ("found_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_garden_hybrids" ADD CONSTRAINT "plaza_garden_hybrids_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_garden_stems" ADD CONSTRAINT "plaza_garden_stems_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plaza_garden_bouquets_day_idx" ON "plaza_garden_bouquets" USING btree ("day");--> statement-breakpoint
CREATE INDEX "plaza_garden_bouquets_from_idx" ON "plaza_garden_bouquets" USING btree ("from_user","day");