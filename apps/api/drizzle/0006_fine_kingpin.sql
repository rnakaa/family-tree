CREATE TABLE "plaza_coin_ledger" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"delta" integer NOT NULL,
	"reason" text NOT NULL,
	"ref" text,
	"counterparty" text,
	"cap_group" text,
	"day" date NOT NULL,
	"idempotency_key" text,
	"balance_after" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plaza_coin_ledger_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "plaza_wallets" (
	"user_id" text PRIMARY KEY NOT NULL,
	"balance" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plaza_wallets_balance_range" CHECK ("plaza_wallets"."balance" >= 0 and "plaza_wallets"."balance" <= 99999)
);
--> statement-breakpoint
ALTER TABLE "plaza_coin_ledger" ADD CONSTRAINT "plaza_coin_ledger_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_wallets" ADD CONSTRAINT "plaza_wallets_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plaza_coin_ledger_user_idx" ON "plaza_coin_ledger" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "plaza_coin_ledger_day_idx" ON "plaza_coin_ledger" USING btree ("user_id","day","cap_group");