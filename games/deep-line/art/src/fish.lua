-- 魚を描く。体の形・色の段・模様・尾と鰭の形を決めごと（spec）で渡すと、
-- 1ピクセルずつ陰を付け（上から光、境目はディザ）、縁取りをして、
-- 泳ぐ（4コマ）・食いつく（2コマ）・暴れる（4コマ）のアニメーションを作る。
-- 魚は右を向く（頭が右）。

local L = ...

local F = {}

local function hash(x, y, seed)
  local h = (x * 73856093) ~ (y * 19349663) ~ ((seed or 0) * 83492791)
  return (h % 1000) / 1000
end

-- 体の高さの割合（t：尾の付け根 0 → 鼻先 1）。
local shapes = {
  -- 紡錘形（アジ・サバ・ブリ）。いちばん太いのは真ん中より少し前。
  fusiform = function(t)
    return math.sin(math.pi * (t ^ 0.8) * 0.93) ^ 0.75
  end,
  -- 体高のある形（タイ）。丸く、高い。
  deep = function(t)
    return math.sin(math.pi * (t ^ 0.9) * 0.92) ^ 0.5
  end,
  -- ひし形（カワハギ）。
  diamond = function(t)
    return math.max(0, 1 - math.abs(t * 2 - 1.1) ^ 1.15)
  end,
  -- 平たく長い（ハゼ）。頭が太い。
  flat = function(t)
    return math.sin(math.pi * (t ^ 0.6) * 0.9) ^ 0.45
  end,
  -- 卵形（クマノミ）。
  oval = function(t)
    return math.sin(math.pi * (t ^ 0.85) * 0.92) ^ 0.55
  end,
}

