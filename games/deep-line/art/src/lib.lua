-- ディープラインのドット絵を描く道具（Aseprite の Lua）。
-- 絵はすべてこのパレットの色だけで描く（深さの色合いを、あとで Godot でそろえやすいように）。

local M = {}

local function hex(s)
  local r = tonumber(s:sub(2, 3), 16)
  local g = tonumber(s:sub(4, 5), 16)
  local b = tonumber(s:sub(6, 7), 16)
  return { r = r, g = g, b = b, a = 255 }
end

-- 色の段（暗い → 明るい）。色相を少しずつずらして、陰が濁らないようにしてある。
M.ramps = {
  ink = { "#0b0e1a", "#1a1c2c" },
  navy = { "#10183a", "#1b2a5c", "#23407a" },
  blue = { "#2c5e9e", "#3b82c4", "#5ab0e0", "#8fd3f0", "#c8f0ff" },
  teal = { "#0e3a44", "#1a6a6e", "#2fae8a", "#6fd6a0", "#b8f0c8" },
  sand = { "#4a2e24", "#7a4a32", "#b47a44", "#e0b46e", "#f8e4b0" },
  red = { "#4a1424", "#8a2434", "#d0443a", "#f07a44", "#ffb05a" },
  gold = { "#7a5a1a", "#c89a2a", "#ffd84a", "#fff2a0" },
  pink = { "#6a2450", "#a83a6a", "#e06a9a", "#ffa8c8", "#ffe0ec" },
  silver = { "#2a3040", "#4a5468", "#7a8698", "#b0bac8", "#e0e8f0", "#ffffff" },
  purple = { "#2a1448", "#4a2a80", "#7a4ac0", "#b080f0" },
  glow = { "#1affd8", "#9affee", "#ff5af0", "#ffb0f8" },
}

-- 名前つきの色（"blue3" のように、段の名前と番号）。
function M.c(name)
  local ramp, index = name:match("^(%a+)(%d+)$")
  local list = M.ramps[ramp]
  assert(list and list[tonumber(index)], "no color " .. name)
  local col = hex(list[tonumber(index)])
  return app.pixelColor.rgba(col.r, col.g, col.b, 255)
end

function M.alpha(name, a)
  local ramp, index = name:match("^(%a+)(%d+)$")
  local col = hex(M.ramps[ramp][tonumber(index)])
  return app.pixelColor.rgba(col.r, col.g, col.b, a)
end

M.clear = app.pixelColor.rgba(0, 0, 0, 0)

-- 全部の色を並べたパレット（スプライトに付ける）。
function M.palette()
  local colors = {}
  local order = { "ink", "navy", "blue", "teal", "sand", "red", "gold", "pink", "silver", "purple", "glow" }
  for _, name in ipairs(order) do
    for _, h in ipairs(M.ramps[name]) do
      colors[#colors + 1] = hex(h)
    end
  end
  local pal = Palette(#colors + 1)
  pal:setColor(0, Color { r = 0, g = 0, b = 0, a = 0 })
  for i, col in ipairs(colors) do
    pal:setColor(i, Color { r = col.r, g = col.g, b = col.b, a = 255 })
  end
  return pal
end

-- 4×4 の組織的ディザ（0〜15）。
local bayer = {
  { 0, 8, 2, 10 },
  { 12, 4, 14, 6 },
  { 3, 11, 1, 9 },
  { 15, 7, 13, 5 },
}
function M.dither(x, y, amount)
  -- amount（0〜1）が大きいほど true が多い。
  return (bayer[(y % 4) + 1][(x % 4) + 1] + 0.5) / 16 < amount
end

-- 絵の格子（Lua の表）。最後に Image に写す。
function M.grid(w, h)
  local g = { w = w, h = h }
  for y = 0, h - 1 do
    g[y] = {}
  end
  return g
end

function M.set(g, x, y, color)
  x, y = math.floor(x + 0.5), math.floor(y + 0.5)
  if x >= 0 and y >= 0 and x < g.w and y < g.h then
    g[y][x] = color
  end
end

function M.get(g, x, y)
  if x < 0 or y < 0 or x >= g.w or y >= g.h then
    return nil
  end
  return g[y][x]
end

-- 形のまわりに縁を付ける（真っ黒ではなく、その形のいちばん暗い色。斜めには付けない）。
function M.outline(g, color, colorOf)
  local add = {}
  for y = 0, g.h - 1 do
    for x = 0, g.w - 1 do
      if g[y][x] == nil then
        for _, d in ipairs({ { 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } }) do
          local n = M.get(g, x + d[1], y + d[2])
          if n ~= nil and n ~= "skip" then
            add[#add + 1] = { x, y, colorOf and colorOf(n, x, y) or color }
            break
          end
        end
      end
    end
  end
  for _, p in ipairs(add) do
    g[p[2]][p[1]] = p[3]
  end
end

function M.toImage(g)
  local img = Image(g.w, g.h, ColorMode.RGB)
  img:clear(M.clear)
  for y = 0, g.h - 1 do
    for x = 0, g.w - 1 do
      local v = g[y][x]
      if v ~= nil and v ~= "skip" then
        img:drawPixel(x, y, v)
      end
    end
  end
  return img
end

-- 新しいスプライト。layers は名前の並び（下から）、frames はコマの数。
function M.sprite(w, h, frames, layers)
  local spr = Sprite(w, h, ColorMode.RGB)
  spr:setPalette(M.palette())
  local first = spr.layers[1]
  first.name = layers[1]
  for i = 2, #layers do
    local layer = spr:newLayer()
    layer.name = layers[i]
  end
  for _ = 2, frames do
    spr:newEmptyFrame()
  end
  return spr
end

function M.layer(spr, name)
  for _, layer in ipairs(spr.layers) do
    if layer.name == name then
      return layer
    end
  end
  error("no layer " .. name)
end

function M.put(spr, layerName, frame, g)
  spr:newCel(M.layer(spr, layerName), frame, M.toImage(g), Point(0, 0))
end

function M.tag(spr, name, from, to, ms)
  local tag = spr:newTag(from, to)
  tag.name = name
  for i = from, to do
    spr.frames[i].duration = ms / 1000
  end
end

function M.save(spr, dir, name)
  spr:saveAs(dir .. "/" .. name .. ".aseprite")
  spr:close()
end

return M
