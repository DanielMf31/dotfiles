#!/usr/bin/env bash
# Arranca los feeders de fondo de la escena Vinilo SOLO si no estan corriendo.
# Idempotente: se puede llamar tantas veces como se quiera.
#  - vinyl_feed.py  -> feed/now.js  (pista + letra sincronizada, ~1s)
#  - vinyl_cava.py  -> feed/cava.js (barras del visualizador, ~30fps)
FEEDER="$HOME/.config/hypr/UserScripts/vinyl_feed.py"
CAVA="$HOME/.config/hypr/UserScripts/vinyl_cava.py"
if ! pgrep -f "vinyl_feed.py" >/dev/null 2>&1; then
  setsid python3 "$FEEDER" >/dev/null 2>&1 &
fi
if ! pgrep -f "vinyl_cava.py" >/dev/null 2>&1; then
  setsid python3 "$CAVA" >/dev/null 2>&1 &
fi
