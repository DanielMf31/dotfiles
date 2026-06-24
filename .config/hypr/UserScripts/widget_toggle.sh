#!/usr/bin/env bash
export HYPRLAND_INSTANCE_SIGNATURE=$(ls -t /run/user/$(id -u)/hypr/ 2>/dev/null | head -1)
SCENE="$1"
BASE="file:///home/danielmf31/.config/hypr/UserScripts/widget/index.html"
URL="$BASE"; [ -n "$SCENE" ] && URL="$BASE#$SCENE"
find_addr() { hyprctl clients -j | python3 -c "import sys,json;[print(c['address']) for c in json.load(sys.stdin) if c['title'].startswith('Widget')]" | head -1; }
addr=$(find_addr)
if [ -n "$addr" ]; then
  if [ -z "$SCENE" ]; then hyprctl dispatch closewindow address:$addr; exit 0; fi
  hyprctl dispatch closewindow address:$addr; sleep 0.6
fi
others=$(hyprctl activeworkspace -j | python3 -c "import sys,json;print(json.load(sys.stdin)['windows'])")
google-chrome-stable --app="$URL" >/dev/null 2>&1 &
for i in $(seq 1 60); do addr=$(find_addr); [ -n "$addr" ] && break; sleep 0.1; done
[ -z "$addr" ] && exit 0
sleep 0.4
fl=$(hyprctl clients -j | python3 -c "import sys,json;[print(c['floating']) for c in json.load(sys.stdin) if c['address']=='$addr']")
[ "$fl" = "False" ] && hyprctl dispatch togglefloating address:$addr
sleep 0.1
if [ "$others" -gt 0 ]; then
  hyprctl dispatch resizewindowpixel "exact 700 600,address:$addr"
  hyprctl dispatch movewindowpixel "exact 1190 60,address:$addr"
else
  hyprctl dispatch resizewindowpixel "exact 1600 980,address:$addr"
  hyprctl dispatch movewindowpixel "exact 160 50,address:$addr"
fi
