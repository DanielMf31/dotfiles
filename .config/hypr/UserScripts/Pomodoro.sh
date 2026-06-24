#!/usr/bin/env bash
# Pomodoro compartido por la barra (custom/pomodoro) y el widget flotante.
# Uso: Pomodoro.sh [status|toggle|reset|skip|set <min>]
#   estado en ~/.cache/pomodoro.state -> "phase running remaining count end orig"

STATE="$HOME/.cache/pomodoro.state"
WIDGET="$HOME/.config/hypr/UserScripts/pomodoro_widget.js"
WORK=1500; SHORT=300; LONG=900; LONG_EVERY=4

[ -f "$STATE" ] || echo "work 0 $WORK 0 0 $WORK" > "$STATE"
read -r phase running remaining count end orig < "$STATE"
[ -z "$orig" ] && orig=$WORK
now=$(date +%s)
save() { echo "$phase $running $remaining $count $end $orig" > "$STATE"; }

# Cuando el tiempo se agota solo: sonido + traer/abrir el widget en el workspace
# actual. Todo en segundo plano y SIN escribir en stdout (waybar lo lee como JSON).
popup_alert() {
  (
    canberra-gtk-play -i complete 2>/dev/null \
      || paplay /usr/share/sounds/freedesktop/stereo/complete.oga 2>/dev/null \
      || pw-play /usr/share/sounds/freedesktop/stereo/complete.oga 2>/dev/null
  ) >/dev/null 2>&1 &
  (
    command -v hyprctl >/dev/null 2>&1 || exit 0
    if pgrep -f "pomodoro_widget.js" >/dev/null; then
      # ya abierto -> traerlo al workspace donde estás, enfocarlo y al frente
      cur=$(hyprctl activeworkspace -j 2>/dev/null | grep -oP '"id":\s*\K-?\d+' | head -1)
      [ -n "$cur" ] && hyprctl dispatch movetoworkspace "$cur,class:^(pomodoro-widget)$"
      hyprctl dispatch focuswindow "class:^(pomodoro-widget)$"
      hyprctl dispatch alterzorder "top,class:^(pomodoro-widget)$"
    else
      # cerrado -> abrirlo (sale flotante en el workspace actual)
      gjs "$WIDGET" &
    fi
  ) >/dev/null 2>&1 &
}

# advance [auto|manual] -> pasa a la siguiente fase. "auto" = se agotó el tiempo
# (alerta fuerte + popup); "manual" = el usuario pulsó Saltar (solo aviso suave).
advance() {
  local mode="${1:-auto}"
  local urg="normal"
  [ "$mode" = "auto" ] && urg="critical"
  if [ "$phase" = "work" ]; then
    count=$((count + 1))
    if [ $((count % LONG_EVERY)) -eq 0 ]; then
      phase=long; remaining=$LONG; orig=$LONG
      notify-send -u "$urg" "🍅 Pomodoro" "¡$count pomodoros! Descanso largo (15 min) 🌙" 2>/dev/null
    else
      phase=short; remaining=$SHORT; orig=$SHORT
      notify-send -u "$urg" "🍅 Pomodoro" "Pomodoro completado. Descanso corto (5 min) ☕" 2>/dev/null
    fi
  else
    phase=work; remaining=$WORK; orig=$WORK
    notify-send -u "$urg" "🍅 Pomodoro" "Fin del descanso. ¡A trabajar! (25 min) 💪" 2>/dev/null
  fi
  running=0; end=0
  [ "$mode" = "auto" ] && popup_alert
}

case "$1" in
  toggle)
    if [ "$running" = "1" ]; then
      remaining=$((end - now)); [ "$remaining" -lt 0 ] && remaining=0; running=0; end=0
    else
      end=$((now + remaining)); running=1
    fi
    save ;;
  reset)   # reiniciar al tiempo original (custom o estándar)
    remaining=$orig; running=0; end=0; save ;;
  set)     # poner un tiempo personalizado en minutos
    mins="${2:-25}"; orig=$((mins * 60)); remaining=$orig; phase=work; running=0; end=0; save ;;
  skip)
    advance manual; save ;;
  status | *)
    if [ "$running" = "1" ]; then
      rem=$((end - now)); if [ "$rem" -le 0 ]; then advance auto; save; rem=$remaining; fi
    else rem=$remaining; fi
    mm=$(printf '%02d' $((rem / 60))); ss=$(printf '%02d' $((rem % 60)))
    case "$phase" in
      work)  icon="🍅"; cls="work";  ph="Trabajo" ;;
      short) icon="☕"; cls="break"; ph="Descanso" ;;
      long)  icon="🌙"; cls="break"; ph="Descanso largo" ;;
    esac
    [ "$running" = "1" ] && st="en marcha ▶" || st="en pausa ⏸"
    printf '{"text":"%s %s:%s","tooltip":"%s — %s · 🍅×%s\\nClic: iniciar/pausar  ·  Der: reiniciar  ·  Medio: saltar","class":"%s"}\n' \
      "$icon" "$mm" "$ss" "$ph" "$st" "$count" "$cls"
    ;;
esac
