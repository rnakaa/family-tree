CREATE TABLE "plaza_achievements" (
	"user_id" text NOT NULL,
	"achievement_id" text NOT NULL,
	"tier" text NOT NULL,
	"unlocked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plaza_achievements_user_id_achievement_id_tier_pk" PRIMARY KEY("user_id","achievement_id","tier")
);
--> statement-breakpoint
CREATE TABLE "plaza_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"badges" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"title" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plaza_stats" (
	"user_id" text NOT NULL,
	"key" text NOT NULL,
	"value" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plaza_stats_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
ALTER TABLE "plaza_achievements" ADD CONSTRAINT "plaza_achievements_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_profiles" ADD CONSTRAINT "plaza_profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_stats" ADD CONSTRAINT "plaza_stats_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;