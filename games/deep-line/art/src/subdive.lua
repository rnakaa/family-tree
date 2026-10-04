-- 潜水艇モード（2人で遊ぶ）の絵：2人の潜水艇（黄色と青緑）・電気クラゲ・修理の箱・サメ・洞窟の鉱石。
-- サメは、魚の決めごと（fish.lua）ではなく、ここで形を1つずつ決めて描く（サメらしく見えるように）。

local L = ...

local D = {}

local function rect(g, x0, y0, x1, y1, color)
  for y = y0, y1 do
    for x = x0, x1 do
      L.set(g, x, y, color)
    end
  end
end

-- 潜水艇（32×20、右向き）：まるい胴・窓・上の塔・うしろのプロペラ（回る、4コマ）・前のライト。
-- colors は { 暗い, 中, 明るい, いちばん明るい }。
local function submarine(dir, name, colors)
  local spr = L.sprite(32, 20, 4, { "hull" })
  for f = 0, 3 do
    local g = L.grid(32, 20)
    -- 胴（横長のだ円）。上から光、下は暗い。
    for y = 6, 17 do
      for x = 5, 28 do
        local dx, dy = (x - 16.5) / 11.5, (y - 11.5) / 5.6
        if dx * dx + dy * dy <= 1 then
          local c = dy < -0.45 and colors[4] or (dy < 0.1 and colors[3] or (dy < 0.6 and colors[2] or colors[1]))
          L.set(g, x, y, L.c(c))
        end
      end
    end
    -- 塔とのぞき筒。
    rect(g, 13, 3, 19, 6, L.c(colors[3]))
    rect(g, 13, 3, 19, 3, L.c(colors[4]))
    rect(g, 17, 0, 17, 2, L.c("silver3"))
    rect(g, 17, 0, 19, 0, L.c("silver3"))
    -- 窓（3つ）。
    for _, wx in ipairs({ 12, 17, 22 }) do
      rect(g, wx, 9, wx + 2, 11, L.c("navy2"))
      L.set(g, wx, 9, L.c("blue5"))
      L.set(g, wx + 1, 9, L.c("blue4"))
    end
    -- 前のライト。
    L.set(g, 28, 11, L.c("gold4"))
    L.set(g, 29, 11, L.c("gold4"))
    L.set(g, 29, 12, L.c("gold3"))
    -- うしろのプロペラ（回る）。
    rect(g, 3, 11, 5, 12, L.c("silver3"))
    local blade = ({ { -3, 3 }, { -2, 2 }, { 0, 0 }, { 2, -2 } })[f + 1]
    for k = 0, 3 do
      L.set(g, 2, 11 + math.floor(blade[1] * k / 3 + 0.5), L.c("silver5"))
      L.set(g, 2, 12 + math.floor(blade[2] * k / 3 + 0.5), L.c("silver4"))
    end
    -- 横のひれ。
    rect(g, 7, 15, 10, 16, L.c(colors[1]))
    L.outline(g, L.c("ink2"))
    L.put(spr, "hull", f + 1, g)
  end
  L.tag(spr, "run", 1, 4, 80)
  L.save(spr, dir, name)
end

-- 電気クラゲ（16×16）：黄色く光るかさと、青白い触手。光り方は Godot が、ためる・ビリビリで変える。
local function shock_jelly(dir)
  local spr = L.sprite(16, 16, 4, { "body" })
  for f = 0, 3 do
    local g = L.grid(16, 16)
    local squeeze = (f == 1 or f == 2) and 1 or 0
    local top = 2 + (f == 2 and 1 or 0) - squeeze
    local w = 6 - squeeze
    for y = 0, 5 do
      local half = math.floor(w * math.sqrt(math.max(0, 1 - ((5 - y) / 6) ^ 2)) + 0.5)
      for x = 8 - half, 7 + half do
        local inner = math.abs(x - 7.5) < half - 1.5 and y < 4
        local col = inner and L.alpha("gold3", 190) or L.alpha("gold2", 210)
        if y == 0 or (x == 8 - half or x == 7 + half) then
          col = L.alpha("gold4", 240)
        end
        L.set(g, x, top + y, col)
      end
    end
    -- かさの中の、いなずまの模様。
    for _, p in ipairs({ { 6, 2 }, { 7, 3 }, { 6, 4 }, { 9, 2 }, { 10, 3 }, { 9, 4 } }) do
      L.set(g, p[1], top + p[2], L.c("silver6"))
    end
    for i, x in ipairs({ 4, 6, 8, 10, 12 }) do
      for y = 0, 6 do
        local sway = math.floor(math.sin(f * math.pi / 2 + y * 0.9 + i) * 1.2 + 0.5)
        L.set(g, x - 1 + sway + squeeze * (x < 8 and 1 or -1), top + 6 + y, L.alpha("blue5", 190 - y * 15))
      end
    end
    L.put(spr, "body", f + 1, g)
  end
  L.tag(spr, "drift", 1, 4, 200)
  L.save(spr, dir, "shock-jelly")
