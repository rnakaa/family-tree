CREATE TABLE "join_passphrase" (
	"id" text PRIMARY KEY DEFAULT 'singleton' NOT NULL,
	"hash" text NOT NULL,
	"generation" text NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedByUserId" text
);
--> statement-breakpoint
ALTER TABLE "join_passphrase" ADD CONSTRAINT "join_passphrase_updatedByUserId_user_id_fk" FOREIGN KEY ("updatedByUserId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;