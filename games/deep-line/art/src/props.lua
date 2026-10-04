-- 魚のほかの絵：ルアー・クラゲ・変な形の金属片・船・釣り人・海藻・岩・雲・カモメ・コイン・泡。

local L = ...

local P = {}

local function rect(g, x0, y0, x1, y1, color)
  for y = y0, y1 do
    for x = x0, x1 do
      L.set(g, x, y, color)
    end
  end
end

-- ルアー（8×8）：銀のスプーンに赤い目印と針。光が上から下へ走る（4コマ）。
function P.lure(dir)
  local spr = L.sprite(8, 8, 4, { "lure" })
  for f = 0, 3 do
    local g = L.grid(8, 8)
    -- 糸を結ぶ輪。
    L.set(g, 4, 0, L.c("silver4"))
    -- スプーン（しずく形）。
    local rows = { { 3, 5 }, { 2, 5 }, { 2, 6 }, { 2, 6 }, { 3, 5 } }
    for i, r in ipairs(rows) do
      for x = r[1], r[2] do
        local shade = (x <= 3) and "silver5" or (x >= 5 and "silver3" or "silver4")
        if i - 1 == f then
          shade = "silver6"
        end
        L.set(g, x, i, L.c(shade))
      end
    end
    L.set(g, 4, 3, L.c("red3"))
    L.set(g, 5, 3, L.c("red2"))
    -- 針。
    L.set(g, 4, 6, L.c("silver3"))
    L.set(g, 4, 7, L.c("silver3"))
    L.set(g, 5, 7, L.c("silver3"))
    L.set(g, 6, 6, L.c("silver4"))
    L.outline(g, L.c("ink2"))
    L.put(spr, "lure", f + 1, g)
  end
  L.tag(spr, "shine", 1, 4, 120)
  L.save(spr, dir, "lure")
end

-- クラゲ（16×16）：半透明のかさと、ゆれる触手（4コマ）。かさが縮むと少し上がる。
function P.jellyfish(dir)
  local spr = L.sprite(16, 16, 4, { "body", "glow" })
  for f = 0, 3 do
    local g = L.grid(16, 16)
    local glow = L.grid(16, 16)
    local squeeze = (f == 1 or f == 2) and 1 or 0
    local top = 2 + (f == 2 and 1 or 0) - squeeze
    local w = 6 - squeeze
    for y = 0, 5 do
      local half = math.floor(w * math.sqrt(math.max(0, 1 - ((5 - y) / 6) ^ 2)) + 0.5)
      for x = 8 - half, 7 + half do
        local inner = math.abs(x - 7.5) < half - 1.5 and y < 4
        local col = inner and L.alpha("pink4", 170) or L.alpha("pink3", 200)
        if y == 0 or (x == 8 - half or x == 7 + half) then
          col = L.alpha("pink5", 230)
        end
        L.set(g, x, top + y, col)
      end
    end
    -- かさの中の模様（4つの丸）。
    for _, x in ipairs({ 6, 9 }) do
      L.set(glow, x, top + 3, L.alpha("pink5", 160))
    end
    -- 触手。
    for i, x in ipairs({ 4, 6, 8, 10, 12 }) do
      for y = 0, 6 do
        local sway = math.floor(math.sin(f * math.pi / 2 + y * 0.9 + i) * 1.2 + 0.5)
        L.set(g, x - 1 + sway + squeeze * (x < 8 and 1 or -1), top + 6 + y, L.alpha("pink4", 150 - y * 12))
      end
    end
    L.put(spr, "body", f + 1, g)
    L.put(spr, "glow", f + 1, glow)
  end
  L.tag(spr, "drift", 1, 4, 220)
  L.save(spr, dir, "jellyfish")
end

