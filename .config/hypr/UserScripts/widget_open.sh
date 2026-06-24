#!/usr/bin/env bash
# Abre una instancia NUEVA del hub en el workspace actual (no cierra las demas).
# Permite tener tantos widgets abiertos como se quiera, en cualquier workspace.
export HYPRLAND_INSTANCE_SIGNATURE=$(ls -t /run/user/$(id -u)/hypr/ 2>/dev/null | head -1)
SCENE="$1"
BASE="file:///home/danielmf31/.config/hypr/UserScripts/widget/index.html"
# URL unica (?i=...) para forzar a Chrome a abrir una VENTANA nueva cada vez
U="$BASE?i=$(date +%s%N)"; [ -n "$SCENE" ] && U="$U#$SCENE"
allc() { hyprctl clients -j | python3 -c "import sys,json;[print(c['address']) for c in json.load(sys.stdin) if c['title'].startswith('Widget')]"; }
before=$(allc)
google-chrome-stable --app="$U" >/dev/null 2>&1 &
# localizar la ventana recien creada (address que no existia antes)
addr=""
for i in $(seq 1 80); do
  for a in $(allc); do echo "$before" | grep -q "$a" || { addr="$a"; break; }; done
  [ -n "$addr" ] && break; sleep 0.1
done
[ -z "$addr" ] && exit 0
sleep 0.4
fl=$(hyprctl clients -j | python3 -c "import sys,json;[print(c['floating']) for c in json.load(sys.stdin) if c['address']=='$addr']")
[ "$fl" = "False" ] && hyprctl dispatch togglefloating address:$addr
sleep 0.1
hyprctl dispatch focuswindow address:$addr
# Re-mosaicar todas las instancias Widget del workspace para que quepan bien.
# Con 1 sola instancia queda grande y centrada; con N, en rejilla.
"$HOME/.config/hypr/UserScripts/widget_tile.sh"
