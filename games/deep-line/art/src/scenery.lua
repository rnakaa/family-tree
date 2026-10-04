-- 海の底の飾り：サンゴ（枝・うちわ・のう）、イソギンチャク、背の高い海藻、ヒトデ、沈没船、
-- 熱水の噴き出し口、クジラの骨、深海の光る植物。場所（エリア）ごとに、Godot が海底に並べる。

local L = ...

local S = {}

local function shade(shades, x, y, ny)
  local v = (math.max(-1, math.min(1, ny)) + 1) / 2 * (#shades - 1)
  local base = math.min(#shades - 1, math.floor(v))
  local pick = shades[base + 1]
  if base + 2 <= #shades and L.dither(x, y, v - base) then
    pick = shades[base + 2]
  end
  return L.c(pick)
end

local function rect(g, x0, y0, x1, y1, color)
  for y = y0, y1 do
    for x = x0, x1 do
      L.set(g, x, y, color)
    end
  end
end

-- 枝サンゴ（16×24）：根もとから枝分かれ。
function S.coral_branch(dir)
  local spr = L.sprite(16, 24, 1, { "coral" })
  local g = L.grid(16, 24)
  local function branch(x, y, a, len, depth)
    for i = 0, len do
      local px = x + math.cos(a) * i
      local py = y + math.sin(a) * i
      L.set(g, px, py, L.c(i < len * 0.5 and "pink3" or "pink4"))
      L.set(g, px + 1, py, L.c("pink2"))
    end
    local ex, ey = x + math.cos(a) * len, y + math.sin(a) * len
    L.set(g, ex, ey, L.c("pink5"))
    if depth > 0 then
      branch(ex, ey, a - 0.5, len * 0.7, depth - 1)
      branch(ex, ey, a + 0.45, len * 0.65, depth - 1)
    end
  end
  branch(7, 23, -math.pi / 2, 8, 3)
  L.outline(g, L.c("pink1"))
  L.put(spr, "coral", 1, g)
  L.save(spr, dir, "coral-branch")
end

-- うちわサンゴ（24×24）：網の目の扇。
function S.coral_fan(dir)
  local spr = L.sprite(24, 24, 1, { "coral" })
  local g = L.grid(24, 24)
  for y = 2, 22 do
    for x = 1, 22 do
      local dx, dy = (x - 11.5) / 11, (y - 22) / 20
      if dx * dx + dy * dy <= 1 then
        if (x + y) % 3 == 0 or (x - y) % 4 == 0 then
          L.set(g, x, y, L.c(dy < -0.6 and "purple4" or "purple3"))
        end
      end
    end
  end
  rect(g, 11, 18, 12, 23, L.c("purple2"))
  L.outline(g, L.c("purple1"))
  L.put(spr, "coral", 1, g)
  L.save(spr, dir, "coral-fan")
end

-- のうサンゴ（20×12）：まるい山に、うねる溝。
function S.coral_brain(dir)
  local spr = L.sprite(20, 12, 1, { "coral" })
  local g = L.grid(20, 12)
  for y = 0, 11 do
    for x = 0, 19 do
      local dx, dy = (x - 9.5) / 9.5, (y - 11) / 10
      if dx * dx + dy * dy <= 1 then
        local col = shade({ "gold1", "gold2", "sand4", "sand5" }, x, y, -dy * 2 - 1)
        if math.sin(x * 1.2 + math.sin(y * 1.4) * 2) > 0.6 then
          col = L.c("gold1")
        end
        L.set(g, x, y, col)
      end
    end
  end
  L.outline(g, L.c("sand1"))
  L.put(spr, "coral", 1, g)
  L.save(spr, dir, "coral-brain")
end

-- イソギンチャク（16×16）：触手がゆれる（4コマ）。
function S.anemone(dir)
  local spr = L.sprite(16, 16, 4, { "anemone" })
  for f = 0, 3 do
    local g = L.grid(16, 16)
    rect(g, 5, 11, 10, 15, L.c("red3"))
    rect(g, 6, 12, 9, 15, L.c("red4"))
    for i = 0, 8 do
      local bx = 3 + i * 1.2
      for k = 0, 6 do
        local x = bx + math.sin(f * math.pi / 2 + i + k * 0.5) * (k / 6) * 1.6
        L.set(g, x, 11 - k, L.c(k > 4 and "pink5" or "pink4"))
      end
    end
    L.outline(g, L.c("pink1"))
    L.put(spr, "anemone", f + 1, g)
  end
  L.tag(spr, "sway", 1, 4, 240)
  L.save(spr, dir, "anemone")
end

-- 背の高い海藻（16×64）：海藻の森の木（4コマ）。
function S.kelp(dir)
  local spr = L.sprite(16, 64, 4, { "kelp" })
  for f = 0, 3 do
    local g = L.grid(16, 64)
    for y = 63, 2, -1 do
      local h = (63 - y) / 61
      local x = 7 + math.sin(f * math.pi / 2 + y * 0.12) * 3.5 * h
      L.set(g, x, y, L.c("sand3"))
      L.set(g, x + 1, y, L.c("sand2"))
      -- 葉（左右に交互）。
      if y % 7 == 0 and y < 58 then
        local side = (y % 14 == 0) and 1 or -1
        for k = 1, 4 do
          L.set(g, x + side * k, y - k * 0.4, L.c(k < 3 and "teal3" or "teal4"))
          L.set(g, x + side * k, y - k * 0.4 + 1, L.c("teal2"))
        end
      end
      -- 浮き袋。
      if y % 7 == 3 and y < 58 then
        L.set(g, x + 2, y, L.c("gold3"))
      end
    end
    L.outline(g, L.c("teal1"))
    L.put(spr, "kelp", f + 1, g)
  end
  L.tag(spr, "sway", 1, 4, 300)
  L.save(spr, dir, "kelp")
end

-- ヒトデ（8×8）。
function S.starfish(dir)
  local spr = L.sprite(8, 8, 1, { "star" })
  local g = L.grid(8, 8)
  for i = 0, 4 do
    local a = -math.pi / 2 + i * math.pi * 2 / 5
    for r = 0, 3 do
      L.set(g, 3.5 + math.cos(a) * r, 4 + math.sin(a) * r, L.c(r < 2 and "red5" or "red4"))
    end
  end
  L.outline(g, L.c("red2"))
  L.put(spr, "star", 1, g)
  L.save(spr, dir, "starfish")
end

-- 沈没船（176×80）：かたむいて砂にうまった、古い帆船。
function S.wreck(dir)
  local spr = L.sprite(176, 80, 1, { "ship" })
  local g = L.grid(176, 80)
  local tilt = 0.12
  local function hull_top(x) return 40 + (x - 88) * tilt end
  for x = 8, 168 do
    local u = (x - 8) / 160
    local top = hull_top(x) - math.sin(u * math.pi) * 4
    local bottom = 70 + math.sin(u * math.pi) * 6 - (u > 0.85 and (u - 0.85) * 120 or 0) - (u < 0.1 and (0.1 - u) * 80 or 0)
    for y = math.floor(top), math.floor(bottom) do
      local v = (y - top) / math.max(1, bottom - top)
      local col
      if (y - math.floor(top)) % 5 == 0 then
        col = L.c("sand1")
      else
        col = shade({ "sand1", "sand2", "sand2", "ink2" }, x, y, v * 2 - 1)
      end
      -- 穴（ぽっかり）。
      local hx, hy = x - 60, y - 54
      if hx * hx / 120 + hy * hy / 30 < 1 then
        col = L.c("ink1")
      end
      -- 舷窓。
      if (x % 22 == 0 or x % 22 == 1) and math.abs(y - (top + 8)) < 1.5 and x > 80 then
        col = L.c("ink2")
      end
      -- 藻とフジツボ。
      if (x * 13 + y * 7) % 23 == 0 then
        col = L.c("teal2")
      end
      L.set(g, x, y, col)
    end
  end
  -- へり。
  for x = 8, 168 do
    L.set(g, x, hull_top(x) - math.sin((x - 8) / 160 * math.pi) * 4 - 1, L.c("sand3"))
  end
  -- 折れたマスト2本と、やぶれた帆。
  for _, m in ipairs({ { 70, 0.25, 34 }, { 116, -0.35, 26 } }) do
    local bx, by = m[1], hull_top(m[1]) - 4
    for i = 0, m[3] do
      L.set(g, bx + math.sin(m[2]) * i, by - math.cos(m[2]) * i, L.c("sand2"))
      L.set(g, bx + 1 + math.sin(m[2]) * i, by - math.cos(m[2]) * i, L.c("sand1"))
    end
    local tx, ty = bx + math.sin(m[2]) * m[3] * 0.8, by - math.cos(m[2]) * m[3] * 0.8
    for k = 0, 10 do
      for j = 0, 8 - k * 0.6 do
        if (k + j) % 3 ~= 0 then
          L.set(g, tx + k, ty + j + k * 0.3, L.alpha("silver4", 200))
        end
      end
    end
  end
  -- 砂（船のまわりにつもる）。
  for x = 0, 175 do
    local sand = 72 + math.sin(x * 0.07) * 2
    for y = math.floor(sand), 79 do
      L.set(g, x, y, L.c((x + y) % 4 == 0 and "silver3" or "silver2"))
    end
  end
  L.outline(g, L.c("ink1"))
  L.put(spr, "ship", 1, g)
  L.save(spr, dir, "wreck")
end

-- 熱水の噴き出し口（16×28）：黒い煙突。煙は Godot が描く。
function S.vent(dir)
  local spr = L.sprite(16, 28, 2, { "vent" })
  for f = 0, 1 do
    local g = L.grid(16, 28)
    for y = 2, 27 do
      local w = 2 + (y / 27) * 5 + math.sin(y * 0.8) * 0.8
      for x = math.floor(8 - w), math.ceil(7 + w) do
        local col = shade({ "ink1", "ink2", "silver2", "red1" }, x, y, (x - 7.5) / w)
        if (x * 3 + y * 5) % 7 == 0 then
          col = L.c("red1")
        end
        L.set(g, x, y, col)
      end
    end
    -- 口の赤い光。
    L.set(g, 7, 2, L.c(f == 0 and "red4" or "red5"))
    L.set(g, 8, 2, L.c(f == 0 and "red5" or "gold3"))
    L.set(g, 7, 3, L.c("red3"))
    L.set(g, 8, 3, L.c("red4"))
    L.outline(g, L.c("ink1"))
    L.put(spr, "vent", f + 1, g)
  end
  L.tag(spr, "glow", 1, 2, 300)
  L.save(spr, dir, "vent")
end

-- クジラの骨（56×24）：海の底に眠る、あばら骨。
function S.bones(dir)
  local spr = L.sprite(56, 24, 1, { "bones" })
  local g = L.grid(56, 24)
  for x = 2, 54 do
    L.set(g, x, 20 + math.sin(x * 0.1), L.c("silver5"))
    L.set(g, x, 21 + math.sin(x * 0.1), L.c("silver4"))
  end
  for i = 0, 8 do
    local bx = 8 + i * 5
    local h = 14 - math.abs(i - 4) * 1.4
    for k = 0, h do
      local a = k / h
      L.set(g, bx + a * a * 4, 20 - k, L.c(k < h * 0.5 and "silver5" or "silver6"))
    end
  end
  -- 頭の骨。
  for y = 14, 21 do
    for x = 44, 54 do
      if (x - 49) ^ 2 / 30 + (y - 18) ^ 2 / 12 < 1 then
        L.set(g, x, y, L.c("silver5"))
      end
    end
  end
  L.set(g, 50, 17, L.c("ink2"))
  L.outline(g, L.c("silver2"))
  L.put(spr, "bones", 1, g)
  L.save(spr, dir, "bones")
end

-- 深海の光る植物（16×24）：先が青緑に光る（4コマ）。
function S.glow_plant(dir)
  local spr = L.sprite(16, 24, 4, { "plant" })
  for f = 0, 3 do
    local g = L.grid(16, 24)
    for s = 0, 2 do
      local bx = 4 + s * 4
      local h = 14 + (s % 2) * 6
      for k = 0, h do
        local x = bx + math.sin(f * math.pi / 2 + k * 0.3 + s) * (k / h) * 1.5
        L.set(g, x, 23 - k, L.c("navy3"))
        if k == h then
          local glow = ((f + s) % 2 == 0) and "glow1" or "glow2"
          L.set(g, x, 23 - k, L.c(glow))
          L.set(g, x + 1, 23 - k, L.c(glow))
          L.set(g, x, 22 - k, L.c("glow2"))
        end
      end
    end
    L.outline(g, L.c("ink1"))
    L.put(spr, "plant", f + 1, g)
  end
  L.tag(spr, "glow", 1, 4, 260)
  L.save(spr, dir, "glow-plant")
end

function S.build(dir)
  S.coral_branch(dir)
  S.coral_fan(dir)
  S.coral_brain(dir)
  S.anemone(dir)
  S.kelp(dir)
  S.starfish(dir)
  S.wreck(dir)
  S.vent(dir)
  S.bones(dir)
  S.glow_plant(dir)
end

return S
