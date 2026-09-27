DROP INDEX "plaza_gifts_one_per_day";--> statement-breakpoint
ALTER TABLE "plaza_gifts" ADD COLUMN "kind" text DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE "plaza_gifts" ADD COLUMN "wrap" text;--> statement-breakpoint
ALTER TABLE "plaza_gifts" ADD COLUMN "quantity" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "plaza_gifts" ADD COLUMN "price" integer;--> statement-breakpoint
ALTER TABLE "plaza_gifts" ADD COLUMN "refunded_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "plaza_gifts_one_per_day" ON "plaza_gifts" USING btree ("from_user_id","gift_day") WHERE "plaza_gifts"."kind" = 'free';