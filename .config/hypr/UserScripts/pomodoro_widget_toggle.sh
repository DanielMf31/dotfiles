#!/usr/bin/env bash
# Abre/cierra el widget flotante de Pomodoro (GJS).
WIDGET="$HOME/.config/hypr/UserScripts/pomodoro_widget.js"
if pgrep -f "pomodoro_widget.js" >/dev/null; then
  pkill -f "pomodoro_widget.js"
else
  gjs "$WIDGET" &
fi
