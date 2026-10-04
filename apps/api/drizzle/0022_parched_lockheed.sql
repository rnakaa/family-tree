-- 釣りゲームを作り直すので、今の釣りを全部消す（#61）。消す前に、バックアップ（make backup）を取っておくこと。
-- 釣った魚（図鑑・水槽のもと）の表を消す。
DROP TABLE "plaza_catches" CASCADE;--> statement-breakpoint
-- 釣り道具・エサ・水槽の拡張の持ち物と、身につけていた釣り道具・エサ。
DELETE FROM "plaza_inventory" WHERE "item_id" ~ '^(rod|reel|line|sinker|bait)-' OR "item_id" = 'aquarium-slot';--> statement-breakpoint
DELETE FROM "plaza_loadout" WHERE "slot" IN ('rod', 'reel', 'line', 'sinker', 'bait');--> statement-breakpoint
-- まだ開けられていない、買って贈った釣りの品は、贈った人にコインを返す（相手が止められたときと同じ形、#26）。
DO $$
DECLARE
  gift record;
  current_balance integer;
  refund integer;
BEGIN
  FOR gift IN
    UPDATE "plaza_gifts" SET "refunded_at" = now()
    WHERE "kind" = 'bought' AND "opened_at" IS NULL AND "refunded_at" IS NULL
      AND ("item_id" ~ '^(rod|reel|line|sinker|bait)-' OR "item_id" = 'aquarium-slot')
    RETURNING "id", "from_user_id", "to_user_id", "item_id", "price"
  LOOP
    CONTINUE WHEN coalesce(gift."price", 0) <= 0;
    INSERT INTO "plaza_wallets" ("user_id") VALUES (gift."from_user_id") ON CONFLICT DO NOTHING;
    SELECT "balance" INTO current_balance FROM "plaza_wallets"
      WHERE "user_id" = gift."from_user_id" FOR UPDATE;
    refund := least(gift."price", 99999 - current_balance);
    INSERT INTO "plaza_coin_ledger"
      ("id", "user_id", "delta", "reason", "ref", "counterparty", "day", "idempotency_key", "balance_after")
    VALUES
      (gen_random_uuid(), gift."from_user_id", refund, 'refund', gift."item_id", gift."to_user_id",
       (now() AT TIME ZONE 'Asia/Tokyo')::date, 'refund:' || gift."id", current_balance + refund)
    ON CONFLICT ("idempotency_key") DO NOTHING;
    IF FOUND THEN
      UPDATE "plaza_wallets" SET "balance" = current_balance + refund, "updated_at" = now()
        WHERE "user_id" = gift."from_user_id";
    END IF;
  END LOOP;
END $$;--> statement-breakpoint
-- まだ開けられていない、無料のプレゼントの釣りの品（開けても、もう何も入らない）。
DELETE FROM "plaza_gifts"
  WHERE "opened_at" IS NULL AND "refunded_at" IS NULL
    AND ("item_id" ~ '^(rod|reel|line|sinker|bait)-' OR "item_id" = 'aquarium-slot');--> statement-breakpoint
-- 釣りの実績と、その数える物。名札に飾っていた釣りの実績・称号も外す。
DELETE FROM "plaza_achievements" WHERE "achievement_id" IN
  ('first-fish', 'catch-uncommon', 'catch-rare', 'catch-epic', 'catch-legendary', 'fish-dex',
   'big-fish', 'night-angler', 'dawn-angler', 'teamwork', 'offshore', 'aquarium', 'boot');--> statement-breakpoint
DELETE FROM "plaza_stats" WHERE "key" IN
  ('fish_caught', 'fish_uncommon', 'fish_rare', 'fish_epic', 'fish_legendary', 'dex', 'big_fish',
   'night_fish', 'dawn_fish', 'coop_fish', 'boat', 'aquarium', 'boots')
  OR "key" LIKE 'dex/%';--> statement-breakpoint
UPDATE "plaza_profiles" SET "badges" = (
    SELECT coalesce(jsonb_agg(badge), '[]'::jsonb) FROM jsonb_array_elements("badges") AS badge
    WHERE badge #>> '{}' NOT IN
      ('first-fish', 'catch-uncommon', 'catch-rare', 'catch-epic', 'catch-legendary', 'fish-dex',
       'big-fish', 'night-angler', 'dawn-angler', 'teamwork', 'offshore', 'aquarium', 'boot')
  )
  WHERE "badges" ?| ARRAY['first-fish', 'catch-uncommon', 'catch-rare', 'catch-epic', 'catch-legendary',
    'fish-dex', 'big-fish', 'night-angler', 'dawn-angler', 'teamwork', 'offshore', 'aquarium', 'boot'];--> statement-breakpoint
UPDATE "plaza_profiles" SET "title" = NULL WHERE split_part("title", ':', 1) IN
  ('first-fish', 'catch-uncommon', 'catch-rare', 'catch-epic', 'catch-legendary', 'fish-dex',
   'big-fish', 'night-angler', 'dawn-angler', 'teamwork', 'offshore', 'aquarium', 'boot');--> statement-breakpoint
-- 釣りの実績の知らせ（受信箱）。
DELETE FROM "plaza_notices" WHERE "kind" = 'achievement' AND "payload"->>'id' IN
  ('first-fish', 'catch-uncommon', 'catch-rare', 'catch-epic', 'catch-legendary', 'fish-dex',
   'big-fish', 'night-angler', 'dawn-angler', 'teamwork', 'offshore', 'aquarium', 'boot');--> statement-breakpoint
-- 釣りの勝負の記録（対決・トーナメント）。もう遊べないゲームの成績は出さない。
DELETE FROM "plaza_matches" WHERE "game" = 'fishing';--> statement-breakpoint
DELETE FROM "plaza_tournaments" WHERE "game" = 'fishing';--> statement-breakpoint
DELETE FROM "plaza_notices" WHERE "kind" = 'tournament' AND "payload"->>'game' = 'fishing';--> statement-breakpoint
-- 灯台の入口は、準備中の「ディープライン」（deep-line）になった。立った入口の実績の記録も移す。
UPDATE "plaza_stats" SET "key" = 'portals/deep-line' WHERE "key" = 'portals/fishing';--> statement-breakpoint
-- 値段の倍率：エサの倍率は花の種に使っていたので、花の種の倍率に移す。釣り道具の倍率は消す。
UPDATE "plaza_config" SET "value" = jsonb_set(
    "value",
    '{priceScale}',
    ("value"->'priceScale') - 'bait' - 'tackle'
      || jsonb_build_object('seed', coalesce("value"->'priceScale'->'bait', '100'::jsonb))
  )
  WHERE "key" = 'economy' AND "value" ? 'priceScale';
