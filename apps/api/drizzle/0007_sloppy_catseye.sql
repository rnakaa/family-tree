CREATE TABLE "plaza_inventory" (
	"user_id" text NOT NULL,
	"item_id" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"source" text NOT NULL,
	"acquired_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	CONSTRAINT "plaza_inventory_user_id_item_id_pk" PRIMARY KEY("user_id","item_id"),
	CONSTRAINT "plaza_inventory_quantity" CHECK ("plaza_inventory"."quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "plaza_loadout" (
	"user_id" text NOT NULL,
	"slot" text NOT NULL,
	"item_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plaza_loadout_user_id_slot_pk" PRIMARY KEY("user_id","slot")
);
--> statement-breakpoint
ALTER TABLE "plaza_inventory" ADD CONSTRAINT "plaza_inventory_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaza_loadout" ADD CONSTRAINT "plaza_loadout_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- 服の持ち物（plaza_wardrobe）を、新しい持ち物の表へ移す（#24）。服は1着ずつなので数は1。
INSERT INTO "plaza_inventory" ("user_id", "item_id", "quantity", "source", "acquired_at")
SELECT "user_id", "item_id", 1, "source", "created_at" FROM "plaza_wardrobe"
ON CONFLICT DO NOTHING;
