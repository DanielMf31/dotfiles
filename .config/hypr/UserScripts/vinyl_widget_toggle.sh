#!/usr/bin/env bash
export HYPRLAND_INSTANCE_SIGNATURE=$(ls -t /run/user/$(id -u)/hypr/ 2>/dev/null | head -1)
SCRIPT="$HOME/.config/hypr/UserScripts/vinyl_widget.py"

# Toggle off
if pgrep -f "UserScripts/vinyl_widget.py" >/dev/null; then
  pkill -f "UserScripts/vinyl_widget.py"; exit 0
fi

# ¿Cuántas ventanas hay ya en este workspace? (antes de abrir el vinilo)
others=$(hyprctl activeworkspace -j | python3 -c "import sys,json;print(json.load(sys.stdin)['windows'])")
python3 "$SCRIPT" &

# Esperar a que aparezca la ventana
addr=""
for i in $(seq 1 30); do
  addr=$(hyprctl clients -j | python3 -c "import sys,json;[print(c['address']) for c in json.load(sys.stdin) if c['class']=='vinyl-widget']" | head -1)
  [ -n "$addr" ] && break; sleep 0.1
done
[ -z "$addr" ] && exit 0
sleep 0.2

if [ "$others" -gt 0 ]; then
  # Hay compañía -> pequeño en la esquina superior derecha
  hyprctl dispatch resizewindowpixel "exact 460 340,address:$addr"
  hyprctl dispatch movewindowpixel "exact 1435 55,address:$addr"
else
  # Solo en el workspace -> grande (casi lleno, sin fullscreen), centrado
  hyprctl dispatch resizewindowpixel "exact 1720 960,address:$addr"
  hyprctl dispatch movewindowpixel "exact 100 55,address:$addr"
fi