-- 変な形の金属片（16×16）：魚ではない。ふちの欠けた板に、回路のような溝。溝が光る（2コマ）。
function P.metal(dir)
  local spr = L.sprite(16, 16, 2, { "plate", "glow" })
  local shape = {
    "................",
    "......####......",
    "....########....",
    "...##########...",
    "..############..",
    "..#############.",
    ".##############.",
    ".#############..",
    ".############...",
    "..###########...",
    "..##########....",
    "...#########....",
    "....#######.....",
    ".....####.......",
    "................",
    "................",
  }
  local circuit = {
    { 4, 5 }, { 5, 5 }, { 6, 5 }, { 7, 5 }, { 7, 6 }, { 7, 7 }, { 8, 7 }, { 9, 7 }, { 10, 7 },
    { 10, 8 }, { 10, 9 }, { 5, 9 }, { 6, 9 }, { 6, 10 }, { 7, 10 }, { 8, 10 }, { 11, 5 }, { 11, 4 },
  }
  for f = 0, 1 do
    local g = L.grid(16, 16)
    local glow = L.grid(16, 16)
    for y, row in ipairs(shape) do
      for x = 1, #row do
        if row:sub(x, x) == "#" then
          local shade = (x + y < 14) and "silver4" or ((x + y < 20) and "silver3" or "silver2")
          if L.dither(x, y, 0.15) then
            shade = "silver3"
          end
          L.set(g, x - 1, y - 1, L.c(shade))
        end
      end
    end
    for i, p in ipairs(circuit) do
      L.set(g, p[1], p[2], L.c("navy1"))
      local lit = (f == 0) and (i % 2 == 0) or (i % 2 == 1)
      L.set(glow, p[1], p[2], lit and L.c("glow1") or L.alpha("glow2", 120))
    end
    L.outline(g, L.c("ink2"))
    L.put(spr, "plate", f + 1, g)
    L.put(spr, "glow", f + 1, glow)
  end
  L.tag(spr, "pulse", 1, 2, 400)
  L.save(spr, dir, "metal")
end

-- 船（64×24）：木の小舟。波でゆれる（2コマ）。
function P.boat(dir)
  local spr = L.sprite(64, 24, 2, { "hull" })
  for f = 0, 1 do
    local g = L.grid(64, 24)
    local y0 = 10 + f
    for y = 0, 7 do
      local inset = math.floor((y / 7) ^ 1.6 * 9)
      for x = 4 + inset, 59 - inset - (y > 3 and 2 or 0) do
        local plank = (y == 2 or y == 5) and "sand2" or ((y < 2) and "sand4" or "sand3")
        if x % 13 == 0 and y > 1 then
          plank = "sand2"
        end
        L.set(g, x, y0 + y, L.c(plank))
      end
    end
    -- へりと、水に入っている所の線。
    rect(g, 3, y0 - 1, 60, y0 - 1, L.c("sand5"))
    rect(g, 10, y0 + 6, 52, y0 + 6, L.c("red2"))
    -- 小屋。
    rect(g, 40, y0 - 8, 52, y0 - 2, L.c("silver5"))
    rect(g, 39, y0 - 9, 53, y0 - 9, L.c("red3"))
    rect(g, 43, y0 - 6, 45, y0 - 4, L.c("blue4"))
    rect(g, 48, y0 - 6, 50, y0 - 4, L.c("blue4"))
    L.set(g, 43, y0 - 6, L.c("silver6"))
    L.set(g, 48, y0 - 6, L.c("silver6"))
    L.outline(g, L.c("ink2"))
    L.put(spr, "hull", f + 1, g)
  end
  L.tag(spr, "bob", 1, 2, 600)
  L.save(spr, dir, "boat")
end