-- 1コマを描く。phase は泳ぎの位相、amp は体のうねりの大きさ、mode は swim / bite / struggle。
function F.draw(spec, phase, amp, mode, bend)
  local g = L.grid(spec.w, spec.h)
  local len, ht = spec.len, spec.ht
  local tailLen = math.max(2, math.floor(len * (spec.tailFrac or 0.24) + 0.5))
  local bodyLen = len - tailLen
  local bx0 = math.floor((spec.w - len) / 2) + tailLen + (mode == "bite" and (spec.lunge or 1) or 0)
  local bx1 = bx0 + bodyLen - 1
  local cy0 = spec.h / 2 - 0.5 + (spec.dy or 0)
  local shape = shapes[spec.shape]

  local function tOf(x)
    return (x - bx0) / (bodyLen - 1)
  end
  local function half(t)
    return math.max(ht * 0.12, ht / 2 * shape(t))
  end
  local function center(t)
    local wave = amp * math.sin(phase + (1 - t) * 2.4) * (1 - t) ^ 1.4
    return cy0 + wave + (bend or 0) * (t - 0.5) * 2
  end

  -- 鰭（体の後ろに描くので、先に置く）。
  local fin = spec.fin
  local function finColor(x, y, tip)
    if tip and fin[3] then
      return L.c(fin[3])
    end
    return L.c(((x + y) % 2 == 0) and fin[1] or fin[2])
  end
  if spec.dorsal then
    local d = spec.dorsal
    for x = bx0, bx1 do
      local t = tOf(x)
      if t >= d.from and t <= d.to then
        local u = (t - d.from) / (d.to - d.from)
        local fh = d.height * math.sin(math.pi * (d.peak and (u ^ d.peak) or u))
        if d.spiky and (x % 2 == 0) then
          fh = fh + 1
        end
        local top = center(t) - half(t)
        for k = 1, math.floor(fh + 0.5) do
          L.set(g, x, top - k + 0.5, finColor(x, k, k == math.floor(fh + 0.5)))
        end
      end
    end
  end
  if spec.anal then
    local a = spec.anal
    for x = bx0, bx1 do
      local t = tOf(x)
      if t >= a.from and t <= a.to then
        local u = (t - a.from) / (a.to - a.from)
        local fh = a.height * math.sin(math.pi * u)
        local bottom = center(t) + half(t)
        for k = 1, math.floor(fh + 0.5) do
          L.set(g, x, bottom + k - 0.5, finColor(x, k, k == math.floor(fh + 0.5)))
        end
      end
    end
  end
  -- 小離鰭（マグロ・サバの、背と腹の後ろの小さな黄色い鰭）。
  if spec.finlets then
    for x = bx0 + 1, bx0 + math.floor(bodyLen * 0.28), 2 do
      local t = tOf(x)
      L.set(g, x, center(t) - half(t) - 0.5, L.c(spec.finlets))
      L.set(g, x, center(t) + half(t) + 0.5, L.c(spec.finlets))
    end
  end

  -- 尾。
  local swing = amp * 1.3 * math.sin(phase - 0.6)
  local baseY = center(0)
  local tailH = ht * 0.55 * (spec.tailSize or 1)
  for i = 1, tailLen do
    local u = i / tailLen
    local x = bx0 - i
    local cy = baseY + swing * u
    local spread = tailH * (0.22 + 0.78 * u)
    for dy = -math.ceil(spread), math.ceil(spread) do
      local a = math.abs(dy)
      local fill = a <= spread
      if spec.tail == "fork" then
        fill = fill and not (u > 0.5 and a < spread * (u - 0.5) * 1.7)
      elseif spec.tail == "lunate" then
        fill = fill and (u < 0.35 or a >= spread * (u ^ 1.6) * 0.8)
      elseif spec.tail == "round" then
        local r = tailH * math.sqrt(math.max(0, 1 - ((u - 0.45) / 0.62) ^ 2))
        fill = a <= math.max(r, tailH * 0.25)
      end
      if fill then
        local ray = (a % 2 == 0) and spec.tailColor[2] or spec.tailColor[1]
        if spec.tailColor[3] and u > 0.75 then
          ray = spec.tailColor[3]
        end
        L.set(g, x, cy + dy, L.c(ray))
      end
    end
  end

  -- 体。上から光が当たり、段の境目はディザでまぜる。
  local shades = spec.shades
  local gillX = bx0 + math.floor((bodyLen - 1) * (spec.gill or 0.74) + 0.5)
  for x = bx0, bx1 do
    local t = tOf(x)
    local cy, hh = center(t), half(t)
    for y = math.floor(cy - hh), math.ceil(cy + hh) do
      local ny = (y - cy) / hh
      if math.abs(ny) <= 1.0 then
        local v = (ny + 1) / 2 * (#shades - 1)
        local base = math.min(#shades - 1, math.floor(v))
        local pick = shades[base + 1]
        if base + 2 <= #shades and L.dither(x, y, v - base) then
          pick = shades[base + 2]
        end
        local color = L.c(pick)
        for _, p in ipairs(spec.pattern or {}) do
          if p.type == "vbands" then
            for _, at in ipairs(p.at) do
              local d = math.abs(t - at)
              if d < p.width then
                color = L.c(p.color)
              elseif d < p.width + p.edgeWidth and p.edge then
                color = L.c(p.edge)
              end
            end
          elseif p.type == "hstripe" then
            if math.abs(ny - p.at) < p.width and t > (p.from or 0.05) and t < (p.to or 0.95) then
              color = L.c(p.color)
            end
          elseif p.type == "spots" then
            if ny < (p.below or 1) and ny > (p.above or -1) and hash(x, y, p.seed) < p.density then
              color = L.c(p.color)
            end
          elseif p.type == "waves" then
            if ny < p.below and math.sin(x * 1.25 + y * 2.1 + math.sin(y * 0.9) * 2) > 0.55 then
              color = L.c(p.color)
            end
          elseif p.type == "blotch" then
            local n = math.sin(x * 0.7 + p.seed) + math.sin(y * 0.9 + x * 0.3 + p.seed * 2)
            if n > 1.05 then
              color = L.c(p.color)
            end
          elseif p.type == "scutes" then
            if math.abs(ny - p.at) < 0.13 and t < p.to and x % 2 == 0 then
              color = L.c(p.color)
            end
          end
        end
        -- つやの線（頭の近くの背中寄り）。
        if spec.shine and ny > -0.62 and ny < -0.3 and t > 0.5 and t < 0.86 and L.dither(x, y, 0.55) then
          color = L.c(spec.shine)
        end
        -- えらぶた。
        if x == gillX and math.abs(ny) < 0.62 then
          color = L.c(spec.gillColor or shades[1])
        end
        L.set(g, x, y, color)
      end
    end
  end

  -- 胸鰭（体の上に重ねる。泳ぐたびにぱたぱた）。
  if spec.pectoral then
    local t = spec.pectoral
    local x = bx0 + math.floor((bodyLen - 1) * t)
    local cy, hh = center(t), half(t)
    local flap = (math.sin(phase * 2) > 0) and 1 or 0
    local size = math.max(1, math.floor(ht / 6))
    for k = 0, size do
      L.set(g, x - k, cy + hh * 0.25 + flap * (k > 0 and 1 or 0), L.c(fin[2]))
    end
  end

  -- 口を開ける（食いつく・暴れる）。
  local noseY = center(1) + half(1) * 0.35
  if mode ~= "swim" then
    L.set(g, bx1, noseY, nil)
    if spec.w >= 32 then
      L.set(g, bx1 - 1, noseY, L.c("ink1"))
      L.set(g, bx1, noseY + 1, nil)
    end
  end

  -- 縁取り（その魚のいちばん暗い色）。
  L.outline(g, L.c(spec.outline))

  -- 目。
  local et = spec.eye.t or 0.87
  local ex = bx0 + math.floor((bodyLen - 1) * et + 0.5)
  local ey = center(et) - half(et) * (spec.eye.up or 0.25)
  if spec.eye.size >= 2 then
    L.set(g, ex, ey, L.c("ink1"))
    L.set(g, ex + 1, ey, L.c("ink1"))
    L.set(g, ex, ey + 1, L.c("ink1"))
    L.set(g, ex + 1, ey + 1, L.c("ink2"))
    L.set(g, ex, ey, L.c("silver6"))
    L.set(g, ex - 1, ey, L.c(spec.eye.ring or "silver5"))
    L.set(g, ex - 1, ey + 1, L.c(spec.eye.ring or "silver5"))
    if spec.eye.size >= 3 then
      L.set(g, ex + 2, ey, L.c(spec.eye.ring or "silver5"))
      L.set(g, ex + 2, ey + 1, L.c(spec.eye.ring or "silver5"))
      L.set(g, ex, ey + 2, L.c(spec.eye.ring or "silver5"))
      L.set(g, ex + 1, ey + 2, L.c(spec.eye.ring or "silver5"))
    end
  else
    L.set(g, ex, ey, L.c("ink1"))
    L.set(g, ex - 1, ey, L.c(spec.eye.ring or "silver5"))
  end
  return g
end

-- 1匹ぶんのスプライト（泳ぐ・食いつく・暴れる）を作って保存する。
function F.build(spec, dir)
  local spr = L.sprite(spec.w, spec.h, 10, { "body" })
  local amp = spec.amp or (spec.ht / 8)
  for i = 0, 3 do
    L.put(spr, "body", i + 1, F.draw(spec, i * math.pi / 2, amp, "swim", 0))
  end
  L.put(spr, "body", 5, F.draw(spec, 0, amp * 0.5, "bite", 0))
  L.put(spr, "body", 6, F.draw(spec, math.pi, amp * 0.5, "bite", 0))
  for i = 0, 3 do
    local bend = (i % 2 == 0) and -1 or 1
    L.put(spr, "body", i + 7, F.draw(spec, i * math.pi / 1.3, amp * 2.2, "struggle", bend * spec.ht / 7))
  end
  L.tag(spr, "swim", 1, 4, spec.swimMs or 140)
  L.tag(spr, "bite", 5, 6, 90)
  L.tag(spr, "struggle", 7, 10, 70)
  L.save(spr, dir, spec.id)
end

-- 魚の決めごと。id は data/fish.json と同じ。
F.specs = {
  {
    id = "goby",
    w = 16, h = 16, len = 13, ht = 5, shape = "flat", dy = 1,
    shades = { "sand2", "sand3", "sand4", "sand5" },
    pattern = { { type = "spots", color = "sand1", density = 0.22, below = 0.2, seed = 3 } },
    outline = "sand1",
    fin = { "sand3", "sand4" },
    tail = "round", tailColor = { "sand2", "sand3" }, tailFrac = 0.22,
    dorsal = { from = 0.25, to = 0.6, height = 2 },
    pectoral = 0.7,
    eye = { size = 1, up = 0.75, t = 0.85 },
    amp = 0.5, swimMs = 160,
  },
  {
    id = "sillago",
    w = 16, h = 16, len = 15, ht = 5, shape = "fusiform",
    shades = { "sand3", "sand4", "silver5", "silver6" },
    outline = "silver2",
    fin = { "silver4", "silver5" },
    tail = "fork", tailColor = { "sand3", "silver4" }, tailSize = 0.9,
    dorsal = { from = 0.35, to = 0.6, height = 1.5 },
    eye = { size = 1, up = 0.2 },
    shine = "silver6",
    amp = 0.5,
  },
  {
    id = "horse-mackerel",
    w = 16, h = 16, len = 14, ht = 6, shape = "fusiform",
    shades = { "blue2", "blue3", "silver4", "silver5" },
    pattern = { { type = "scutes", color = "silver3", at = 0.05, to = 0.55 } },
    outline = "navy2",
    fin = { "silver4", "gold3" },
    tail = "fork", tailColor = { "gold2", "gold3" },
    dorsal = { from = 0.3, to = 0.62, height = 1.5 },
    eye = { size = 1, up = 0.2 },
    shine = "blue5",
    amp = 0.6,
  },
  {
    id = "filefish",
    w = 16, h = 16, len = 13, ht = 9, shape = "diamond",
    shades = { "sand3", "sand4", "sand4", "sand5" },
    pattern = { { type = "blotch", color = "sand2", seed = 2 } },
    outline = "sand1",
    fin = { "sand3", "sand4" },
    tail = "round", tailColor = { "sand2", "sand3" }, tailSize = 0.7, tailFrac = 0.2,
    dorsal = { from = 0.68, to = 0.78, height = 3, peak = 0.6 },
    anal = { from = 0.15, to = 0.45, height = 1 },
    eye = { size = 1, up = 0.3, t = 0.82 },
    amp = 0.4, swimMs = 180,
  },
  {
    id = "clownfish",
    w = 16, h = 16, len = 13, ht = 7, shape = "oval",
    shades = { "red3", "red4", "red4", "red5" },
    pattern = {
      { type = "vbands", at = { 0.18, 0.55, 0.86 }, width = 0.06, color = "silver6", edge = "ink2", edgeWidth = 0.05 },
    },
    outline = "red1",
    fin = { "red4", "ink2", "ink2" },
    tail = "round", tailColor = { "red3", "red4", "ink2" },
    dorsal = { from = 0.2, to = 0.7, height = 2 },
    anal = { from = 0.2, to = 0.4, height = 1 },
    eye = { size = 1, up = 0.25, t = 0.84 },
    amp = 0.5, swimMs = 120,
  },
  {
    id = "rockfish",
    w = 32, h = 32, len = 26, ht = 11, shape = "fusiform",
    shades = { "red1", "red2", "sand3", "sand4" },
    pattern = { { type = "blotch", color = "red1", seed = 5 } },
    outline = "ink2",
    fin = { "red2", "red3", "sand4" },
    tail = "round", tailColor = { "red2", "red3" },
    dorsal = { from = 0.2, to = 0.8, height = 4, spiky = true },
    anal = { from = 0.2, to = 0.42, height = 2 },
    pectoral = 0.68,
    eye = { size = 3, up = 0.3, ring = "gold3" },
    gillColor = "red1",
    amp = 0.9,
  },
  {
    id = "sea-bream",
    w = 32, h = 32, len = 28, ht = 13, shape = "deep",
    shades = { "pink2", "pink3", "pink4", "pink5" },
    pattern = { { type = "spots", color = "blue4", density = 0.07, below = -0.05, seed = 7 } },
    outline = "pink1",
    fin = { "pink3", "pink4", "pink5" },
    tail = "fork", tailColor = { "pink2", "pink3", "ink2" },
    dorsal = { from = 0.25, to = 0.82, height = 4, spiky = true },
    anal = { from = 0.2, to = 0.45, height = 3 },
    pectoral = 0.66,
    eye = { size = 2, up = 0.2 },
    shine = "pink5",
    amp = 1.0,
  },
  {
    id = "mackerel",
    w = 32, h = 32, len = 28, ht = 8, shape = "fusiform",
    shades = { "teal2", "blue2", "silver4", "silver5" },
    pattern = { { type = "waves", color = "navy2", below = -0.15 } },
    outline = "navy1",
    fin = { "blue3", "silver4" },
    finlets = "silver4",
    tail = "fork", tailColor = { "navy3", "blue2" },
    dorsal = { from = 0.55, to = 0.72, height = 3 },
    anal = { from = 0.3, to = 0.42, height = 1.5 },
    pectoral = 0.7,
    eye = { size = 2, up = 0.15 },
    shine = "blue5",
    amp = 1.0, swimMs = 110,
  },
  {
    id = "yellowtail",
    w = 32, h = 32, len = 30, ht = 9, shape = "fusiform",
    shades = { "blue2", "blue3", "silver4", "silver5" },
    pattern = { { type = "hstripe", color = "gold3", at = 0.02, width = 0.16, from = 0.0, to = 0.9 } },
    outline = "navy1",
    fin = { "gold2", "gold3" },
    tail = "fork", tailColor = { "gold2", "gold3" },
    dorsal = { from = 0.35, to = 0.75, height = 2 },
    anal = { from = 0.25, to = 0.4, height = 1.5 },
    pectoral = 0.7,
    eye = { size = 2, up = 0.15 },
    shine = "silver6",
    amp = 1.1, swimMs = 110,
  },
  {
    id = "tuna",
    w = 64, h = 64, len = 58, ht = 22, shape = "fusiform", tailFrac = 0.22,
    shades = { "navy2", "navy3", "blue2", "silver3", "silver4", "silver5" },
    pattern = { { type = "spots", color = "silver5", density = 0.05, above = 0.25, seed = 11 } },
    outline = "ink2",
    fin = { "navy3", "blue2", "gold3" },
    finlets = "gold3",
    tail = "lunate", tailColor = { "navy2", "navy3" }, tailSize = 1.5,
    dorsal = { from = 0.5, to = 0.66, height = 7, peak = 0.7 },
    anal = { from = 0.32, to = 0.46, height = 5 },
    pectoral = 0.7,
    eye = { size = 3, up = 0.1, ring = "silver5" },
    shine = "blue4",
    gillColor = "navy1",
    amp = 1.6, swimMs = 120,
  },
}

return F
