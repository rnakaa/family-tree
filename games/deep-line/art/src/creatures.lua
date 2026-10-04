-- 魚の形ではない生きもの（カメ・タツノオトシゴ・イカ・タコ・カニ・グソクムシ・メンダコ・ダイオウイカ・
-- クジラ）と、拾うもの（長靴・ボトルメール・宝箱・幽霊船の鐘・古代の歯車）を描く。
-- 生きものは魚と同じく右を向き、泳ぐ（4コマ）・食いつく（2コマ）・暴れる（4コマ）を作る。
-- 拾うものは、光る（pulse、4コマ）だけ。

local L = ...

local C = {}

-- 道具 -------------------------------------------------------------------

-- 上から光が当たる陰（ny：-1 が上、1 が下）。境目はディザ。
local function shade(shades, x, y, ny)
  local v = (math.max(-1, math.min(1, ny)) + 1) / 2 * (#shades - 1)
  local base = math.min(#shades - 1, math.floor(v))
  local pick = shades[base + 1]
  if base + 2 <= #shades and L.dither(x, y, v - base) then
    pick = shades[base + 2]
  end
  return L.c(pick)
end

-- だ円を、陰をつけてぬる。shades は暗い→明るいの並びで、魚と同じく背（上）が暗く、腹（下）が明るい。
local function blob(g, cx, cy, rx, ry, shades, opts)
  opts = opts or {}
  for y = math.floor(cy - ry - 1), math.ceil(cy + ry + 1) do
    for x = math.floor(cx - rx - 1), math.ceil(cx + rx + 1) do
      local dx, dy = (x - cx) / rx, (y - cy) / ry
      if dx * dx + dy * dy <= 1.0 then
        if not opts.skip or not opts.skip(x, y, dx, dy) then
          local color = shade(shades, x, y, dy)
          if opts.paint then
            color = opts.paint(x, y, dx, dy) or color
          end
          L.set(g, x, y, color)
        end
      end
    end
  end
end

-- 多角形をぬる（偶奇規則）。
local function poly(g, pts, colorOf)
  local miny, maxy = math.huge, -math.huge
  for _, p in ipairs(pts) do
    miny = math.min(miny, p[2])
    maxy = math.max(maxy, p[2])
  end
  for y = math.floor(miny), math.ceil(maxy) do
    local xs = {}
    local yc = y + 0.5
    for i = 1, #pts do
      local a, b = pts[i], pts[i % #pts + 1]
      if (a[2] <= yc and b[2] > yc) or (b[2] <= yc and a[2] > yc) then
        xs[#xs + 1] = a[1] + (yc - a[2]) / (b[2] - a[2]) * (b[1] - a[1])
      end
    end
    table.sort(xs)
    for i = 1, #xs - 1, 2 do
      for x = math.floor(xs[i] + 0.5), math.floor(xs[i + 1] - 0.5) do
        local color = type(colorOf) == "function" and colorOf(x, y, (y - miny) / math.max(1, maxy - miny)) or colorOf
        L.set(g, x, y, color)
      end
    end
  end
end

-- 太さの変わる線（腕・ひれ・触手）。pts は点の列、w0→w1 で細くなる。
local function limb(g, pts, w0, w1, colorOf)
  local total = #pts - 1
  for i = 1, total do
    local a, b = pts[i], pts[i + 1]
    local steps = math.max(1, math.ceil(math.max(math.abs(b[1] - a[1]), math.abs(b[2] - a[2])) * 2))
    for s = 0, steps do
      local u = s / steps
      local x = a[1] + (b[1] - a[1]) * u
      local y = a[2] + (b[2] - a[2]) * u
      local k = ((i - 1) + u) / total
      local r = (w0 + (w1 - w0) * k) / 2
      for oy = -math.ceil(r), math.ceil(r) do
        for ox = -math.ceil(r), math.ceil(r) do
          if ox * ox + oy * oy <= r * r + 0.3 then
            local px, py = x + ox, y + oy
            L.set(g, px, py, type(colorOf) == "function" and colorOf(math.floor(px + 0.5), math.floor(py + 0.5), k, oy / math.max(0.5, r)) or colorOf)
          end
        end
      end
    end
  end
end

-- 波うつ腕の点の列：根もと (x, y) から角度 a へ、長さ len。
local function wavy(x, y, a, len, phase, amp, n)
  local pts = {}
  n = n or 8
  for i = 0, n do
    local u = i / n
    local bend = math.sin(phase + u * 3.2) * amp * u
    local px = x + math.cos(a) * len * u - math.sin(a) * bend
    local py = y + math.sin(a) * len * u + math.cos(a) * bend
    pts[#pts + 1] = { px, py }
  end
  return pts
end

local function eye(g, x, y, size, ring)
  if size >= 2 then
    for oy = 0, size - 1 do
      for ox = 0, size - 1 do
        L.set(g, x + ox, y + oy, L.c("ink1"))
      end
    end
    L.set(g, x, y, L.c("silver6"))
    if ring then
      for oy = -1, size do
        L.set(g, x - 1, y + oy, L.c(ring))
        L.set(g, x + size, y + oy, L.c(ring))
      end
    end
  else
    L.set(g, x, y, L.c("ink1"))
  end
end

-- 1匹ぶん：draw(phase, amp, mode) が絵の格子を返す。
local function animal(id, w, h, outline, draw, swimMs)
  local spr = L.sprite(w, h, 10, { "body" })
  local function finish(g)
    L.outline(g, L.c(outline))
    return g
  end
  for i = 0, 3 do
    L.put(spr, "body", i + 1, finish(draw(L.grid(w, h), i * math.pi / 2, 1.0, "swim")))
  end
  L.put(spr, "body", 5, finish(draw(L.grid(w, h), 0, 0.6, "bite")))
  L.put(spr, "body", 6, finish(draw(L.grid(w, h), math.pi, 0.6, "bite")))
  for i = 0, 3 do
    L.put(spr, "body", i + 7, finish(draw(L.grid(w, h), i * math.pi / 1.3, 2.0, "struggle")))
  end
  return spr, swimMs or 150
end

local function save_animal(dir, id, spr, swimMs)
  L.tag(spr, "swim", 1, 4, swimMs)
  L.tag(spr, "bite", 5, 6, 90)
  L.tag(spr, "struggle", 7, 10, 70)
  L.save(spr, dir, id)
end

-- 拾うもの：draw(f) を4コマ（光る）。
local function item(dir, id, w, h, outline, draw)
  local spr = L.sprite(w, h, 4, { "item" })
  for f = 0, 3 do
    local g = L.grid(w, h)
    draw(g, f)
    L.outline(g, L.c(outline))
    -- きらり（コマごとに、ふちの1点が光る）。
    L.put(spr, "item", f + 1, g)
  end
  L.tag(spr, "pulse", 1, 4, 160)
  L.save(spr, dir, id)
end

-- 生きもの -----------------------------------------------------------------

function C.sea_turtle(dir)
  local spr, ms = animal("sea-turtle", 64, 40, "ink2", function(g, ph, amp, mode)
    local flap = math.sin(ph) * amp
    -- うしろのひれ（奥）。
    limb(g, { { 14, 25 }, { 8, 29 + flap }, { 4, 31 + flap } }, 4, 2, L.c("teal1"))
    -- 前のひれ（奥側は暗く）。
    limb(g, wavy(42, 24, 2.3 + flap * 0.35, 20, ph, 2, 6), 6, 2, L.c("teal1"))
    -- 頭と首。
    local hy = 21 + (mode == "bite" and 0 or math.floor(math.sin(ph * 0.5) + 0.5))
    limb(g, { { 44, 22 }, { 52, hy } }, 7, 6, L.c("sand3"))
    blob(g, 55, hy - 0.5, 6, 4.5, { "sand2", "sand3", "sand4", "sand5" })
    -- こうら：ふちの段と、六角の模様。
    blob(g, 29, 20, 19, 11.5, { "teal1", "teal2", "sand2", "sand3", "sand4" }, {
      skip = function(x, y, dx, dy) return dy > 0.55 end,
      paint = function(x, y, dx, dy)
        if dx * dx + dy * dy > 0.82 then
          return L.c("sand1")
        end
        local hx = (x + (math.floor(y / 5) % 2) * 3) % 7
        if (y % 5 == 0 or hx == 0) and dy < 0.4 then
          return L.c("teal1")
        end
      end,
    })
    -- おなか。
    poly(g, { { 12, 25 }, { 46, 25 }, { 42, 28 }, { 16, 28 } }, L.c("gold3"))
    -- 前のひれ（手前）。
    limb(g, wavy(40, 26, 1.9 + flap * 0.45, 22, ph + 0.5, 3, 6), 7, 2, function(x, y, k, n)
      return (n < -0.3) and L.c("sand4") or L.c("sand3")
    end)
    eye(g, 57, hy - 2, 1)
    if mode ~= "swim" then
      L.set(g, 61, hy, L.c("ink1"))
    end
    return g
  end, 220)
  save_animal(dir, "sea-turtle", spr, ms)
end

function C.seahorse(dir)
  local spr, ms = animal("seahorse", 16, 16, "sand1", function(g, ph, amp, mode)
    local sway = math.sin(ph) * 0.6 * amp
    -- 体（S字）：点の列にそって丸を重ねる。
    local spine = {
      { 8 + sway, 3.5, 2.3 }, { 7.5 + sway, 5.5, 2.6 }, { 7.2, 7.5, 2.8 }, { 7.6, 9.5, 2.4 },
      { 7.0, 11.2, 1.7 }, { 5.8, 12.6, 1.3 }, { 4.6, 13.2, 1.0 }, { 4.0, 12.2, 0.8 }, { 4.8, 11.4, 0.6 },
    }
    for _, p in ipairs(spine) do
      blob(g, p[1], p[2], p[3], p[3], { "gold1", "gold2", "gold3", "gold4" }, {
        paint = function(x, y, dx, dy)
          if y % 2 == 0 and dx > 0.3 then
            return L.c("gold2")
          end
        end,
      })
    end
    -- 口（長い鼻）。
    local tip = mode == "bite" and 13 or 12
    for x = 9, tip do
      L.set(g, x + sway, 3.5 + (x - 9) * 0.15, L.c("gold3"))
    end
    -- 背びれ（ぱたぱた）。
    local f = math.floor(math.sin(ph * 2) + 1.5)
    for k = 0, f do
      L.set(g, 4.5 - k * 0.5, 7 + k, L.c("silver5"))
    end
    -- かんむり。
    L.set(g, 7 + sway, 1, L.c("gold2"))
    L.set(g, 8 + sway, 1.5, L.c("gold3"))
    eye(g, 9 + sway, 3, 1)
    return g
  end, 200)
  save_animal(dir, "seahorse", spr, ms)
end

function C.bigfin_squid(dir)
  local spr, ms = animal("bigfin-squid", 32, 32, "purple1", function(g, ph, amp, mode)
    local pulse = math.sin(ph) * amp
    -- ひれ（胴のまわりに、半すき通る）。
    blob(g, 12, 16, 11 + pulse * 0.5, 7.5 + pulse * 0.6, { "pink2", "pink3", "pink3" }, {
      paint = function(x, y) if (x + y) % 2 == 0 then return L.c("pink2") end end,
    })
    -- 胴。
    blob(g, 12, 16, 9, 4.5, { "pink2", "pink3", "pink4", "pink5" }, {
      paint = function(x, y)
        if (x * 7 + y * 13) % 11 == 0 then return L.c("purple3") end
      end,
    })
    -- 頭と目。
    blob(g, 22, 16, 3, 3.5, { "pink2", "pink3", "pink4" })
    eye(g, 22, 14, 2, "gold3")
    -- 腕（8本を、4本に見せる）。
    local reach = mode == "bite" and 9 or 7
    for i = 0, 3 do
      local a = (i - 1.5) * 0.18
      limb(g, wavy(24, 16 + (i - 1.5), a, reach, ph + i, 1.2 * amp, 5), 1.6, 0.8, L.c(i % 2 == 0 and "pink3" or "pink4"))
    end
    return g
  end, 140)
  save_animal(dir, "bigfin-squid", spr, ms)
end

function C.octopus(dir)
  local spr, ms = animal("octopus", 32, 32, "red1", function(g, ph, amp, mode)
    -- 腕（うしろの4本は暗く、前の4本は明るく）。
    for i = 0, 7 do
      local back = i % 2 == 1
      local a = 0.25 + i * 0.22 - (mode == "bite" and 0.3 or 0)
      local len = 13 + (i % 3)
      limb(g, wavy(14, 18, a, len, ph + i * 0.8, 3 * amp, 7), 3.2, 1, function(x, y, k, n)
        if not back and n > 0.4 and (x + y) % 2 == 0 then
          return L.c("sand5")
        end
        return L.c(back and "red2" or "red3")
      end)
    end
    -- 頭（胴）。
    blob(g, 11, 11, 8, 7, { "red2", "red3", "red4", "red5" }, {
      paint = function(x, y)
        if (x * 5 + y * 3) % 9 == 0 then return L.c("red2") end
      end,
    })
    eye(g, 16, 14, 2, "gold3")
    return g
  end, 170)
  save_animal(dir, "octopus", spr, ms)
end

function C.yeti_crab(dir)
  local spr, ms = animal("yeti-crab", 16, 16, "silver2", function(g, ph, amp, mode)
    -- 足。
    for i = 0, 3 do
      local x = 4 + i * 2
      local lift = (i + math.floor(ph * 2 / math.pi)) % 2
      L.set(g, x, 11, L.c("silver4"))
      L.set(g, x - 1, 12 + lift, L.c("silver4"))
      L.set(g, x - 1, 13, L.c("silver3"))
    end
    -- 体。
    blob(g, 7.5, 9, 4.5, 3, { "silver3", "silver4", "silver5", "silver6" })
    -- 毛のはさみ（前にのばす）。
    local reach = mode == "bite" and 1 or 0
    for k = 0, 4 do
      local x = 11 + k + reach
      local y = 8 + math.floor(math.sin(ph + k) * 0.6 * amp + 0.5)
      L.set(g, x, y, L.c("silver6"))
      L.set(g, x, y + 1, L.c((k % 2 == 0) and "sand5" or "silver5"))
      if k > 1 then
        L.set(g, x, y - 1, L.c("silver5"))
      end
    end
    eye(g, 10, 7, 1)
    return g
  end, 180)
  save_animal(dir, "yeti-crab", spr, ms)
end

function C.giant_isopod(dir)
  local spr, ms = animal("giant-isopod", 32, 32, "ink2", function(g, ph, amp, mode)
    -- 足（たくさん）。
    for i = 0, 6 do
      local x = 6 + i * 3
      local swing = math.floor(math.sin(ph + i * 0.9) * amp + 0.5)
      limb(g, { { x, 19 }, { x - 1 + swing, 22 }, { x - 2 + swing, 23 } }, 1, 1, L.c("purple2"))
    end
    -- 体（節のある、平たい だ円）。
    blob(g, 15, 16, 13, 5.5, { "purple1", "purple2", "silver3", "silver4", "silver5" }, {
      skip = function(x, y, dx, dy) return dy > 0.75 end,
      paint = function(x, y, dx, dy)
        if x % 3 == 0 and dy < 0.5 then return L.c("purple2") end
      end,
    })
    -- 触角と目。
    limb(g, wavy(27, 14, -0.2, 5, ph, 1, 4), 1, 1, L.c("silver4"))
    limb(g, wavy(27, 17, 0.3, 4, ph + 1, 1, 4), 1, 1, L.c("silver4"))
    L.set(g, 26, 14, L.c("ink1"))
    L.set(g, 25, 14, L.c("silver2"))
    -- しっぽ。
    poly(g, { { 2, 14 }, { 4, 12 }, { 4, 19 }, { 1, 18 } }, L.c("silver3"))
    return g
  end, 220)
  save_animal(dir, "giant-isopod", spr, ms)
end

function C.dumbo_octopus(dir)
  local spr, ms = animal("dumbo-octopus", 16, 16, "pink1", function(g, ph, amp, mode)
    local flap = math.sin(ph) * amp
    -- 耳のひれ。
    limb(g, { { 6, 5 }, { 3, 3 - flap }, { 2, 4 - flap } }, 2.5, 1.5, L.c("pink4"))
    limb(g, { { 10, 5 }, { 13, 3 - flap }, { 14, 4 - flap } }, 2.5, 1.5, L.c("pink4"))
    -- スカート（うで膜）。
    poly(g, { { 4, 8 }, { 12, 8 }, { 13 + flap, 13 }, { 8, 12 }, { 3 - flap, 13 } }, L.c("pink3"))
    -- 頭。
    blob(g, 8, 6.5, 4.5, 4, { "pink2", "pink3", "pink4", "pink5" })
    eye(g, 9, 6, 1)
    L.set(g, 6, 6, L.c("ink1"))
    return g
  end, 200)
  save_animal(dir, "dumbo-octopus", spr, ms)
end

function C.giant_squid(dir)
  local spr, ms = animal("giant-squid", 128, 64, "red1", function(g, ph, amp, mode)
    -- 長い触腕2本（いちばんうしろ）。
    for i = 0, 1 do
      local pts = wavy(78, 30 + i * 4, -0.05 + i * 0.12, 48, ph * 1.2 + i * 1.5, 5 * amp, 12)
      limb(g, pts, 2.2, 1.2, L.c("red2"))
      local tip = pts[#pts]
      blob(g, tip[1] - 2, tip[2], 4, 2, { "red2", "red3", "red4" })
    end
    -- 腕8本。
    for i = 0, 7 do
      local a = (i - 3.5) * 0.1 + (mode == "bite" and 0 or 0.05)
      limb(g, wavy(76, 32 + (i - 3.5) * 1.4, a, 26 + (i % 3) * 3, ph + i * 0.6, 4 * amp, 9), 4, 1.2, function(x, y, k, n)
        if n > 0.5 and (x % 3 == 0) then return L.c("sand5") end
        return L.c(i % 2 == 0 and "red3" or "red2")
      end)
    end
    -- 胴（外とう膜）と、尾のひれ。
    local fin = math.sin(ph) * amp * 1.5
    poly(g, { { 2, 32 }, { 14, 20 - fin }, { 20, 31 }, { 14, 44 + fin } }, L.c("red3"))
    blob(g, 38, 32, 34, 9, { "red1", "red2", "red3", "red4", "red5" }, {
      paint = function(x, y, dx, dy)
        if (x * 7 + y * 11) % 17 == 0 then return L.c("red2") end
        if dx < -0.85 then return L.c("red2") end
      end,
    })
    -- 頭と、大きな目。
    blob(g, 74, 32, 6, 8, { "red2", "red3", "red4" })
    for oy = -3, 3 do
      for ox = -3, 3 do
        if ox * ox + oy * oy <= 10 then
          L.set(g, 74 + ox, 30 + oy, L.c(ox * ox + oy * oy <= 3 and "ink1" or "gold3"))
        end
      end
    end
    L.set(g, 73, 29, L.c("silver6"))
    return g
  end, 170)
  save_animal(dir, "giant-squid", spr, ms)
end

function C.sperm_whale(dir)
  local spr, ms = animal("sperm-whale", 128, 64, "ink1", function(g, ph, amp, mode)
    local swing = math.sin(ph) * 4 * amp
    -- 尾びれ（上下にふる）。
    poly(g, { { 18, 33 }, { 4, 22 + swing }, { 1, 25 + swing }, { 10, 33 }, { 1, 41 + swing }, { 4, 44 + swing } }, L.c("navy2"))
    -- 体：うしろは細く、前（頭）は四角く大きい。
    local top = function(x)
      if x > 70 then return 18 end
      return 18 + ((70 - x) / 52) ^ 1.6 * 12
    end
    local bottom = function(x)
      if x > 96 then return 42 - (x - 96) * 0.05 end
      if x > 60 then return 44 end
      return 44 - ((60 - x) / 42) ^ 1.4 * 9
    end
    for x = 16, 122 do
      local t0, b0 = top(x), bottom(x)
      if x > 116 then
        local r = (x - 116) / 7
        t0 = t0 + r * r * 6
        b0 = b0 - r * r * 4
      end
      for y = math.floor(t0), math.ceil(b0) do
        local ny = (y - t0) / math.max(1, b0 - t0) * 2 - 1
        local color = shade({ "navy1", "navy2", "navy3", "silver2", "silver3" }, x, y, ny)
        if x > 30 and x < 100 and (math.sin(x * 0.9 + y * 0.5) > 0.92) then
          color = L.c("navy1")
        end
        L.set(g, x, y, color)
      end
    end
    -- 下あご（細い）と歯。
    local open = mode == "bite" and 3 or (mode == "struggle" and 2 or 0)
    for x = 78, 112 do
      L.set(g, x, 45 + open * (x - 78) / 34, L.c("silver4"))
      L.set(g, x, 46 + open * (x - 78) / 34, L.c("silver3"))
    end
    -- むなびれ・背のこぶ・目。
    limb(g, wavy(70, 40, 2.1 + math.sin(ph) * 0.3, 9, ph, 1, 4), 4, 2, L.c("navy2"))
    poly(g, { { 46, 22 }, { 52, 17 }, { 56, 21 } }, L.c("navy2"))
    eye(g, 90, 38, 1)
    return g
  end, 260)
  save_animal(dir, "sperm-whale", spr, ms)
end

function C.blue_whale(dir)
  local spr, ms = animal("blue-whale", 128, 48, "ink1", function(g, ph, amp, mode)
    local swing = math.sin(ph) * 3 * amp
    poly(g, { { 16, 24 }, { 3, 14 + swing }, { 0, 16 + swing }, { 8, 24 }, { 0, 32 + swing }, { 3, 34 + swing } }, L.c("blue1"))
    for x = 14, 126 do
      local t = (x - 14) / 112
      local hh = 10 * math.sin(math.pi * (t ^ 0.7) * 0.92) ^ 0.6 + 1.5
      local cy = 24 + math.sin(ph + t * 2) * 0.8 * amp * (1 - t)
      for y = math.floor(cy - hh), math.ceil(cy + hh) do
        local ny = (y - cy) / hh
        local color = shade({ "navy2", "navy3", "blue1", "blue2", "silver4", "silver5" }, x, y, ny)
        -- まだら模様。
        if ny < 0.2 and math.sin(x * 1.3) * math.cos(y * 1.7 + x * 0.4) > 0.75 then
          color = L.c("blue3")
        end
        -- のどのひだ（前の下）。
        if t > 0.62 and ny > 0.35 and y % 2 == 0 then
          color = L.c("silver3")
        end
        L.set(g, x, y, color)
      end
    end
    local open = mode ~= "swim" and 2 or 0
    for x = 104, 126 do
      L.set(g, x, 27 + open * (x - 104) / 22, L.c("navy1"))
    end
    poly(g, { { 34, 15 }, { 38, 11 }, { 40, 15 } }, L.c("navy3"))
    limb(g, wavy(88, 30, 2.0 + math.sin(ph) * 0.3, 10, ph, 1, 4), 3, 1.5, L.c("blue2"))
    eye(g, 108, 25, 1)
    return g
  end, 280)
  save_animal(dir, "blue-whale", spr, ms)
end

-- 拾うもの -----------------------------------------------------------------

function C.old_boot(dir)
  item(dir, "old-boot", 16, 16, "sand1", function(g, f)
    poly(g, { { 4, 2 }, { 9, 2 }, { 9, 10 }, { 14, 11 }, { 14, 14 }, { 3, 14 }, { 4, 8 } }, function(x, y, v)
      return L.c(v < 0.3 and "sand3" or (v < 0.8 and "sand2" or "ink2"))
    end)
    for x = 3, 14 do
      L.set(g, x, 14, L.c("ink2"))
    end
    L.set(g, 5, 4, L.c("sand4"))
    L.set(g, 6, 3, L.c("sand4"))
    -- 中からのぞくカニ。
    if f % 2 == 0 then
      L.set(g, 6, 1, L.c("red3"))
      L.set(g, 8, 1, L.c("red3"))
    end
  end)
end

function C.bottle_mail(dir)
  item(dir, "bottle-mail", 16, 16, "teal1", function(g, f)
    poly(g, { { 2, 11 }, { 9, 4 }, { 12, 7 }, { 5, 14 } }, function(x, y) return L.c((x + y) % 3 == 0 and "teal4" or "teal3") end)
    poly(g, { { 9, 4 }, { 11, 2 }, { 14, 5 }, { 12, 7 } }, L.c("teal3"))
    L.set(g, 13, 2, L.c("sand3"))
    L.set(g, 14, 3, L.c("sand3"))
    -- 中の手紙。
    for i = 0, 3 do
      L.set(g, 5 + i, 10 - i, L.c("sand5"))
    end
    -- 光が走る。
    L.set(g, 3 + f * 2, 10 - f * 2, L.c("silver6"))
  end)
end

function C.treasure(dir)
  item(dir, "treasure", 32, 32, "ink2", function(g, f)
    -- 中の金貨の光。
    poly(g, { { 6, 13 }, { 26, 13 }, { 25, 16 }, { 7, 16 } }, L.c("gold4"))
    for i = 0, 5 do
      L.set(g, 8 + i * 3, 13, L.c((i + f) % 3 == 0 and "silver6" or "gold3"))
    end
    -- 箱。
    poly(g, { { 5, 16 }, { 27, 16 }, { 27, 27 }, { 5, 27 } }, function(x, y, v)
      if y % 4 == 0 then return L.c("sand1") end
      return L.c(v < 0.5 and "sand3" or "sand2")
    end)
    -- ふた（少し開いている）。
    poly(g, { { 4, 9 }, { 26, 7 }, { 28, 12 }, { 5, 14 } }, function(x, y, v) return L.c(v < 0.4 and "sand4" or "sand3") end)
    -- 金具。
    for y = 8, 27 do
      L.set(g, 9, y, L.c("gold3"))
      L.set(g, 23, y - (y < 15 and 1 or 0), L.c("gold3"))
    end
    for x = 14, 17 do
      L.set(g, x, 18, L.c("gold3"))
      L.set(g, x, 20, L.c("gold2"))
    end
    L.set(g, 15, 19, L.c("ink1"))
    -- きらり。
    local sx, sy = 10 + f * 4, 11
    L.set(g, sx, sy - 1, L.c("silver6"))
    L.set(g, sx - 1, sy, L.c("silver6"))
    L.set(g, sx + 1, sy, L.c("silver6"))
    L.set(g, sx, sy + 1, L.c("silver6"))
  end)
end

function C.ghost_bell(dir)
  item(dir, "ghost-bell", 32, 32, "ink2", function(g, f)
    local glow = ({ "glow1", "glow2", "glow2", "glow1" })[f + 1]
    -- うっすら光る輪。
    for a = 0, 23 do
      local t = a / 24 * math.pi * 2
      L.set(g, 16 + math.cos(t) * 14, 17 + math.sin(t) * 13, L.alpha(glow, 140))
    end
    -- 鐘。
    poly(g, { { 12, 6 }, { 20, 6 }, { 22, 18 }, { 26, 24 }, { 6, 24 }, { 10, 18 } }, function(x, y, v)
      local d = math.abs(x - 15.5)
      if (x + y) % 5 == 0 then return L.c("teal2") end
      return L.c(d < 3 and "gold3" or (d < 6 and "gold2" or "sand2"))
    end)
    for x = 6, 26 do
      L.set(g, x, 24, L.c("sand1"))
    end
    -- 吊り輪と、ぶら下がる舌。
    L.set(g, 15, 4, L.c("sand2"))
    L.set(g, 16, 4, L.c("sand2"))
    L.set(g, 14, 5, L.c("sand2"))
    L.set(g, 17, 5, L.c("sand2"))
    L.set(g, 16 + (f % 2 == 0 and 0 or 1), 26, L.c("sand3"))
    L.set(g, 16 + (f % 2 == 0 and 0 or 1), 25, L.c("sand2"))
    -- 海藻。
    for y = 8, 22 do
      L.set(g, 21 + math.floor(math.sin(y * 0.6 + f) + 0.5), y, L.c("teal3"))
    end
  end)
end

function C.ancient_gear(dir)
  item(dir, "ancient-gear", 32, 32, "ink2", function(g, f)
    local glow = ({ "blue3", "blue4", "glow1", "blue4" })[f + 1]
    for y = 0, 31 do
      for x = 0, 31 do
        local dx, dy = x - 15.5, y - 15.5
        local r = math.sqrt(dx * dx + dy * dy)
        local a = math.atan(dy, dx)
        local teeth = (math.cos(a * 10) > 0.3) and 13.5 or 11
        if r <= teeth and r > 4.5 then
          local color = shade({ "silver2", "silver3", "silver4", "silver5" }, x, y, -dy / 14)
          if math.abs(r - 8) < 0.7 then
            color = L.c(glow)
          end
          if r < 6 then
            color = L.c("silver3")
          end
          L.set(g, x, y, color)
        end
      end
    end
    -- 溝（放射状）。
    for k = 0, 3 do
      local a = k * math.pi / 2 + 0.4
      for r = 5, 10 do
        L.set(g, 15.5 + math.cos(a) * r, 15.5 + math.sin(a) * r, L.c(glow))
      end
    end
  end)
end

function C.build(dir)
  C.sea_turtle(dir)
  C.seahorse(dir)
  C.bigfin_squid(dir)
  C.octopus(dir)
  C.yeti_crab(dir)
  C.giant_isopod(dir)
  C.dumbo_octopus(dir)
  C.giant_squid(dir)
  C.sperm_whale(dir)
  C.blue_whale(dir)
  C.old_boot(dir)
  C.bottle_mail(dir)
  C.treasure(dir)
  C.ghost_bell(dir)
  C.ancient_gear(dir)
end

-- ほかのファイル（sealife.lua）からも使えるように。
C.blob = blob
C.poly = poly
C.limb = limb
C.wavy = wavy
C.eye = eye
C.animal = animal
C.save_animal = save_animal
C.item = item
C.shade = shade

return C
