#!/usr/bin/env bash
# Re-mosaica todas las ventanas Widget del workspace ACTIVO en una rejilla que
# llena el monitor, respetando el area reservada (waybar) y los gaps de Hyprland.
# - 1 instancia  -> grande centrada
# - N instancias -> rejilla ceil(sqrt(N)) columnas, tamano uniforme, sin solapes
# Las ventanas siguen siendo flotantes; aqui solo calculamos size+pos con hyprctl.
export HYPRLAND_INSTANCE_SIGNATURE=$(ls -t /run/user/$(id -u)/hypr/ 2>/dev/null | head -1)

hyprctl -j monitors > /tmp/.solar_mon.json
hyprctl -j clients  > /tmp/.solar_cli.json
ACTIVE_WS=$(hyprctl -j activeworkspace | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
GAP_OUT=$(hyprctl getoption general:gaps_out | sed -n 's/.*custom type: \([0-9]*\).*/\1/p')
GAP_IN=$(hyprctl getoption general:gaps_in  | sed -n 's/.*custom type: \([0-9]*\).*/\1/p')
[ -z "$GAP_OUT" ] && GAP_OUT=10
[ -z "$GAP_IN" ]  && GAP_IN=5

# Calcula geometria de cada ventana y emite lineas: "<addr> <x> <y> <w> <h>"
LAYOUT=$(ACTIVE_WS="$ACTIVE_WS" GAP_OUT="$GAP_OUT" GAP_IN="$GAP_IN" python3 - <<'PY'
import json, math, os

ws = int(os.environ["ACTIVE_WS"])
gap_out = int(os.environ["GAP_OUT"])
gap_in  = int(os.environ["GAP_IN"])

with open("/tmp/.solar_mon.json") as f:
    monitors = json.load(f)
with open("/tmp/.solar_cli.json") as f:
    clients = json.load(f)

# Ventanas Widget del workspace activo
wins = [c for c in clients
        if c.get("title", "").startswith("Widget") and c.get("workspace", {}).get("id") == ws]
if not wins:
    raise SystemExit(0)

# Monitor donde esta el workspace activo (el que tiene activeWorkspace == ws)
mon = next((m for m in monitors if m.get("activeWorkspace", {}).get("id") == ws), None)
if mon is None:
    mon = next((m for m in monitors if m.get("focused")), monitors[0])

mx, my = mon["x"], mon["y"]
mw, mh = mon["width"], mon["height"]
rl, rt, rr, rb = mon.get("reserved", [0, 0, 0, 0])  # left, top, right, bottom

# Area utilizable (descontando reservado + gap exterior)
ax = mx + rl + gap_out
ay = my + rt + gap_out
aw = mw - rl - rr - 2 * gap_out
ah = mh - rt - rb - 2 * gap_out

n = len(wins)
cols = math.ceil(math.sqrt(n))
rows = math.ceil(n / cols)

# Tamano de cada celda descontando los gaps internos entre celdas
cell_w = (aw - (cols - 1) * gap_in) / cols
cell_h = (ah - (rows - 1) * gap_in) / rows

# Orden estable por address para que no salten al re-mosaicar
wins.sort(key=lambda c: c["address"])

out = []
for idx, c in enumerate(wins):
    r = idx // cols
    col = idx % cols
    # Ultima fila: centrar si quedan huecos
    in_last_row = (r == rows - 1)
    items_last = n - (rows - 1) * cols
    if in_last_row and items_last < cols:
        offset = (cols - items_last) * (cell_w + gap_in) / 2
    else:
        offset = 0
    x = round(ax + offset + col * (cell_w + gap_in))
    y = round(ay + r * (cell_h + gap_in))
    w = round(cell_w)
    h = round(cell_h)
    out.append(f"{c['address']} {x} {y} {w} {h}")

print("\n".join(out))
PY
)

[ -z "$LAYOUT" ] && exit 0

while read -r addr x y w h; do
    [ -z "$addr" ] && continue
    # Asegurar que esta flotando antes de posicionar
    fl=$(python3 -c "import json;print(next((c['floating'] for c in json.load(open('/tmp/.solar_cli.json')) if c['address']=='$addr'), True))")
    [ "$fl" = "False" ] && hyprctl dispatch togglefloating address:$addr
    hyprctl dispatch resizewindowpixel "exact $w $h,address:$addr"
    hyprctl dispatch movewindowpixel  "exact $x $y,address:$addr"
done <<< "$LAYOUT"
