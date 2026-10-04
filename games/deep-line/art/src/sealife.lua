-- 増えた生きもの（魚・魚の形ではない生きもの）と、拾うものを描く。
-- 魚は fish.lua の決めごと（spec）を F.specs に足す。決めごとだけで描けない飾り（くちばし・牙・長い吻・
-- 長い糸・とげの扇など）は、spec.under（体のうしろ）・spec.over（体の上）・spec.post（縁取りの後に
-- 点を打つ）で足す。under / over は別の格子に描いて縁取りをしてから重ねる。
-- 魚の形ではない生きものと拾うものは、creatures.lua の道具（C.animal / C.item など）で描く。

local L, F, C = ...

local N = {}

local blob, poly, limb, wavy, eye = C.blob, C.poly, C.limb, C.wavy, C.eye
local animal, save_animal, item, shade = C.animal, C.save_animal, C.item, C.shade

-- fish.lua と同じ体の形（飾りを体にそろえて置くため）。
local shapes = {
  fusiform = function(t)
    return math.sin(math.pi * (t ^ 0.8) * 0.93) ^ 0.75
  end,
  deep = function(t)
    return math.sin(math.pi * (t ^ 0.9) * 0.92) ^ 0.5
  end,
  flat = function(t)
    return math.sin(math.pi * (t ^ 0.6) * 0.9) ^ 0.45
  end,
  oval = function(t)
    return math.sin(math.pi * (t ^ 0.85) * 0.92) ^ 0.55
  end,
  eel = function(t)
    return math.min(1, (t * 5) ^ 0.5) * math.min(1, ((1 - t) * 9 + 0.15) ^ 0.5)
  end,
  round = function(t)
    return math.sqrt(math.max(0, 1 - (t * 2 - 1) ^ 2)) ^ 0.8
  end,
  shark = function(t)
    return math.sin(math.pi * (t ^ 0.62) * 0.9) ^ 0.7
  end,
}

-- F.draw と同じ置き方で、体の位置を返す（t：尾の付け根 0 → 鼻先 1）。
local function geo(spec, phase, amp, mode, bend)
  local G = { phase = phase, amp = amp, mode = mode, bend = bend or 0 }
  local len, ht = spec.len, spec.ht
  local tailLen = math.max(2, math.floor(len * (spec.tailFrac or 0.24) + 0.5))
  local bodyLen = len - tailLen
  G.bx0 = math.floor((spec.w - len) / 2) + tailLen + (mode == "bite" and (spec.lunge or 1) or 0)
  G.bx1 = G.bx0 + bodyLen - 1
  local cy0 = spec.h / 2 - 0.5 + (spec.dy or 0)
  local shape = shapes[spec.shape]
  function G.x(t)
    return G.bx0 + (bodyLen - 1) * t
  end
  function G.half(t)
    return math.max(ht * 0.12, ht / 2 * shape(t))
  end
  function G.center(t)
    local wave = amp * math.sin(phase + (1 - t) * 2.4) * (1 - t) ^ 1.4
    return cy0 + wave + G.bend * (t - 0.5) * 2
  end
  function G.top(t)
    return G.center(t) - G.half(t)
  end
  function G.bottom(t)
    return G.center(t) + G.half(t)
  end
  G.noseY = G.center(1) + G.half(1) * 0.35
  return G
end

-- e を縁取りして g に重ねる（under なら、g の空いているところだけ）。
local function composite(g, e, outline, under)
  if outline and outline ~= "none" then
    L.outline(e, L.c(outline))
  end
  for y = 0, g.h - 1 do
    for x = 0, g.w - 1 do
      local v = e[y][x]
      if v ~= nil and (not under or g[y][x] == nil) then
        g[y][x] = v
      end
    end
  end
end

local draw0 = F.draw
F.draw = function(spec, phase, amp, mode, bend)
  local g = draw0(spec, phase, amp, mode, bend)
  if spec.under or spec.over or spec.post then
    local G = geo(spec, phase, amp, mode, bend)
    if spec.under then
      local e = L.grid(g.w, g.h)
      spec.under(e, G)
      composite(g, e, spec.underOutline or spec.outline, true)
    end
    if spec.over then
      local e = L.grid(g.w, g.h)
      spec.over(e, G)
      composite(g, e, spec.overOutline or spec.outline, false)
    end
    if spec.post then
      spec.post(g, G)
    end
  end
  return g
end

-- 線（1ドット幅）。
local function line(g, x0, y0, x1, y1, colorOf)
  local n = math.max(1, math.ceil(math.max(math.abs(x1 - x0), math.abs(y1 - y0))))
  for i = 0, n do
    local u = i / n
    local c = type(colorOf) == "function" and colorOf(u, i) or colorOf
    if c then
      L.set(g, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, c)
    end
  end
end

-- 魚 -------------------------------------------------------------------