-- 釣り人（24×24）：帽子とベストの人。竿は Godot で線として描く（しなるので）。
-- 待つ（2コマ）・ためる（1コマ）・投げる（2コマ）・巻く（2コマ）。
function P.angler(dir)
  local spr = L.sprite(24, 24, 7, { "body" })
  local function person(lean, arm, bob)
    local g = L.grid(24, 24)
    local x0 = 9 + lean
    local y0 = 4 + bob
    -- 帽子。
    rect(g, x0 - 1, y0, x0 + 5, y0, L.c("gold2"))
    rect(g, x0, y0 - 2, x0 + 4, y0 - 1, L.c("gold3"))
    -- 顔。
    rect(g, x0, y0 + 1, x0 + 4, y0 + 4, L.c("sand4"))
    L.set(g, x0 + 3, y0 + 2, L.c("ink1"))
    L.set(g, x0 + 4, y0 + 3, L.c("red4"))
    -- 体（ベスト）。
    rect(g, x0 - lean, y0 + 5, x0 + 4 - lean, y0 + 11, L.c("teal3"))
    rect(g, x0 + 1 - lean, y0 + 5, x0 + 3 - lean, y0 + 10, L.c("blue4"))
    rect(g, x0 - lean, y0 + 11, x0 + 4 - lean, y0 + 11, L.c("teal2"))
    -- 腕（竿を持つ手の位置）。
    local hx, hy = x0 + 5 + arm[1], y0 + 7 + arm[2]
    L.set(g, x0 + 4, y0 + 6, L.c("teal3"))
    L.set(g, hx - 1, hy, L.c("sand4"))
    L.set(g, hx, hy, L.c("sand4"))
    -- 足（船のへりに座っている）。
    rect(g, x0 - lean, y0 + 12, x0 + 4 - lean, y0 + 13, L.c("navy3"))
    rect(g, x0 + 3 - lean, y0 + 14, x0 + 6 - lean, y0 + 15, L.c("navy3"))
    rect(g, x0 + 5 - lean, y0 + 16, x0 + 7 - lean, y0 + 16, L.c("sand2"))
    L.outline(g, L.c("ink2"))
    return g
  end
  local frames = {
    person(0, { 0, 0 }, 0),
    person(0, { 0, 0 }, 1),
    person(-1, { -3, -3 }, 0),
    person(1, { 2, -4 }, 0),
    person(1, { 3, 0 }, 0),
    person(0, { 1, 1 }, 0),
    person(0, { 0, -1 }, 0),
  }
  for i, g in ipairs(frames) do
    L.put(spr, "body", i, g)
  end
  L.tag(spr, "idle", 1, 2, 500)
  L.tag(spr, "charge", 3, 3, 100)
  L.tag(spr, "cast", 4, 5, 90)
  L.tag(spr, "reel", 6, 7, 120)
  L.save(spr, dir, "angler")
end

-- 海藻（16×48）：根もとから先へ、ゆれが大きくなる（4コマ）。
function P.seaweed(dir)
  local spr = L.sprite(16, 48, 4, { "weed" })
  for f = 0, 3 do
    local g = L.grid(16, 48)
    for _, strand in ipairs({ { 6, 0 }, { 9, 1.7 } }) do
      for y = 47, 4, -1 do
        local h = (47 - y) / 43
        local x = strand[1] + math.sin(f * math.pi / 2 + y * 0.22 + strand[2]) * 2.5 * h
        local col = (y % 6 < 3) and "teal3" or "teal4"
        L.set(g, x, y, L.c(col))
        L.set(g, x + 1, y, L.c("teal2"))
        if y % 9 == 0 then
          L.set(g, x + 2, y - 1, L.c("teal4"))
          L.set(g, x - 1, y - 1, L.c("teal3"))
        end
      end
    end
    L.outline(g, L.c("teal1"))
    L.put(spr, "weed", f + 1, g)
  end
  L.tag(spr, "sway", 1, 4, 260)
  L.save(spr, dir, "seaweed")
end

