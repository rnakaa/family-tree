CREATE TABLE "plaza_fortunes" (
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"fortune" text NOT NULL,
	"message" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plaza_fortunes_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "plaza_fortunes" ADD CONSTRAINT "plaza_fortunes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;