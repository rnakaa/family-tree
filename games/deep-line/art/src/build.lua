-- すべての絵を描いて、art/aseprite/*.aseprite（正本）に保存する。
--   aseprite --batch --script-param root=<games/deep-line> --script art/src/build.lua
-- 書き出し（スプライトシートと JSON）は art/build.sh が行う。

local root = app.params.root
local src = root .. "/art/src/"
local out = root .. "/art/aseprite"

local L = loadfile(src .. "lib.lua")()
local F = loadfile(src .. "fish.lua")(L)
local P = loadfile(src .. "props.lua")(L)
local C = loadfile(src .. "creatures.lua")(L)
local S = loadfile(src .. "scenery.lua")(L)
local D = loadfile(src .. "subdive.lua")(L)
local N = loadfile(src .. "sealife.lua")(L, F, C)

local only = app.params.only
for _, spec in ipairs(F.specs) do
  if not only or only == spec.id then
    F.build(spec, out)
  end
end
if not only then
  P.build(out)
  C.build(out)
  S.build(out)
end
-- 潜水艇モードの絵（サメ・鉱石も）。only=subdive で、これだけ描ける。
if not only or only == "subdive" then
  D.build(out)
end
N.build(out, only)
print("描きました")