local specs = {
  {
    id = "ishidai",
    w = 32, h = 32, len = 26, ht = 15, shape = "deep", tailFrac = 0.2,
    shades = { "silver3", "silver4", "silver5", "silver6" },
    outline = "ink2",
    fin = { "silver4", "silver5", "silver3" },
    tail = "round", tailColor = { "ink2", "silver3", "ink2" }, tailSize = 0.85,
    dorsal = { from = 0.22, to = 0.8, height = 4, spiky = true },
    anal = { from = 0.18, to = 0.42, height = 3 },
    pectoral = 0.66,
    eye = { size = 2, up = 0.2, t = 0.84, ring = "silver6" },
    amp = 0.9, swimMs = 150,
    -- くちばし（歯がくっついてできた、オウムのような口）。
    over = function(e, G)
      local x, y = G.bx1, G.noseY
      for k = 0, 1 do
        L.set(e, x + 1 + k, y - 1, L.c("silver5"))
        L.set(e, x + 1 + k, y, L.c(G.mode ~= "swim" and "ink1" or "silver4"))
        L.set(e, x + 1 + k, y + 1, L.c("silver4"))
      end
      L.set(e, x + 3, y - 0.5, L.c("silver5"))
    end,
    overOutline = "silver2",
    -- 7本の太い黒いしま（2ドット幅、ひれまで通す）。いちばん前のしまは目を通る。
    post = function(g, G)
      local ex = G.bx0 + math.floor((G.bx1 - G.bx0) * 0.84 + 0.5)
      for _, off in ipairs({ -3, 1, 5, 9, 13, 17 }) do
        for dx = 0, 1 do
          local x = G.bx0 + off + dx
          for y = 0, g.h - 1 do
            if g[y][x] ~= nil then
              g[y][x] = L.c("ink2")
            end
          end
        end
      end
      local ey = math.floor(G.center(0.84) - G.half(0.84) * 0.2 + 0.5)
      L.set(g, ex, ey, L.c("silver6"))
      L.set(g, ex + 1, ey, L.c("ink1"))
      L.set(g, ex, ey + 1, L.c("ink1"))
      L.set(g, ex + 1, ey + 1, L.c("ink1"))
      L.set(g, ex - 1, ey, L.c("silver4"))
      L.set(g, ex + 2, ey + 1, L.c("silver4"))
    end,
  },
  {
    id = "suzuki",
    w = 32, h = 32, len = 30, ht = 9, shape = "fusiform", tailFrac = 0.2,
    shades = { "teal1", "silver2", "silver4", "silver5", "silver6" },
    outline = "ink2",
    fin = { "silver3", "silver4", "silver2" },
    tail = "fork", tailColor = { "silver2", "silver3" }, tailSize = 1.1,
    dorsal = { from = 0.48, to = 0.7, height = 3.5, spiky = true },
    anal = { from = 0.22, to = 0.36, height = 2 },
    pectoral = 0.7,
    eye = { size = 2, up = 0.2, t = 0.88 },
    shine = "silver6",
    amp = 1.0, swimMs = 120,
    -- 2つめの背びれ（やわらかい）。
    under = function(e, G)
      for x = math.floor(G.x(0.2)), math.floor(G.x(0.42)) do
        local u = (x - G.x(0.2)) / (G.x(0.42) - G.x(0.2))
        local fh = 2.4 * math.sin(math.pi * u ^ 0.7)
        local top = G.top((x - G.bx0) / (G.bx1 - G.bx0))
        for k = 1, math.floor(fh + 0.5) do
          L.set(e, x, top - k + 0.5, L.c(k % 2 == 0 and "silver4" or "silver3"))
        end
      end
    end,
    -- 大きな口（あごの線が目の下まで）。
    post = function(g, G)
      local y = G.noseY
      local open = G.mode ~= "swim"
      for x = math.floor(G.x(0.9)), G.bx1 - 1 do
        L.set(g, x, y, L.c("silver2"))
      end
      if open then
        L.set(g, G.bx1, y, L.c("ink1"))
        L.set(g, G.bx1 - 1, y, L.c("ink1"))
        L.set(g, G.bx1 + 1, y + 1, L.c("silver4"))
      else
        L.set(g, G.bx1 + 1, y + 0.5, L.c("silver3"))
      end
    end,
  },
  {
    id = "lionfish",
    w = 32, h = 32, len = 22, ht = 10, shape = "oval", dy = 0.5, tailFrac = 0.22,
    shades = { "pink4", "pink5", "silver6", "silver6" },
    pattern = {
      { type = "vbands", at = { 0.06, 0.22, 0.38, 0.54, 0.7, 0.9 }, width = 0.035, color = "red3" },
    },
    outline = "red1",
    fin = { "pink5", "red3", "red2" },
    tail = "round", tailColor = { "pink5", "red3" }, tailSize = 0.9,
    anal = { from = 0.2, to = 0.36, height = 3 },
    eye = { size = 2, up = 0.3, t = 0.87, ring = "red3" },
    amp = 0.6, swimMs = 180,
    under = function(e, G)
      -- 背のとげ（長く、赤と白のしま）。扇のように立てる。
      local n = 8
      for i = 0, n - 1 do
        local t = 0.84 - i * 0.09
        local x0, y0 = G.x(t), G.top(t) + 1
        local lean = -0.2 + i * 0.17 + math.sin(G.phase + i * 0.6) * 0.06
        local len = 11 - math.abs(i - 2) * 0.9
        if G.mode == "struggle" then
          len = len + 1
        end
        local x1, y1 = x0 - math.sin(lean) * len, y0 - math.cos(lean) * len
        line(e, x0, y0, x1, y1, function(u, k)
          return L.c((k // 2) % 2 == 0 and "red2" or "silver6")
        end)
        -- 根もとの膜。
        line(e, x0 - 1, y0, x0 - 1 - math.sin(lean) * 3, y0 - math.cos(lean) * 3, L.c("red2"))
      end
      -- 奥の胸びれ（体の上へ少しのぞく）。
      local px, py = G.x(0.72), G.center(0.72)
      for r = 0, 3 do
        local a = 3.5 + r * 0.16 + math.sin(G.phase) * 0.08
        line(e, px, py, px + math.cos(a) * 12, py + math.sin(a) * 12, function(u, k)
          if u < 0.3 then return nil end
          return L.c((k // 2) % 2 == 0 and "red2" or "pink4")
        end)
      end
      -- 手前の大きな胸びれ（羽のように、うしろ下へ広げる）。
      px, py = G.x(0.74), G.bottom(0.74) - 2
      local open = (G.mode == "bite") and 0.2 or math.sin(G.phase) * 0.1
      for r = 0, 5 do
        local a = 1.8 + r * 0.24 + open
        local len = 13 - math.abs(r - 2.5) * 0.7
        local x1, y1 = px + math.cos(a) * len, py + math.sin(a) * len
        line(e, px, py, x1, y1, function(u, k)
          if u < 0.15 then return L.c("red2") end
          return L.c((k // 2) % 2 == 0 and "red2" or "silver6")
        end)
        -- 羽のあいだの膜（ディザ）。
        if r < 5 then
          for _, da in ipairs({ 0.07, 0.14 }) do
            for d = 2, len - 2 do
              local x, y = px + math.cos(a + da) * d, py + math.sin(a + da) * d
              local c = L.dither(math.floor(x), math.floor(y), 0.5) and "pink3" or "pink2"
              if e[math.floor(y + 0.5)] and e[math.floor(y + 0.5)][math.floor(x + 0.5)] == nil then
                L.set(e, x, y, L.c(c))
              end
            end
          end
        end
      end
    end,
    underOutline = "none",
  },
  {
    id = "pennant-coralfish",
    w = 16, h = 16, len = 12, ht = 8, shape = "deep", dy = 1.5, tailFrac = 0.18,
    shades = { "silver4", "silver5", "silver6", "silver6" },
    pattern = {
      { type = "vbands", at = { 0.62 }, width = 0.11, color = "ink2" },
      { type = "vbands", at = { 0.2 }, width = 0.1, color = "ink2" },
    },
    outline = "silver2",
    fin = { "gold3", "gold4" },
    tail = "round", tailColor = { "gold3", "gold4" }, tailSize = 0.8,
    anal = { from = 0.1, to = 0.45, height = 2 },
    eye = { size = 1, up = 0.1, t = 0.86, ring = "ink2" },
    amp = 0.4, swimMs = 160,
    under = function(e, G)
      -- 背びれ（前は高く白く、うしろは黄色）。
      for x = math.floor(G.x(0.1)), math.floor(G.x(0.72)) do
        local t = (x - G.bx0) / (G.bx1 - G.bx0)
        local top = G.top(t)
        L.set(e, x, top - 0.5, L.c(t > 0.45 and "silver6" or "gold3"))
        if t > 0.3 then
          L.set(e, x, top - 1.5, L.c(t > 0.45 and "silver6" or "gold4"))
        end
      end
      -- 長い糸（旗）：背の前から、うしろへたなびく。
      local x0, y0 = G.x(0.62), G.top(0.62) - 1.5
      local prevx, prevy = x0, y0
      for k = 1, 12 do
        local x = x0 - k * 0.95
        local y = y0 - 3 * math.min(1, k / 3) + math.sin(G.phase * (G.mode == "struggle" and 2 or 1) - k * 0.55) * 0.9 * math.min(1, k / 4)
        line(e, prevx, prevy, x, y, L.c("silver6"))
        prevx, prevy = x, y
      end
    end,
    underOutline = "silver3",
  },
  {
    id = "opah",
    w = 64, h = 64, len = 52, ht = 34, shape = "deep", tailFrac = 0.16,
    shades = { "red2", "red3", "pink3", "pink4", "silver4", "silver5" },
    pattern = { { type = "spots", color = "silver6", density = 0.07, below = 0.5, seed = 31 } },
    outline = "red1",
    fin = { "red3", "red4", "red4" },
    tail = "fork", tailColor = { "red3", "red4" }, tailSize = 1.1,
    dorsal = { from = 0.4, to = 0.82, height = 12, peak = 2.2 },
    anal = { from = 0.12, to = 0.45, height = 4 },
    wing = 13,
    eye = { size = 3, up = 0.15, t = 0.86, ring = "gold3" },
    gillColor = "red2",
    amp = 1.2, swimMs = 170,
    -- 赤い口びると、大きな目（金色のふち）。
    post = function(g, G)
      local cx, cy = math.floor(G.x(0.86) + 0.5), math.floor(G.center(0.86) - G.half(0.86) * 0.15 + 0.5)
      for oy = -3, 3 do
        for ox = -3, 3 do
          local d = ox * ox + oy * oy
          if d <= 11 then
            local c = (d > 6) and "gold2" or "ink1"
            if d > 6 and oy < 0 then c = "gold3" end
            L.set(g, cx + ox, cy + oy, L.c(c))
          end
        end
      end
      L.set(g, cx - 1, cy - 1, L.c("silver6"))
      L.set(g, cx, cy - 1, L.c("silver5"))
      L.set(g, G.bx1, G.noseY, L.c("red4"))
      L.set(g, G.bx1 - 1, G.noseY, L.c("red3"))
      L.set(g, G.bx1, G.noseY - 1, L.c("red3"))
    end,
  },
  {
    id = "cardinalfish",
    w = 16, h = 16, len = 13, ht = 6, shape = "oval", tailFrac = 0.22,
    shades = { "pink3", "pink4", "pink5", "pink5" },
    pattern = {
      { type = "hstripe", color = "ink2", at = -0.2, width = 0.22, from = 0.72, to = 1.0 },
      { type = "hstripe", color = "pink2", at = -0.75, width = 0.25, from = 0.2, to = 0.7 },
    },
    outline = "pink1",
    fin = { "pink4", "pink5", "pink3" },
    tail = "fork", tailColor = { "pink3", "pink4" },
    dorsal = { from = 0.5, to = 0.68, height = 2 },
    eye = { size = 2, up = 0.35, t = 0.82, ring = "silver6" },
    amp = 0.5, swimMs = 130,
    under = function(e, G)
      for x = math.floor(G.x(0.22)), math.floor(G.x(0.4)) do
        L.set(e, x, G.top(0.3) - 0.5, L.c("pink4"))
      end
    end,
    underOutline = "pink2",
  },
  {
    id = "alfonsino",
    w = 32, h = 32, len = 28, ht = 13, shape = "oval", tailFrac = 0.24,
    shades = { "red2", "red3", "red3", "red4", "pink4" },
    outline = "red1",
    fin = { "red3", "red4", "red5" },
    tail = "fork", tailColor = { "red3", "red4", "red5" }, tailSize = 1.35,
    dorsal = { from = 0.3, to = 0.7, height = 4 },
    anal = { from = 0.15, to = 0.35, height = 3 },
    pectoral = 0.64,
    eye = { size = 2, up = 0.2, t = 0.82, ring = "gold3" },
    shine = "red5",
    amp = 0.9, swimMs = 140,
    -- 大きな金色の目。
    post = function(g, G)
      local cx, cy = math.floor(G.x(0.83) + 0.5), math.floor(G.center(0.83) - G.half(0.83) * 0.15 + 0.5)
      for oy = -3, 3 do
        for ox = -3, 3 do
          local d = ox * ox + oy * oy
          if d <= 10 then
            local c = "gold2"
            if d <= 6 then c = (oy < 0) and "gold4" or "gold3" end
            if d <= 2 then c = "ink1" end
            L.set(g, cx + ox, cy + oy, L.c(c))
          end
        end
      end
      L.set(g, cx - 1, cy - 1, L.c("silver6"))
      L.set(g, cx - 2, cy - 2, L.c("silver6"))
    end,
  },
  {
    id = "orange-roughy",
    w = 32, h = 32, len = 26, ht = 16, shape = "deep", tailFrac = 0.2,
    shades = { "red2", "red3", "red4", "red4", "red5" },
    pattern = { { type = "spots", color = "red5", density = 0.06, below = 0.2, seed = 33 } },
    outline = "red1",
    fin = { "red3", "red4", "red2" },
    tail = "fork", tailColor = { "red3", "red4" }, tailSize = 1.1,
    dorsal = { from = 0.25, to = 0.72, height = 4, spiky = true },
    anal = { from = 0.15, to = 0.38, height = 3 },
    pectoral = 0.62,
    eye = { size = 3, up = 0.12, t = 0.8, ring = "silver6" },
    gill = 0.66, gillColor = "red1",
    shine = "red5",
    amp = 0.8, swimMs = 190,
    -- ごつごつした頭の骨（くぼみの線）と、ひらいた口。
    post = function(g, G)
      for _, t in ipairs({ 0.72, 0.9 }) do
        local x = math.floor(G.x(t) + 0.5)
        for y = math.floor(G.top(t) + 2), math.floor(G.center(t) - 1) do
          if (x + y) % 2 == 0 then L.set(g, x, y, L.c("red2")) end
        end
      end
      local cx, cy = G.x(0.8), G.center(0.8) + G.half(0.8) * 0.45
      for k = -2, 3 do
        L.set(g, cx + k, cy + math.abs(k) * 0.3, L.c("red2"))
      end
      L.set(g, G.bx1, G.noseY, L.c("red1"))
      L.set(g, G.bx1 - 1, G.noseY, L.c(G.mode ~= "swim" and "ink1" or "red2"))
      -- ほんのり光る、まれな魚のしるし。
      local s = ({ { 0.5, -0.6 }, { 0.35, -0.3 }, { 0.6, -0.45 }, { 0.42, -0.7 } })[math.floor(G.phase / (math.pi / 2) + 0.5) % 4 + 1]
      local sx, sy = G.x(s[1]), G.center(s[1]) + G.half(s[1]) * s[2]
      L.set(g, sx, sy, L.c("gold4"))
    end,
  },
}

for _, s in ipairs(specs) do
  table.insert(F.specs, s)
end

-- 魚の形ではない生きもの ----------------------------------------------------

-- 体の中心線にそって、太さの変わる体をぬる（top / bottom：x → y）。
local function body(g, x0, x1, top, bottom, shades, paint)
  for x = x0, x1 do
    local t0, b0 = top(x), bottom(x)
    for y = math.floor(t0 + 0.5), math.floor(b0 + 0.5) do
      local ny = (y - t0) / math.max(1, b0 - t0) * 2 - 1
      local c = shade(shades, x, y, ny)
      if paint then
        c = paint(x, y, ny, (x - x0) / math.max(1, x1 - x0)) or c
      end
      L.set(g, x, y, c)
    end
  end
end

-- ホウライエソ（長い牙と、光る点の並ぶ細い体）。
function N.viperfish(dir)
  local spr, ms = animal("viperfish", 32, 16, "ink1", function(g, ph, amp, mode)
    local open = (mode == "bite") and 3 or ((mode == "struggle") and 2 or 1)
    local hx = (mode == "bite") and 25 or 24 -- 鼻先
    local nx = hx - 6 -- 頭の付け根
    local function cy(x)
      local t = math.min(1, (x - 3) / (nx - 3))
      return 7.5 + math.sin(ph + (1 - t) * 3) * 1.1 * amp * (1 - t) ^ 1.2
    end
    local function hh(x)
      local t = math.min(1, (x - 3) / (nx - 3))
      return 0.7 + 1.6 * t ^ 0.9
    end
    -- 尾びれ。
    local tc = cy(4)
    for i = 0, 3 do
      L.set(g, 3 - i, tc - 1 - i * 0.6, L.c("navy3"))
      L.set(g, 3 - i, tc + 1 + i * 0.6, L.c("navy3"))
    end
    L.set(g, 2, tc, L.c("navy2"))
    -- うしろの背びれと尻びれ（小さい）。
    L.set(g, 6, cy(6) - hh(6) - 1, L.c("navy3"))
    L.set(g, 7, cy(7) - hh(7) - 1, L.c("navy3"))
    L.set(g, 6, cy(6) + hh(6) + 1, L.c("navy3"))
    L.set(g, 7, cy(7) + hh(7) + 1, L.c("navy3"))
    -- 体。
    body(g, 3, nx, function(x) return cy(x) - hh(x) end, function(x) return cy(x) + hh(x) end,
      { "ink2", "navy2", "navy3", "navy2" }, nil)
    -- 頭（大きく、口が大きく開く）。
    local hy = math.floor(cy(nx) + 0.5)
    for x = nx - 1, hx do
      local top = hy - 2 + ((x >= hx - 1) and 1 or 0)
      for y = top, hy + 1 do
        L.set(g, x, y, L.c(y == top and "navy3" or (y == hy + 1 and "navy3" or "navy2")))
      end
    end
    -- 口の中（暗い）と、下あご（上あごより前へ出る）。
    for x = nx + 2, hx do
      for j = 0, open do
        L.set(g, x, hy + 2 + j, L.c("ink1"))
      end
    end
    for x = nx, hx + 1 do
      L.set(g, x, hy + 3 + open, L.c((x == hx + 1) and "navy3" or "navy2"))
    end
    -- 背びれの長い1本目（釣りざおのように）、先が光る。
    local x0, y0 = nx - 2, cy(nx - 2) - hh(nx - 2)
    local sway = math.sin(ph) * 0.8
    local pts = { { x0, y0 }, { x0 - 1, y0 - 3 }, { x0 - 4 + sway, y0 - 5 }, { x0 - 9 + sway, y0 - 5.5 } }
    for i = 1, #pts - 1 do
      line(g, pts[i][1], pts[i][2], pts[i + 1][1], pts[i + 1][2], L.c("navy3"))
    end
    L.set(g, pts[4][1] - 1, pts[4][2], L.c("glow3"))
    -- 光る点（腹のふちに並ぶ）。
    for x = 5, nx + 2, 2 do
      L.set(g, x, cy(x) + hh(x) - 0.5, L.c((x // 2) % 3 == 0 and "glow2" or "glow1"))
    end
    for x = 8, nx - 2, 3 do
      L.set(g, x, cy(x) - 0.2, L.c("glow1"))
    end
    -- 長い牙（口の外まで）。下あごの牙は上へ、鼻先の前を越えて。上あごの牙は下へ。
    for k = 0, 5 + open do
      L.set(g, hx + 1, hy + 2 + open - k, L.c(k == 5 + open and "silver5" or "silver6"))
    end
    for k = 0, 3 + open do
      L.set(g, hx - 1, hy + k, L.c("silver6"))
    end
    L.set(g, hx - 3, hy + 2 + open, L.c("silver5"))
    L.set(g, hx - 3, hy + 1 + open, L.c("silver5"))
    -- 大きな目。
    L.set(g, nx + 1, hy - 1, L.c("silver6"))
    L.set(g, nx + 2, hy - 1, L.c("ink1"))
    L.set(g, nx + 1, hy, L.c("ink1"))
    L.set(g, nx + 2, hy, L.c("blue3"))
    return g
  end, 150)
  save_animal(dir, "viperfish", spr, ms)
end

-- ミツクリザメ（刃のような長い吻と、飛び出すあご）。
function N.goblin_shark(dir)
  local spr, ms = animal("goblin-shark", 64, 32, "purple1", function(g, ph, amp, mode)
    local x0, hx = 14, 47
    local function cy(x)
      local t = (x - x0) / (hx - x0)
      return 17 + math.sin(ph + (1 - t) * 2.4) * 1.3 * amp * (1 - t) ^ 1.4
    end
    local function hh(x)
      local t = (x - x0) / (hx - x0)
      return 1.6 + 5 * math.sin(math.pi * (t ^ 0.75) * 0.9) ^ 0.7
    end
    -- 長い尾（上のひれだけが長く、ほぼまっすぐうしろへ）。
    local tc = cy(x0)
    local swing = math.sin(ph - 0.6) * 1.6 * amp
    for i = 0, 14 do
      local u = i / 14
      local x = x0 - i
      local y = tc - u * 3 + swing * u
      local up = 1.6 - u * 0.6
      local dn = 1.6 + math.sin(math.pi * math.min(1, u * 1.4)) * 2.2 * (u > 0.55 and 1 or 0.6)
      for yy = math.floor(y - up), math.floor(y + dn) do
        L.set(g, x, yy, L.c(yy < y and "pink3" or ((x + yy) % 2 == 0 and "pink2" or "pink3")))
      end
    end
    -- 背びれ2つ・腹びれ・尻びれ（小さく丸い）。
    for _, f in ipairs({ { 24, 3, -1 }, { 31, 3, -1 }, { 26, 3, 1 }, { 20, 2, 1 } }) do
      local fx, fw, dir_ = f[1], f[2], f[3]
      for k = 0, fw do
        local x = fx + k
        local h = math.floor(2.5 * math.sin(math.pi * (k + 0.5) / (fw + 1)) + 0.5)
        for j = 1, h do
          L.set(g, x - (dir_ < 0 and j * 0.4 or j * 0.3), cy(x) + dir_ * (hh(x) + j - 0.5), L.c(dir_ < 0 and "pink2" or "pink3"))
        end
      end
    end
    -- 体。
    body(g, x0, hx, function(x) return cy(x) - hh(x) end, function(x) return cy(x) + hh(x) end,
      { "pink2", "pink3", "pink3", "pink4", "pink5" }, function(x, y, ny, t)
        -- えらあな。
        if x >= 37 and x <= 41 and x % 1 == 0 and ny > -0.4 and ny < 0.5 and x % 2 == 1 then return L.c("pink2") end
      end)
    -- 胸びれ。
    limb(g, wavy(36, cy(36) + 3, 2.3 + math.sin(ph) * 0.2, 6, ph, 0.5, 4), 3, 1.4, L.c("pink3"))
    -- 突き出るあごと、針のような歯。
    local out = (mode == "bite") and 6 or ((mode == "struggle") and 3 or 1)
    local drop = (mode == "bite") and 2 or ((mode == "struggle") and 1 or 0)
    local jx, jy = hx - 3, cy(hx) + 2
    -- 上あご（歯ぐき）。
    for k = 0, out + 4 do
      L.set(g, jx + k, jy, L.c("pink4"))
      if k % 2 == 1 and k > 0 then L.set(g, jx + k, jy + 1, L.c("silver6")) end
    end
    -- 口の中。
    for k = 1, out + 3 do
      for j = 1, drop + 1 do
        L.set(g, jx + k, jy + j + (k % 2 == 1 and j == 1 and 1 or 0), L.c("ink2"))
      end
    end
    for k = 1, out + 3, 2 do L.set(g, jx + k, jy + 1, L.c("silver6")) end
    -- 下あご。
    for k = 0, out + 3 do
      local y = jy + drop + 2
      L.set(g, jx + k, y, L.c("pink4"))
      L.set(g, jx + k, y + 1, L.c("pink3"))
      if k % 2 == 0 and k > 0 then L.set(g, jx + k, y - 1, L.c("silver6")) end
    end
    -- 長い吻（平たい刃のような鼻）。
    local sy = cy(hx) - 3
    for k = 0, 15 do
      local x = hx - 4 + k
      local th = (k < 7) and 3 or (k < 12 and 2 or 1)
      local y = sy - k * 0.12
      for j = 0, th - 1 do
        L.set(g, x, y + j, L.c(j == 0 and "pink5" or (j == th - 1 and "pink3" or "pink4")))
      end
    end
    -- 小さな目。
    eye(g, hx - 2, sy + 2, 1)
    L.set(g, hx - 3, sy + 2, L.c("silver5"))
    return g
  end, 170)
  save_animal(dir, "goblin-shark", spr, ms)
end

-- ヒラメ（体を平たく倒して泳ぐ）。
function N.hirame(dir)
  local spr, ms = animal("hirame", 32, 16, "sand1", function(g, ph, amp, mode)
    local x0, x1 = 6, 27
    if mode == "bite" then x0, x1 = x0 + 1, x1 + 1 end
    local function cy(x)
      local t = (x - x0) / (x1 - x0)
      return 8 + math.sin(ph + (1 - t) * 3) * 0.7 * amp * (1 - t) + (mode == "struggle" and (t - 0.5) * 2 * math.sin(ph) * 1.5 or 0)
    end
    local function hh(x)
      local t = (x - x0) / (x1 - x0)
      return 0.7 + 1.9 * math.sin(math.pi * t ^ 0.75) ^ 0.6
    end
    -- ふちのひれ（上下に長く、波うつ）。
    for x = x0 + 1, x1 - 3 do
      local t = (x - x0) / (x1 - x0)
      local fh = 2.0 * math.sin(math.pi * t) ^ 0.5 + 0.4
      local w = math.sin(ph * 2 - x * 0.9) * 0.6
      for k = 1, math.floor(fh + w + 0.5) do
        L.set(g, x, cy(x) - hh(x) - k + 0.5, L.c((x % 2 == 0) and "sand2" or "sand3"))
        L.set(g, x, cy(x) + hh(x) + k - 0.5, L.c((x % 2 == 0) and "silver4" or "silver5"))
      end
    end
    -- 尾。
    for i = 1, 5 do
      local x = x0 - i + 1
      local sp = 1 + i * 0.5
      local c = cy(x0) + math.sin(ph - 0.5) * 0.5 * amp * i / 5
      for dy = -math.ceil(sp), math.ceil(sp) do
        if math.abs(dy) <= sp then
          L.set(g, x, c + dy, L.c(dy < 0 and "sand2" or "silver4"))
        end
      end
    end
    -- 体：上は茶色（目のある側）、下は白（目のない側）。
    for x = x0, x1 do
      local c, h = cy(x), hh(x)
      for y = math.floor(c - h), math.ceil(c + h) do
        local ny = (y - c) / h
        if math.abs(ny) <= 1 then
          local col
          if ny < 0.15 then
            col = shade({ "sand2", "sand3", "sand3" }, x, y, ny * 2 + 0.2)
            local hsh = (x * 31 + y * 17) % 13
            if hsh == 0 then col = L.c("teal1") elseif hsh == 5 then col = L.c("sand4") end
          else
            col = shade({ "silver5", "silver6" }, x, y, ny)
          end
          L.set(g, x, y, col)
        end
      end
    end
    -- 側線。
    for x = x0 + 2, x1 - 6 do
      if x % 2 == 0 then L.set(g, x, cy(x) - 0.5, L.c("sand2")) end
    end
    -- 両目（上のふち、頭の近く）。
    local ex = x1 - 4
    local ey = cy(ex) - hh(ex) - 0.5
    for _, dx in ipairs({ 0, 2 }) do
      L.set(g, ex + dx, ey, L.c("ink1"))
      L.set(g, ex + dx, ey - 1, L.c("silver5"))
    end
    -- 大きな口（歯）。
    local my = cy(x1) + 0.5
    L.set(g, x1, my, L.c(mode ~= "swim" and "ink1" or "sand2"))
    L.set(g, x1 - 1, my, L.c("sand1"))
    L.set(g, x1 - 2, my, L.c("sand1"))
    if mode ~= "swim" then
      L.set(g, x1, my + 1, L.c("silver6"))
      L.set(g, x1 + 1, my + 1, L.c("silver5"))
    end
    return g
  end, 170)
  save_animal(dir, "hirame", spr, ms)
end

-- エラブウミヘビ。
function N.sea_krait(dir)
  local spr, ms = animal("sea-krait", 32, 16, "ink1", function(g, ph, amp, mode)
    local head = (mode == "bite") and 28 or 27
    local x0 = 2
    local function cy(x)
      local t = (x - x0) / (head - x0)
      local a = (mode == "struggle") and 3.2 or 2.2
      return 8 + math.sin(ph + t * 7.5) * a * (0.35 + 0.65 * (1 - t))
    end
    -- 体（輪の模様）。
    local ring = 0
    for x = x0 + 3, head - 2 do
      local c = cy(x)
      local r = 1.8
      ring = ring + 1
      local band = ((x + 1) % 5 < 2)
      for y = math.floor(c - r), math.ceil(c + r) do
        local ny = (y - c) / r
        if math.abs(ny) <= 1 then
          local col = shade({ "blue1", "blue2", "silver4", "silver5" }, x, y, ny)
          if band then col = L.c(ny > 0.5 and "navy2" or "ink2") end
          L.set(g, x, y, col)
        end
      end
      -- 体のなめらかなつながり。
      local c2 = cy(x + 1)
      for y = math.floor(math.min(c, c2)), math.ceil(math.max(c, c2)) do
        if g[y] and g[y][x] == nil and math.abs(y - c) <= r + 1 then
          L.set(g, x, y, L.c(band and "ink2" or "blue3"))
        end
      end
    end
    -- 平たいしっぽ（櫂のよう）。
    local tc = cy(x0 + 3)
    poly(g, { { x0, tc - 3 }, { x0 + 4, tc - 1.5 }, { x0 + 4, tc + 2 }, { x0 + 1, tc + 3.5 } }, function(x, y)
      return L.c((x % 3 == 0) and "ink2" or "blue3")
    end)
    -- 小さな頭（上は黒、口のまわりは黄色）。
    local hc = cy(head - 2)
    blob(g, head, hc, 2.6, 1.8, { "ink2", "navy3", "blue3", "silver5" }, {
      paint = function(x, y, dx, dy)
        if dy > 0.2 and dx > 0.1 then return L.c("gold3") end
      end,
    })
    L.set(g, head + 1, hc - 1, L.c("ink1"))
    L.set(g, head, hc - 1, L.c("silver4"))
    if mode ~= "swim" then
      L.set(g, head + 2, hc + 0.5, L.c("ink1"))
      L.set(g, head + 3, hc + 1, L.c("pink3"))
    end
    return g
  end, 140)
  save_animal(dir, "sea-krait", spr, ms)
end

-- フクロウナギ（大きな袋のような口と、むちのような体）。
function N.gulper_eel(dir)
  local spr, ms = animal("gulper-eel", 64, 32, "ink1", function(g, ph, amp, mode)
    local open = ({ swim = 0.55 + math.sin(ph) * 0.2, bite = 1.0, struggle = 0.8 + math.sin(ph) * 0.2 })[mode]
    local hx, hy = 40, 13 -- あごの付け根
    -- むちのような体：うしろへ細く、波うつ。
    local pts = {}
    for i = 0, 20 do
      local u = i / 20
      local x = hx - u * 39
      local y = hy + 0.5 + math.sin(ph + u * 6) * (0.5 + u * 3) * amp * (mode == "struggle" and 1.4 or 1)
      pts[#pts + 1] = { x, y }
    end
    limb(g, pts, 5, 1, function(x, y, k, n)
      if n < -0.35 then return L.c("navy3") end
      return L.c((n > 0.4) and "ink2" or "navy2")
    end)
    -- 尾の先の、光るピンクの器官。
    local tip = pts[#pts]
    L.set(g, tip[1], tip[2], L.c("glow3"))
    L.set(g, tip[1] - 1, tip[2], L.c("glow4"))
    L.set(g, tip[1] + 1, tip[2], L.c("glow3"))
    -- 上あごの先と下あごの先。
    local ux, uy = 61, 10 - open * 3
    local lx, ly = 59, 18 + open * 6
    local sag = 3 + open * 3 -- 袋のたるみ
    -- 口の中（暗い袋）。
    local pouch = { { hx, hy - 1 } }
    for i = 0, 8 do
      local u = i / 8
      pouch[#pouch + 1] = { hx + (ux - hx) * u, hy - 1 + (uy - hy + 1) * u }
    end
    for i = 8, 0, -1 do
      local u = i / 8
      pouch[#pouch + 1] = { hx + (lx - hx) * u, hy + 3 + (ly - hy - 3) * u + math.sin(math.pi * u) * sag }
    end
    poly(g, pouch, function(x, y)
      if (x * 5 + y * 3) % 11 == 0 then return L.c("purple1") end
      return L.c("ink1")
    end)
    -- 袋の皮（下あごの下のふくらみ、少しつやがある）。
    for i = 0, 16 do
      local u = i / 16
      local x = hx + (lx - hx) * u
      local y = hy + 3 + (ly - hy - 3) * u + math.sin(math.pi * u) * sag
      L.set(g, x, y, L.c("navy3"))
      L.set(g, x, y + 1, L.c("navy2"))
      if u > 0.2 and u < 0.8 then L.set(g, x, y - 1, L.c("purple2")) end
    end
    -- 上あご（細い骨）。
    line(g, hx - 1, hy - 1, ux, uy, L.c("navy3"))
    line(g, hx - 1, hy - 2, ux - 1, uy - 1, L.c("navy2"))
    -- 小さな頭（あごの付け根の上）と、口の先の小さな目。
    blob(g, hx - 1, hy, 3, 2.5, { "navy2", "navy3", "navy2" })
    L.set(g, ux - 3, uy + 0.2, L.c("silver5"))
    L.set(g, ux - 2, uy + 0.2, L.c("ink1"))
    return g
  end, 190)
  save_animal(dir, "gulper-eel", spr, ms)
end

-- ラッコ（あお向けに浮かび、おなかの上で貝を持つ）。
function N.sea_otter(dir)
  local spr, ms = animal("sea-otter", 32, 32, "sand1", function(g, ph, amp, mode)
    local roll = (mode == "struggle") and math.sin(ph) * 2 or 0
    local bob = math.floor(math.sin(ph) * 0.6 + 0.5)
    local cy = 18 + bob
    -- しっぽと、上へ出した後ろ足（水かき）。
    limb(g, { { 6, cy + 1 }, { 2, cy - 1 + roll * 0.5 } }, 3, 2, L.c("sand2"))
    local kick = math.floor(math.sin(ph * 2) * amp + 0.5)
    limb(g, { { 8, cy - 2 }, { 6, cy - 6 - kick } }, 2.5, 3, L.c("sand2"))
    limb(g, { { 10, cy - 2 }, { 9, cy - 6 + kick } }, 2.5, 3, L.c("sand3"))
    -- 体（あお向け。上がおなか側で、少し明るい）。
    blob(g, 15, cy, 10, 4.5 + roll * 0.2, { "sand3", "sand3", "sand2", "sand1" }, {
      paint = function(x, y, dx, dy)
        if (x * 3 + y * 7) % 13 == 0 then return L.c("sand2") end
      end,
    })
    -- 頭（白っぽい顔）。
    local hx, hy = 25, cy - 2 + math.floor(roll * 0.3 + 0.5)
    blob(g, hx, hy, 4.5, 4, { "sand5", "sand5", "sand4", "sand3" })
    L.set(g, hx - 3, hy - 3.5, L.c("sand3")) -- 耳
    L.set(g, hx + 3, hy - 3.5, L.c("sand3"))
    -- 顔：目・鼻・ひげ。
    L.set(g, hx - 1, hy - 1, L.c("ink1"))
    L.set(g, hx + 2, hy - 1, L.c("ink1"))
    L.set(g, hx + 1, hy + 1, L.c("ink2"))
    L.set(g, hx, hy + 2, L.c("sand2"))
    L.set(g, hx + 2, hy + 2, L.c("sand2"))
    L.set(g, hx + 4, hy + 1, L.c("silver6"))
    -- 貝（おなかの上）と前足。
    local crack = (mode == "bite")
    local sx, sy = 17, cy - 6
    if mode == "bite" then sy = sy + ((ph < 1) and -1 or 0) end
    blob(g, sx, sy, 2.5, 2, { "pink3", "pink4", "pink5" }, {
      paint = function(x, y, dx, dy)
        if x % 2 == 0 then return L.c("pink3") end
      end,
    })
    if crack then
      L.set(g, sx, sy - 1, L.c("ink2"))
      L.set(g, sx, sy, L.c("ink2"))
      L.set(g, sx + 4, sy - 3, L.c("pink5"))
      L.set(g, sx - 4, sy - 2, L.c("pink4"))
    end
    blob(g, sx - 3, sy + 1.5, 1.6, 1.3, { "sand2", "sand1" })
    blob(g, sx + 3, sy + 1.5, 1.6, 1.3, { "sand2", "sand1" })
    -- しぶき（暴れる）。
    if mode == "struggle" then
      for k = 0, 3 do
        local a = ph + k * 1.6
        L.set(g, 15 + math.cos(a) * 13, cy - 7 + math.sin(a) * 2, L.c("blue5"))
        L.set(g, 15 + math.cos(a + 0.5) * 11, cy + 5 + math.sin(a) * 1.5, L.c("blue4"))
      end
    end
    return g
  end, 260)
  save_animal(dir, "sea-otter", spr, ms)
end

-- アオウミウシ（青い体に黄色いふち、だいだい色のえらと触角）。
function N.nudibranch(dir)
  local spr, ms = animal("nudibranch", 16, 16, "navy1", function(g, ph, amp, mode)
    local lift = (mode == "bite") and 1 or 0
    local wig = math.sin(ph) * 0.5 * amp
    local x0, x1 = 1, 13
    local function top(x)
      local t = (x - x0) / (x1 - x0)
      return 11 - 3.6 * math.sin(math.pi * (t ^ 0.7)) ^ 0.6 - (x > 11 and lift or 0)
    end
    -- 体：うしろはとがり、前は丸い。すそは黄色、背は青。
    for x = x0, x1 do
      local tp = top(x)
      local bot = 11 + math.floor(math.sin(ph + x * 0.8) * 0.4 * amp + 0.5)
      if x < x0 + 2 then tp = math.max(tp, 9.5) end
      for y = math.floor(tp + 0.5), bot do
        local c
        if y >= bot then
          c = "gold3"
        elseif y <= math.floor(tp + 0.5) then
          c = "gold4"
        else
          c = ((y - tp) / math.max(1, bot - tp) < 0.45) and "blue3" or "blue2"
        end
        L.set(g, x, y, L.c(c))
      end
    end
    -- 白いすじ（背の上）。
    for x = 4, 10 do
      if x % 2 == 0 then L.set(g, x, top(x) + 1.5, L.c("silver6")) end
    end
    -- 触角（だいだい色、2本）。
    local hx = 12
    for k = 0, 1 do
      L.set(g, hx - k, top(hx) - 1 - lift, L.c("red4"))
      L.set(g, hx - k + 0.3, top(hx) - 2 - lift, L.c("red5"))
    end
    -- えら（背中のうしろの、だいだい色のふさ）。
    local gx = 4
    for k = -2, 2 do
      local h = 3 - math.abs(k) * 0.6
      for j = 1, math.floor(h + 0.5) do
        L.set(g, gx + k + wig * j * 0.4, top(gx) - j + 0.5, L.c(((k + j) % 2 == 0) and "red4" or "red5"))
      end
    end
    return g
  end, 260)
  save_animal(dir, "nudibranch", spr, ms)
end

-- イセエビ（太く長い触角、とげの多いこうら、節のある尾）。
function N.spiny_lobster(dir)
  local spr, ms = animal("spiny-lobster", 32, 32, "red1", function(g, ph, amp, mode)
    local flick = (mode == "struggle") and math.sin(ph) * 2 or 0
    -- 足（細く、たくさん）。
    for i = 0, 4 do
      local x = 13 + i * 2.2
      local sw = math.floor(math.sin(ph + i) * 0.8 * amp + 0.5)
      line(g, x, 20, x - 1 + sw, 23, L.c("red3"))
      L.set(g, x - 1 + sw, 24, L.c("sand4"))
    end
    -- 長い触角（太い、とげとげ）：前へのびて上にそる。
    for k = 0, 1 do
      local sway = math.sin(ph + k) * 1.2 * amp
      local pts = (k == 0) and {
        { 23, 15 }, { 26, 12 }, { 28.5, 8 + sway * 0.5 }, { 30, 3 + sway },
      } or {
        { 23, 16 }, { 27, 15 }, { 30, 13 + sway * 0.5 }, { 31.5, 10 + sway },
      }
      limb(g, pts, 2.2, 1, function(x, y, kk)
        return L.c(((x + y) % 3 == 0) and "sand4" or (k == 0 and "red3" or "red2"))
      end)
    end
    -- 小さな触角（細い）。
    line(g, 25, 18, 30, 19 + math.sin(ph) * 0.5, L.c("red4"))
    -- 尾（節が4つ、うしろで扇のように開く）。
    local tail = { { 12, 16 }, { 9, 17 }, { 6.5, 18 + flick * 0.3 }, { 4.5, 19 + flick * 0.6 } }
    for i, p in ipairs(tail) do
      blob(g, p[1], p[2], 2, 3 - i * 0.25, { "red2", "red3", "red4", "sand4" }, {
        paint = function(x, y, dx, dy)
          if dx > 0.75 then return L.c("red2") end
        end,
      })
    end
    poly(g, { { 4, 17 + flick }, { 1, 14 + flick }, { 0, 20 + flick }, { 1, 24 + flick }, { 4, 22 + flick } }, function(x, y)
      return L.c((y % 2 == 0) and "red3" or "sand3")
    end)
    -- こうら（とげ）。
    blob(g, 18, 16, 6.5, 4.2, { "red1", "red2", "red3", "red4", "sand4" }, {
      paint = function(x, y, dx, dy)
        if (x + y * 2) % 5 == 0 and dy < 0.3 then return L.c("sand5") end
      end,
    })
    for x = 13, 23, 2 do
      L.set(g, x, 11.5 + math.abs(x - 18) * 0.12, L.c("red3"))
    end
    -- 頭の角と目。
    L.set(g, 24, 11, L.c("red4"))
    L.set(g, 23, 12, L.c("red3"))
    eye(g, 22, 13, 1)
    L.set(g, 23, 13, L.c("ink1"))
    return g
  end, 220)
  save_animal(dir, "spiny-lobster", spr, ms)
end

-- マンタ（ななめ上から見た、大きなつばさ）。
function N.manta(dir)
  local spr, ms = animal("manta", 64, 40, "ink1", function(g, ph, amp, mode)
    local flap = math.sin(ph) * 4 * amp
    local cx, cy = 34, 20
    -- 尾（細長い）。
    line(g, cx - 14, cy + 1, 2, cy + 2 + math.sin(ph) * 2, L.c("navy2"))
    -- 奥のつばさ（上）：少し短く見える。
    poly(g, { { cx + 10, cy - 3 }, { cx + 2, cy - 15 - flap }, { cx - 6, cy - 17 - flap * 1.2 }, { cx - 8, cy - 14 - flap }, { cx - 12, cy - 2 } }, function(x, y, v)
      local c = shade({ "ink2", "navy1", "navy2", "navy3" }, x, y, 1 - v * 1.6)
      return c
    end)
    -- 手前のつばさ（下）：大きく、しなる。
    poly(g, { { cx + 10, cy + 3 }, { cx + 2, cy + 15 + flap }, { cx - 7, cy + 19 + flap * 1.2 }, { cx - 9, cy + 16 + flap }, { cx - 13, cy + 3 } }, function(x, y, v)
      return shade({ "navy3", "navy2", "navy1", "ink2" }, x, y, v * 2 - 1)
    end)
    -- 体（まん中）。
    blob(g, cx, cy, 14, 5.5, { "ink2", "navy1", "navy2", "navy3" })
    -- 肩の白い模様（山形）。
    for k = 0, 5 do
      L.set(g, cx + 5 - k, cy - 3 - k * 0.9 - flap * k / 10, L.c("silver5"))
      L.set(g, cx + 4 - k, cy - 3 - k * 0.9 - flap * k / 10, L.c("silver4"))
      L.set(g, cx + 5 - k, cy + 4 + k * 0.9 + flap * k / 10, L.c("silver5"))
      L.set(g, cx + 4 - k, cy + 4 + k * 0.9 + flap * k / 10, L.c("silver4"))
    end
    -- 白いおなかが、手前のつばさのふちから少し見える。
    for k = 0, 9 do
      L.set(g, cx + 8 - k, cy + 6 + k * 0.95 + flap * k / 10, L.c("silver5"))
    end
    -- 頭びれ（角のように前へ、くるり）。
    local open = (mode == "bite") and 1 or 0
    for _, d in ipairs({ -1, 1 }) do
      local y0 = cy + d * 3
      limb(g, { { cx + 12, y0 }, { cx + 17, y0 + d * (1 + open) }, { cx + 19, y0 - d * 0.5 } }, 2.5, 1.5, L.c(d < 0 and "navy2" or "navy3"))
    end
    -- 口（頭の前、広い）と目（横）。
    for y = cy - 1, cy + 1 do
      L.set(g, cx + 14, y, L.c(open == 1 and "ink1" or "navy1"))
    end
    L.set(g, cx + 11, cy - 2, L.c("silver5"))
    return g
  end, 260)
  save_animal(dir, "manta", spr, ms)
end

-- スケーリーフット（鉄の黒いうずまき貝と、黒い鱗でおおわれた足）。
function N.scaly_foot(dir)
  local spr, ms = animal("scaly-foot", 16, 16, "ink1", function(g, ph, amp, mode)
    local reach = (mode == "bite") and 1 or 0
    local creep = math.floor(math.sin(ph) * 0.5 * amp + 0.5)
    -- 足（横に長く、鱗が重なる）。
    for x = 2, 13 + reach do
      for y = 10, 13 do
        local row = y - 10
        local c = "ink2"
        if (x + row * 2) % 3 == 0 then c = "silver3" end
        if (x + row * 2) % 3 == 1 and row < 2 then c = "silver2" end
        if ((x + creep) * 5 + y * 3) % 11 == 0 then c = "silver6" end
        L.set(g, x, y, L.c(c))
      end
    end
    -- 頭と触角（前）。
    L.set(g, 14 + reach, 11, L.c("silver3"))
    L.set(g, 14 + reach, 12, L.c("silver3"))
    L.set(g, 15 + reach, 10 - creep, L.c("silver3"))
    -- うずまき貝（金属のように光る黒）。巻きのすじを明るく。
    local sx, sy = 7, 6.5
    blob(g, sx, sy, 5, 4.5, { "silver2", "ink2", "ink2", "ink1" })
    local pts = {}
    for i = 0, 40 do
      local a = i / 40 * math.pi * 3.2
      local r = 4.3 - i / 40 * 3.8
      pts[#pts + 1] = { sx + math.cos(a + 0.8) * r * 1.05, sy - math.sin(a + 0.8) * r * 0.95 }
    end
    for i, p in ipairs(pts) do
      local up = p[2] < sy
      L.set(g, p[1], p[2], L.c(up and "silver5" or "silver3"))
    end
    L.set(g, sx - 2, sy - 3, L.c("silver6"))
    L.set(g, sx - 1, sy - 3.5, L.c("silver6"))
    return g
  end, 260)
  save_animal(dir, "scaly-foot", spr, ms)
end

-- チューブワーム（岩から立つ白い管と、赤い羽のようなえら）。
function N.tubeworm(dir)
  local spr, ms = animal("tubeworm", 32, 32, "ink2", function(g, ph, amp, mode)
    local hide = (mode == "bite") and 2 or ((mode == "struggle") and 1 or 0)
    -- 岩（黒い玄武岩）。
    blob(g, 16, 28, 14, 4.5, { "silver3", "silver2", "ink2", "ink1" }, {
      paint = function(x, y)
        if (x * 7 + y * 5) % 11 == 0 then return L.c("purple1") end
      end,
    })
    local tubes = { { 10, 9, -0.25 }, { 17, 4, 0.05 }, { 23, 12, 0.3 } }
    for i, t in ipairs(tubes) do
      local bx, top, lean = t[1], t[2], t[3]
      local sway = math.sin(ph + i * 1.3) * 0.8 * amp
      local tipx = bx + lean * (27 - top)
      -- 管（白、うすい輪）。
      for y = top + 2, 27 do
        local u = (27 - y) / (27 - top)
        local x = bx + lean * (27 - y) + sway * u * u
        for dx = -1, 1 do
          local c = (dx == -1) and "silver6" or (dx == 0 and "silver5" or "silver4")
          if y % 3 == 0 then c = (dx == 1) and "silver3" or "sand5" end
          L.set(g, x + dx, y, L.c(c))
        end
      end
      -- 赤いえら（羽のよう）。かくれると小さくなる。
      local px = tipx + sway
      local size = ({ 3.2, 1.8, 0.8 })[hide + 1]
      if hide < 2 or i == 2 then
        blob(g, px, top + 1 + hide * 1.5, size * 0.9, size, { "red2", "red3", "red4", "red3" }, {
          paint = function(x, y, dx, dy)
            if (x + y) % 2 == 0 then return L.c(dy < 0 and "red4" or "red2") end
          end,
        })
        if hide == 0 then
          for k = -1, 1 do
            L.set(g, px + k * 2 + math.sin(ph * 2 + i) * 0.5, top - 2.5, L.c("red5"))
          end
        end
      end
    end
    -- 岩の上の白いもの（バクテリア）。
    L.set(g, 6, 25, L.c("silver6"))
    L.set(g, 27, 26, L.c("silver5"))
    return g
  end, 220)
  save_animal(dir, "tubeworm", spr, ms)
end

-- ユノハナガニ（色のない、白いカニ）。
function N.vent_crab(dir)
  local spr, ms = animal("vent-crab", 16, 16, "silver2", function(g, ph, amp, mode)
    -- 足（左右に3本ずつ、細く）。
    for i = 0, 2 do
      local lift = ((i + math.floor(ph * 2 / math.pi)) % 2)
      for _, side in ipairs({ -1, 1 }) do
        local x0 = 7.5 + side * (2 + i)
        local kx = 7.5 + side * (5 + i)
        line(g, x0, 10, kx, 8.5 - lift + i * 0.5, L.c("silver4"))
        line(g, kx, 8.5 - lift + i * 0.5, kx + side * 1, 12 + i * 0.4, L.c("silver4"))
      end
    end
    -- こうら。
    blob(g, 7.5, 9.5, 4.6, 2.8, { "silver4", "silver5", "sand5", "silver6" })
    -- はさみ（小さい）。
    local up = (mode == "bite") and 1 or 0
    for _, side in ipairs({ -1, 1 }) do
      local cx = 7.5 + side * 3
      L.set(g, cx, 6 - up, L.c("silver6"))
      L.set(g, cx + side, 5 - up, L.c("silver6"))
      L.set(g, cx + side * 0, 5 - up, L.c("sand5"))
      L.set(g, cx, 7, L.c("silver5"))
    end
    -- 目（小さな柄の上）。
    L.set(g, 6.5, 7, L.c("ink2"))
    L.set(g, 8.5, 7, L.c("ink2"))
    return g
  end, 180)
  save_animal(dir, "vent-crab", spr, ms)
end

-- クリオネ（すき通った体、まん中の赤い内臓、ぱたぱたする小さな羽）。
function N.clione(dir)
  local spr, ms = animal("clione", 16, 16, "blue3", function(g, ph, amp, mode)
    local flap = math.sin(ph * 1.5) * 2 * amp
    local open = (mode == "bite")
    -- 羽（左右の小さなひれ）。
    for _, d in ipairs({ -1, 1 }) do
      limb(g, { { 8, 7 }, { 8 + d * 3.5, 6 - flap * 0.6 }, { 8 + d * 5, 5 - flap } }, 2.2, 1.2, L.alpha("blue4", 210))
    end
    -- 体（下へ細くなる）。
    blob(g, 8, 9.5, 2.6, 4.2, { "silver6", "blue5", "blue5" }, {
      paint = function(x, y, dx, dy)
        return L.alpha(dy < 0 and "silver6" or "blue5", 215)
      end,
    })
    L.set(g, 8, 14, L.alpha("blue5", 200))
    -- 頭（上）。
    blob(g, 8, 4, 2.2, 2, { "silver6", "blue5" }, {
      paint = function() return L.alpha("silver6", 225) end,
    })
    -- 赤い内臓（まん中）と、頭の赤い点。
    L.set(g, 8, 8, L.c("red4"))
    L.set(g, 8, 9, L.c("red3"))
    L.set(g, 7, 9, L.c("red4"))
    L.set(g, 8, 10, L.c("red3"))
    L.set(g, 8, 3, L.c(open and "red4" or "red5"))
    -- 口がひらく（触手、バッカルコーン）。
    if open then
      for _, d in ipairs({ -1, 0, 1 }) do
        L.set(g, 8 + d * 1.5, 1.5 - (d == 0 and 0.5 or 0), L.c("red4"))
        L.set(g, 8 + d * 2.2, 0.5 + (d == 0 and 0 or 1), L.c("red5"))
      end
    end
    -- 目（小さな点）。
    L.set(g, 7, 4, L.c("navy3"))
    L.set(g, 9, 4, L.c("navy3"))
    return g
  end, 160)
  save_animal(dir, "clione", spr, ms)
end

-- タカアシガニ（小さな体と、とても長い足）。
function N.spider_crab(dir)
  local spr, ms = animal("spider-crab", 64, 40, "red1", function(g, ph, amp, mode)
    local cx, cy = 32, 17
    local function legColor(dark)
      return function(x, y, k)
        local band = math.floor(k * 7) % 2 == 0
        if dark then return L.c(band and "red2" or "sand3") end
        return L.c(band and "red3" or "sand5")
      end
    end
    -- 足4本ずつ（奥の足は暗く）。上へ高くのびてから、外へ下りる。
    for pass = 0, 1 do
      for side = -1, 1, 2 do
        for i = 0, 3 do
          local dark = (i % 2 == 1)
          if (pass == 0) == dark then
            local walk = math.sin(ph + i * 1.3 + (side > 0 and 0 or math.pi)) * 1.5 * amp
            local bx = cx + side * (1 + i * 1.2)
            local knee = { cx + side * (8 + i * 4.2) + walk * 0.5, cy - 11 + i * 1.2 }
            local foot = { cx + side * (17 + i * 4.3) + walk, cy + 21 - i * 0.6 }
            foot[1] = math.max(1, math.min(62, foot[1]))
            limb(g, { { bx, cy + 1 }, knee, foot }, 1.6, 1, legColor(dark))
          end
        end
      end
    end
    -- はさみの腕（前、細長い）。
    local reach = (mode == "bite") and 3 or 0
    limb(g, { { cx + 5, cy + 2 }, { cx + 10 + reach, cy - 4 }, { cx + 15 + reach, cy + 5 } }, 1.8, 1.2, legColor(false))
    L.set(g, cx + 16 + reach, cy + 6, L.c("sand5"))
    L.set(g, cx + 15 + reach, cy + 6, L.c("red3"))
    -- 体（小さく、白い点）。
    blob(g, cx, cy, 6.5, 5, { "red2", "red3", "red4", "red4", "sand4" }, {
      paint = function(x, y, dx, dy)
        if (x * 5 + y * 3) % 7 == 0 and dy < 0.5 then return L.c("sand5") end
      end,
    })
    -- 角（前）と目。
    L.set(g, cx + 7, cy - 3, L.c("red3"))
    L.set(g, cx + 8, cy - 4, L.c("red4"))
    eye(g, cx + 5, cy - 2, 1)
    return g
  end, 240)
  save_animal(dir, "spider-crab", spr, ms)
end

-- 拾うもの -----------------------------------------------------------------

-- きらり（十字の光）。
local function sparkle(g, x, y, big)
  L.set(g, x, y, L.c("silver6"))
  L.set(g, x - 1, y, L.c("gold4"))
  L.set(g, x + 1, y, L.c("gold4"))
  L.set(g, x, y - 1, L.c("gold4"))
  L.set(g, x, y + 1, L.c("gold4"))
  if big then
    L.set(g, x - 2, y, L.alpha("silver6", 150))
    L.set(g, x + 2, y, L.alpha("silver6", 150))
    L.set(g, x, y - 2, L.alpha("silver6", 150))
    L.set(g, x, y + 2, L.alpha("silver6", 150))
  end
end

local function rust(x, y, v)
  local h = (x * 13 + y * 7) % 9
  if h == 0 then return L.c("red2") end
  if h == 4 then return L.c("sand3") end
  if h == 7 then return L.c("red3") end
  return L.c(v < 0.45 and "sand2" or "sand1")
end

-- 錆びた錨。
function N.rusty_anchor(dir)
  item(dir, "rusty-anchor", 32, 32, "ink2", function(g, f)
    -- 鎖（輪から左上へ）。
    for i = 0, 4 do
      local x, y = 14 - i * 2.6, 4 + i * 0.9 + (i % 2) * 0.5
      if i % 2 == 0 then
        L.set(g, x, y, L.c("sand2")); L.set(g, x + 1, y, L.c("sand2"))
        L.set(g, x, y + 1, L.c("sand2")); L.set(g, x + 1, y + 1, L.c("sand2"))
        L.set(g, x + 0.5, y + 0.5, nil)
      else
        L.set(g, x, y, L.c("red2")); L.set(g, x + 1, y, L.c("sand3"))
      end
    end
    -- 輪。
    for a = 0, 15 do
      local t = a / 16 * math.pi * 2
      L.set(g, 16 + math.cos(t) * 2.5, 4 + math.sin(t) * 2.3, L.c(math.sin(t) < 0 and "sand3" or "sand2"))
    end
    -- 横棒（ストック）。
    poly(g, { { 9, 8 }, { 23, 8 }, { 23, 10 }, { 9, 10 } }, rust)
    L.set(g, 8, 9, L.c("sand2"))
    L.set(g, 24, 9, L.c("sand2"))
    -- 柄（シャンク）。
    poly(g, { { 15, 7 }, { 18, 7 }, { 18, 26 }, { 15, 26 } }, function(x, y, v)
      if x == 15 then return L.c("sand3") end
      return rust(x, y, v)
    end)
    -- 腕（下で弧をえがく）と、つめ。
    for a = 0, 40 do
      local t = math.pi * (0.05 + a / 40 * 0.9)
      local x, y = 16.5 + math.cos(t) * 10, 18 + math.sin(t) * 8.5
      for k = -1, 1 do
        L.set(g, x, y + k, rust(math.floor(x), math.floor(y + k), (k + 1) / 2))
      end
    end
    poly(g, { { 4, 20 }, { 9, 18 }, { 7, 24 } }, rust)
    poly(g, { { 29, 20 }, { 24, 18 }, { 26, 24 } }, rust)
    -- ふじつぼ。
    L.set(g, 17, 14, L.c("silver5"))
    L.set(g, 10, 24, L.c("silver5"))
    -- きらり（コマごとに場所が変わる）。
    local spots = { { 16, 12 }, { 22, 9 }, { 25, 21 }, { 8, 22 } }
    local sp = spots[f + 1]
    if f % 2 == 0 then sparkle(g, sp[1], sp[2]) else L.set(g, sp[1], sp[2], L.c("sand4")) end
  end)
end

-- 金貨（積んだ金貨と、十字の印の大きな金貨）。
function N.gold_coin(dir)
  item(dir, "gold-coin", 16, 16, "sand1", function(g, f)
    -- 積んだ金貨（左）。
    for i = 0, 3 do
      local y = 13 - i * 1.5
      for x = 2, 8 do
        L.set(g, x, y, L.c((x == 2) and "gold2" or ((x == 8) and "gold1" or "gold3")))
        L.set(g, x, y + 1, L.c("gold1"))
      end
    end
    for x = 3, 7 do L.set(g, x, 7.5, L.c("gold4")) end
    -- 大きな金貨（右に立てかける）。ふちは暗く、十字の印。
    for y = 2, 15 do
      for x = 5, 15 do
        local dx, dy = (x - 10.5) / 4.6, (y - 8.5) / 5
        local r = dx * dx + dy * dy
        if r <= 1.12 and r > 0.92 then
          L.set(g, x, y, L.c("sand1"))
        elseif r <= 0.92 then
          local c = (r > 0.55) and (dy < 0 and "gold4" or "gold2") or (dy < 0 and "gold3" or "gold3")
          if (math.abs(x - 10.5) < 0.6 and math.abs(dy) < 0.55) or (math.abs(y - 8.5) < 0.6 and math.abs(dx) < 0.55) then
            c = "gold1"
          end
          L.set(g, x, y, L.c(c))
        end
      end
    end
    local spots = { { 8, 5 }, { 13, 6 }, { 12, 12 }, { 4, 9 } }
    local sp = spots[f + 1]
    sparkle(g, sp[1], sp[2])
  end)
end

-- 古地図（半分ひらいた羊皮紙、赤いバツと点線の道）。
function N.old_map(dir)
  item(dir, "old-map", 32, 32, "sand1", function(g, f)
    -- 紙（すこしゆがむ）。
    poly(g, { { 6, 8 }, { 27, 7 }, { 27, 24 }, { 6, 25 } }, function(x, y, v)
      local c = (v < 0.5) and "sand5" or "sand4"
      if (x * 7 + y * 3) % 17 == 0 then c = "sand3" end
      return L.c(c)
    end)
    -- 陸地の形。
    for _, c in ipairs({ { 12, 13, 4.5, 3 }, { 21, 19, 3.5, 2.5 } }) do
      blob(g, c[1], c[2], c[3], c[4], { "sand4", "sand4" }, {
        paint = function(x, y, dx, dy)
          if dx * dx + dy * dy > 0.6 then return L.c("sand3") end
        end,
      })
    end
    -- 点線の道。
    local path = { { 10, 14 }, { 13, 17 }, { 16, 16 }, { 18, 19 }, { 21, 19 } }
    for i = 1, #path - 1 do
      local a, b = path[i], path[i + 1]
      for k = 0, 4 do
        if k % 2 == 0 then
          L.set(g, a[1] + (b[1] - a[1]) * k / 4, a[2] + (b[2] - a[2]) * k / 4, L.c("red2"))
        end
      end
    end
    -- 赤いバツ。
    local xr = (f % 2 == 0) and "red3" or "red4"
    for k = -1, 1 do
      L.set(g, 21 + k, 19 + k, L.c(xr))
      L.set(g, 21 + k, 19 - k, L.c(xr))
    end
    -- 方位（右上の小さな星）。
    L.set(g, 24, 10, L.c("sand2"))
    L.set(g, 23, 11, L.c("sand2"))
    L.set(g, 25, 11, L.c("sand2"))
    L.set(g, 24, 12, L.c("sand2"))
    -- 両はしの巻き（筒）。
    for _, x0 in ipairs({ 3, 27 }) do
      for y = 6, 26 do
        for k = 0, 2 do
          local c = (k == 0) and "sand3" or (k == 1 and "sand5" or "sand4")
          L.set(g, x0 + k, y + (x0 > 10 and -0.5 or 0.5) * 0, L.c(c))
        end
      end
    end
    -- リボン（左の巻きに）。
    for y = 14, 17 do
      L.set(g, 2, y, L.c("red3"))
      L.set(g, 3, y, L.c("red4"))
      L.set(g, 4, y, L.c("red3"))
      L.set(g, 5, y, L.c("red2"))
    end
    L.set(g, 1, 18, L.c("red3"))
    L.set(g, 2, 19, L.c("red3"))
    L.set(g, 3, 19 + (f % 2), L.c("red2"))
    -- きらり。
    local spots = { { 9, 9 }, { 25, 15 }, { 15, 23 }, { 28, 7 } }
    if f % 2 == 1 then sparkle(g, spots[f + 1][1], spots[f + 1][2]) end
  end)
end

-- 黒曜石（とがった面のある、黒くつやのある石）。
function N.obsidian(dir)
  item(dir, "obsidian", 16, 16, "ink1", function(g, f)
    local pts = { { 2, 12 }, { 5, 4 }, { 9, 2 }, { 13, 6 }, { 14, 12 }, { 9, 14 } }
    poly(g, pts, L.c("ink2"))
    -- 面（明るい面・暗い面）。
    poly(g, { { 5, 4 }, { 9, 2 }, { 8, 8 } }, L.c("purple1"))
    poly(g, { { 9, 2 }, { 13, 6 }, { 8, 8 } }, L.c("navy2"))
    poly(g, { { 8, 8 }, { 13, 6 }, { 14, 12 } }, L.c("navy1"))
    poly(g, { { 2, 12 }, { 8, 8 }, { 9, 14 } }, L.c("ink1"))
    -- 面のふちの光。
    line(g, 5, 4, 8, 8, L.c("purple3"))
    line(g, 9, 3, 8, 7, L.c("silver4"))
    line(g, 8, 8, 13, 6, L.c("navy3"))
    -- きらり。
    local spots = { { 7, 4 }, { 11, 6 }, { 9, 10 }, { 6, 5 } }
    local sp = spots[f + 1]
    L.set(g, sp[1], sp[2], L.c("silver6"))
    if f == 0 or f == 2 then
      L.set(g, sp[1] + 1, sp[2], L.c("blue5"))
      L.set(g, sp[1], sp[2] - 1, L.c("blue5"))
    end
  end)
end

-- ペリドット（黒い玄武岩にはまった、オリーブ色の結晶）。
function N.peridot(dir)
  item(dir, "peridot", 16, 16, "ink1", function(g, f)
    -- うっすら光る。
    local glow = ({ "teal4", "teal5", "glow2", "teal5" })[f + 1]
    -- 岩。
    blob(g, 8, 11.5, 7, 3.5, { "silver3", "silver2", "ink2", "ink1" }, {
      paint = function(x, y)
        if (x * 5 + y * 7) % 9 == 0 then return L.c("purple1") end
      end,
    })
    -- 結晶（六角の柱、2つ）。
    poly(g, { { 5, 11 }, { 5, 6 }, { 7, 3 }, { 9, 6 }, { 9, 11 } }, function(x, y, v)
      if x <= 6 then return L.c("teal3") end
      if x >= 8 then return L.c("teal2") end
      return L.c(v < 0.3 and "teal5" or "teal4")
    end)
    poly(g, { { 9, 11 }, { 9, 8 }, { 11, 6 }, { 13, 8 }, { 13, 11 } }, function(x, y, v)
      if x <= 10 then return L.c("teal4") end
      return L.c((x + y) % 2 == 0 and "teal3" or "gold3")
    end)
    -- 黄みのある光（ペリドットの色）と、ほのかな光り。
    L.set(g, 7, 3, L.c(glow))
    L.set(g, 11, 6, L.c(glow))
    L.set(g, 7, 5, L.c("gold4"))
    L.set(g, 6, 8, L.c("teal5"))
    L.set(g, 11, 8, L.c("gold4"))
    local spots = { { 7, 4 }, { 11, 7 }, { 6, 7 }, { 12, 9 } }
    local sp = spots[f + 1]
    L.set(g, sp[1], sp[2], L.c("silver6"))
  end)
end

function N.build(dir, only)
  local list = {
    { "hirame", N.hirame },
    { "sea-krait", N.sea_krait },
    { "gulper-eel", N.gulper_eel },
    { "viperfish", N.viperfish },
    { "goblin-shark", N.goblin_shark },
    { "sea-otter", N.sea_otter },
    { "nudibranch", N.nudibranch },
    { "spiny-lobster", N.spiny_lobster },
    { "manta", N.manta },
    { "scaly-foot", N.scaly_foot },
    { "tubeworm", N.tubeworm },
    { "vent-crab", N.vent_crab },
    { "clione", N.clione },
    { "spider-crab", N.spider_crab },
    { "rusty-anchor", N.rusty_anchor },
    { "gold-coin", N.gold_coin },
    { "old-map", N.old_map },
    { "obsidian", N.obsidian },
    { "peridot", N.peridot },
  }
  for _, e in ipairs(list) do
    if not only or only == e[1] then
      e[2](dir)
    end
  end
end

return N