-- 岩（48×24）：海の壁の出っぱり。
function P.rock(dir)
  local spr = L.sprite(48, 24, 1, { "rock" })
  local g = L.grid(48, 24)
  for x = 0, 47 do
    local top = 6 + math.floor(math.sin(x * 0.35) * 3 + math.sin(x * 0.9) * 1.5)
    for y = top, 23 do
      local v = (y - top) / (24 - top)
      local col = v < 0.2 and "silver3" or (v < 0.55 and "silver2" or "navy2")
      if L.dither(x, y, 0.25) and v > 0.15 and v < 0.6 then
        col = "silver3"
      end
      L.set(g, x, y, L.c(col))
    end
  end
  L.outline(g, L.c("ink2"))
  L.put(spr, "rock", 1, g)
  L.save(spr, dir, "rock")
end

-- 雲（32×12）。
function P.cloud(dir)
  local spr = L.sprite(32, 12, 1, { "cloud" })
  local g = L.grid(32, 12)
  for _, b in ipairs({ { 9, 7, 6 }, { 17, 5, 7 }, { 24, 7, 5 } }) do
    for y = 0, 11 do
      for x = 0, 31 do
        local d = ((x - b[1]) / b[3]) ^ 2 + ((y - b[2]) / (b[3] * 0.7)) ^ 2
        if d <= 1 and y <= 10 then
          L.set(g, x, y, L.c(y > 7 and "silver5" or "silver6"))
        end
      end
    end
  end
  L.put(spr, "cloud", 1, g)
  L.save(spr, dir, "cloud")
end

-- カモメ（8×6）：はばたく（2コマ）。
function P.gull(dir)
  local spr = L.sprite(8, 6, 2, { "gull" })
  local shapes = {
    { "........", "##....##", ".##..##.", "..####..", "...##...", "........" },
    { "........", "........", "..####..", "########", "...##...", "........" },
  }
  for f, rows in ipairs(shapes) do
    local g = L.grid(8, 6)
    for y, row in ipairs(rows) do
      for x = 1, 8 do
        if row:sub(x, x) == "#" then
          L.set(g, x - 1, y - 1, L.c((y == 4 and x == 5) and "gold3" or "silver6"))
        end
      end
    end
    L.outline(g, L.c("silver2"))
    L.put(spr, "gull", f, g)
  end
  L.tag(spr, "fly", 1, 2, 220)
  L.save(spr, dir, "gull")
end

-- コイン（8×8）：くるっと回る（4コマ）。
function P.coin(dir)
  local spr = L.sprite(8, 8, 4, { "coin" })
  for f = 0, 3 do
    local g = L.grid(8, 8)
    local w = ({ 3, 2, 1, 2 })[f + 1]
    for y = 1, 6 do
      for x = 4 - w, 3 + w do
        local col = (x < 4) and "gold3" or "gold2"
        if y == 2 and x == 4 - w then
          col = "gold4"
        end
        L.set(g, x, y, L.c(col))
      end
    end
    L.outline(g, L.c("gold1"))
    L.put(spr, "coin", f + 1, g)
  end
  L.tag(spr, "spin", 1, 4, 140)
  L.save(spr, dir, "coin")
end

-- 泡（6×6）。
function P.bubble(dir)
  local spr = L.sprite(6, 6, 1, { "bubble" })
  local g = L.grid(6, 6)
  for _, p in ipairs({ { 2, 0 }, { 3, 0 }, { 1, 1 }, { 4, 1 }, { 0, 2 }, { 5, 2 }, { 0, 3 }, { 5, 3 }, { 1, 4 }, { 4, 4 }, { 2, 5 }, { 3, 5 } }) do
    L.set(g, p[1], p[2], L.alpha("blue5", 200))
  end
  L.set(g, 2, 1, L.c("silver6"))
  L.put(spr, "bubble", 1, g)
  L.save(spr, dir, "bubble")
end

function P.build(dir)
  P.lure(dir)
  P.jellyfish(dir)
  P.metal(dir)
  P.boat(dir)
  P.angler(dir)
  P.seaweed(dir)
  P.rock(dir)
  P.cloud(dir)
  P.gull(dir)
  P.coin(dir)
  P.bubble(dir)
end

return P
