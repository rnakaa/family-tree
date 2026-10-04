CREATE TABLE "plaza_garden_beds" (
	"person_id" uuid PRIMARY KEY NOT NULL,
	"flower" text NOT NULL,
	"planted_by" text,
	"planted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plaza_garden_waterings" (
	"person_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"watered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plaza_garden_waterings_person_id_user_id_day_pk" PRIMARY KEY("person_id","user_id","day")
);
--> statement-breakpoint
ALTER TABLE "plaza_garden_beds" ADD CONSTRAINT "plaza_garden_beds_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_garden_beds" ADD CONSTRAINT "plaza_garden_beds_planted_by_user_id_fk" FOREIGN KEY ("planted_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_garden_waterings" ADD CONSTRAINT "plaza_garden_waterings_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_garden_waterings" ADD CONSTRAINT "plaza_garden_waterings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plaza_garden_waterings_day_idx" ON "plaza_garden_waterings" USING btree ("day");--> statement-breakpoint
-- 準備中だった入口「ひみつの庭」（soon-garden）は、みんなの花壇（garden、#45）になった。立った入口の実績の記録も移す。
UPDATE "plaza_stats" SET "key" = 'portals/garden' WHERE "key" = 'portals/soon-garden';
