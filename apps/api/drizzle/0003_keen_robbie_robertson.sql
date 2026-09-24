CREATE TABLE "plaza_gifts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"from_user_id" text NOT NULL,
	"to_user_id" text NOT NULL,
	"item_id" text NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"gift_day" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"opened_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "plaza_wardrobe" (
	"user_id" text NOT NULL,
	"item_id" text NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plaza_wardrobe_user_id_item_id_pk" PRIMARY KEY("user_id","item_id")
);
--> statement-breakpoint
ALTER TABLE "plaza_gifts" ADD CONSTRAINT "plaza_gifts_from_user_id_user_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_gifts" ADD CONSTRAINT "plaza_gifts_to_user_id_user_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_wardrobe" ADD CONSTRAINT "plaza_wardrobe_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "plaza_gifts_one_per_day" ON "plaza_gifts" USING btree ("from_user_id","gift_day");--> statement-breakpoint
CREATE INDEX "plaza_gifts_inbox_idx" ON "plaza_gifts" USING btree ("to_user_id","opened_at");