end

-- 修理の箱（16×16）：泡に入った、赤い十字の白い箱。ゆらゆら光る（4コマ）。
local function repair(dir)
  local spr = L.sprite(16, 16, 4, { "box" })
  for f = 0, 3 do
    local g = L.grid(16, 16)
    for a = 0, 31 do
      local t = a / 32 * math.pi * 2
      L.set(g, 7.5 + math.cos(t) * 7, 7.5 + math.sin(t) * 7, L.alpha("blue5", 170))
    end
    rect(g, 4, 5, 11, 11, L.c("silver5"))
    rect(g, 4, 5, 11, 5, L.c("silver6"))
    rect(g, 7, 6, 8, 10, L.c("red3"))
    rect(g, 5, 7, 10, 8, L.c("red3"))
    L.set(g, 4 + f * 2, 3, L.c("silver6"))
    L.put(spr, "box", f + 1, g)
  end
  L.tag(spr, "float", 1, 4, 180)
  L.save(spr, dir, "repair")
end

-- 多角形の中か（偶奇の規則）。
local function inPoly(pts, x, y)
  local inside = false
  local j = #pts
  for i = 1, #pts do
    local xi, yi = pts[i][1], pts[i][2]
    local xj, yj = pts[j][1], pts[j][2]
    if (yi > y) ~= (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi then
      inside = not inside
    end
    j = i
  end
  return inside
end

-- サメ（64×32、右向き）。とがった鼻・背は青みの灰色で腹は白（境目の線）・高い三角の背びれ・
-- 上が長い尾びれ・大きな胸びれ・えらの切れ目5本・小さな黒い目・口の線（かみつくときは歯）。
-- phase は泳ぎの位相、amp は尾のふれ、mode は swim / bite / struggle。
local function sharkFrame(phase, amp, mode, bend)
  local g = L.grid(64, 32)
  local lunge = mode == "bite" and 1 or 0
  -- 体（鼻先から背、尾の付け根、腹へ）。
  local body = {
    { 62, 16.5 }, { 60, 14.2 }, { 56, 12 }, { 50, 10.4 }, { 42, 9.4 }, { 34, 9.6 }, { 26, 11 },
    { 19, 13 }, { 14, 14.6 }, { 11, 15.2 }, { 11, 17.6 }, { 14, 18.2 }, { 20, 19.6 },
    { 28, 21 }, { 36, 21.6 }, { 44, 21.2 }, { 50, 20.2 }, { 55, 19 }, { 59, 18 }, { 61.5, 17.3 },
  }
  local dorsal = { { 45, 9.8 }, { 36.5, 0.5 }, { 35.5, 1.2 }, { 35, 6 }, { 33, 10.2 } }
  local dorsal2 = { { 20, 13 }, { 16.5, 10.2 }, { 16, 11 }, { 16.5, 14 } }
  local pectoral = { { 50, 19.4 }, { 40.5, 21.2 }, { 35.5, 26.5 }, { 33, 29 }, { 38, 27.2 }, { 45, 22.6 } }
  local pelvic = { { 27, 20.8 }, { 23, 20.4 }, { 20.5, 23.6 } }
  local anal = { { 19, 19.4 }, { 16, 18.6 }, { 14.5, 21 } }
  -- 尾びれ：上のふくらみがずっと長い（サメらしい形）。
  local tail = {
    { 14, 14.8 }, { 8, 9 }, { 1, 1.5 }, { 2.5, 5.5 }, { 5.5, 11.5 }, { 8.5, 16.2 },
    { 5, 22 }, { 3.5, 24.5 }, { 8, 22 }, { 14, 18 },
  }
  local parts = { { body, "body" }, { dorsal, "fin" }, { dorsal2, "fin" }, { pectoral, "fin" }, { pelvic, "fin" }, { anal, "fin" }, { tail, "fin" } }
  -- 泳ぐ：うしろ半分が上下にゆれる（尾ほど大きく）。
  local function sway(x)
    local k = math.max(0, (30 - x) / 30)
    return math.sin(phase) * amp * k * k + (bend or 0) * k
  end
  local kind = {}
  for y = 0, 31 do
    kind[y] = {}
    for x = 0, 63 do
      local sx = x + 0.5 - lunge
      local sy = y + 0.5 - sway(sx)
      for _, part in ipairs(parts) do
        if inPoly(part[1], sx, sy) then
          kind[y][x] = part[2]
          break
        end
      end
    end
  end
  -- 背と腹の境目（鼻先から尾の付け根まで、体の下から 4 割くらい）。
  local function counter(x)
    local t = (x - 12) / 50
    return 15.2 + t * 1.2 + math.sin(t * math.pi) * 0.9
  end
  for y = 0, 31 do
    for x = 0, 63 do
      local k = kind[y][x]
      if k then
        local sx = x + 0.5 - lunge
        local sy = y + 0.5 - sway(sx)
        local col
        if k == "body" then
          local line = counter(sx)
          if sy > line + 0.5 then
            -- 白い腹（下のふちは少し影）。
            local below = kind[y + 1] and kind[y + 1][x]
            col = (below ~= "body") and "silver4" or (sy > line + 3.5 and "silver5" or "silver6")
          elseif sy > line - 0.5 then
            col = "silver4"
          else
            -- 背：青みの灰色。上ほど暗く、いちばん上の1ドットは光。
            local above = kind[y - 1] and kind[y - 1][x]
            if above ~= "body" and above ~= "fin" then
              col = "silver4"
            elseif sy < line - 3.5 then
              col = "silver2"
            else
              col = "silver3"
            end
          end
        else
          -- ひれ：背より少し暗い。前のふち（右）は明るく。
          local right = kind[y][x + 1]
          col = "silver2"
          if right == nil then
            col = "silver3"
          end
        end
        L.set(g, x, y, L.c(col))
      end
    end
  end
  -- 胸びれの付け根の影。
  for i = 0, 3 do
    L.set(g, 44 - i + lunge, 20 + math.floor(i / 2), L.c("silver3"))
  end
  -- えらの切れ目（5本、少し曲がる）。
  for i = 0, 4 do
    local gx = 44 + i * 2 + lunge
    for k = 0, 3 do
      local y = 13.4 + k + (k == 3 and 0 or 0)
      L.set(g, gx - (k == 3 and 0.6 or 0), y + sway(gx), L.c("ink2"))
    end
  end
  -- 目：小さく黒い（上に細い光）。
  L.set(g, 56 + lunge, 13.4, L.c("ink1"))
  L.set(g, 57 + lunge, 13.4, L.c("ink1"))
  L.set(g, 56 + lunge, 12.4, L.c("silver3"))
  -- 口：鼻の下に、うしろへ曲がる線。かみつくときは大きく開いて、歯が見える。
  if mode == "bite" then
    for x = 50, 60 do
      local top = 17.2 + (60 - x) * 0.12
      local open = math.min(4, (60 - x) * 0.45)
      for y = math.floor(top), math.floor(top + open) do
        L.set(g, x + lunge, y, L.c(y == math.floor(top) and "silver6" or "red1"))
      end
      if x % 2 == 0 then
        L.set(g, x + lunge, math.floor(top + 1), L.c("silver6"))
        L.set(g, x + lunge, math.floor(top + open), L.c("silver6"))
      end
      L.set(g, x + lunge, math.floor(top + open) + 1, L.c("silver5"))
    end
  else
    for x = 52, 59 do
      L.set(g, x + lunge, 18.6 + (59 - x) * 0.1, L.c("silver3"))
    end
    L.set(g, 52 + lunge, 19.6, L.c("silver2"))
  end
  L.outline(g, L.c("ink2"))
  return g
end

local function shark(dir)
  local spr = L.sprite(64, 32, 10, { "body" })
  for i = 0, 3 do
    L.put(spr, "body", i + 1, sharkFrame(i * math.pi / 2, 2.0, "swim", 0))
  end
  L.put(spr, "body", 5, sharkFrame(0, 1.0, "bite", 0))
  L.put(spr, "body", 6, sharkFrame(math.pi, 1.0, "bite", 0))
  for i = 0, 3 do
    local bend = (i % 2 == 0) and -2.5 or 2.5
    L.put(spr, "body", i + 7, sharkFrame(i * math.pi / 1.3, 3.5, "struggle", bend))
  end
  L.tag(spr, "swim", 1, 4, 130)
  L.tag(spr, "bite", 5, 6, 90)
  L.tag(spr, "struggle", 7, 10, 70)
  L.save(spr, dir, "shark")
end

-- 鉱石（16×16）：岩のかたまりに、色のついた鉱石（銅・銀・金）や水晶が入っている。きらっと光る（4コマ）。
-- colors は { 暗い, 中, 明るい, いちばん明るい }。crystal なら、とがった結晶が上へのびる。
local function ore(dir, name, colors, crystal)
  local spr = L.sprite(16, 16, 4, { "ore" })
  for f = 0, 3 do
    local g = L.grid(16, 16)
    -- 岩のかたまり（下が平たい、まるい形）。
    for y = 6, 15 do
      for x = 1, 14 do
        local dx, dy = (x - 7.5) / 6.6, (y - 11.5) / 4.6
        if dx * dx + dy * dy <= 1 and y <= 14 then
          local c = dy < -0.5 and "silver3" or (dy < 0.3 and "silver2" or "silver1")
          if L.dither(x, y, 0.25) and dy > -0.5 then
            c = "silver2"
          end
          L.set(g, x, y, L.c(c))
        end
      end
    end
    if crystal then
      -- とがった結晶3本（まん中が高い）。
      for _, s in ipairs({ { 3, 6, 3 }, { 7, 1, 3 }, { 11, 4, 3 } }) do
        local x0, top, w = s[1], s[2], s[3]
        for y = top, 11 do
          for x = x0, x0 + w - 1 do
            -- 先は、とがらせる。
            local tip = math.abs(x - (x0 + 1)) > (y - top)
            if not tip then
              local c = x == x0 and colors[4] or (x == x0 + w - 1 and colors[2] or colors[3])
              L.set(g, x, y, L.c(c))
            end
          end
        end
      end
    else
      -- 鉱石の粒（いくつか、岩から顔を出す）。
      for _, p in ipairs({ { 4, 8, 2 }, { 9, 7, 3 }, { 6, 11, 2 }, { 11, 11, 1 } }) do
        local cx, cy, r = p[1], p[2], p[3]
        for y = cy - r, cy + r do
          for x = cx - r, cx + r do
            local d = ((x - cx) ^ 2 + (y - cy) ^ 2) / (r * r + 0.5)
            if d <= 1 then
              local c = (y < cy and x <= cx) and colors[4] or (d < 0.5 and colors[3] or colors[2])
              L.set(g, x, y, L.c(c))
            end
          end
        end
      end
    end
    L.outline(g, L.c("ink2"))
    -- きらっ（コマごとに場所が変わる十字の光。1コマは光らない）。
    local spark = ({ { 9, 6 }, { 5, 8 }, nil, { 11, 10 } })[f + 1]
    if crystal then
      spark = ({ { 8, 2 }, { 5, 7 }, nil, { 12, 5 } })[f + 1]
    end
    if spark then
      local sx, sy = spark[1], spark[2]
      L.set(g, sx, sy, L.c("silver6"))
      L.set(g, sx - 1, sy, L.alpha(colors[4], 220))
      L.set(g, sx + 1, sy, L.alpha(colors[4], 220))
      L.set(g, sx, sy - 1, L.alpha(colors[4], 220))
      L.set(g, sx, sy + 1, L.alpha(colors[4], 220))
    end
    L.put(spr, "ore", f + 1, g)
  end
  L.tag(spr, "glint", 1, 4, 160)
  L.save(spr, dir, name)
end

function D.build(dir)
  submarine(dir, "sub-a", { "gold1", "gold2", "gold3", "gold4" })
  submarine(dir, "sub-b", { "teal1", "teal2", "teal3", "teal4" })
  shock_jelly(dir)
  repair(dir)
  shark(dir)
  ore(dir, "ore-copper", { "red2", "red3", "red4", "red5" })
  ore(dir, "ore-silver", { "silver3", "silver4", "silver5", "silver6" })
  ore(dir, "ore-gold", { "gold1", "gold2", "gold3", "gold4" })
  ore(dir, "ore-crystal", { "teal3", "glow1", "glow2", "silver6" }, true)
end

return D
