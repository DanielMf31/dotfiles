#!/usr/bin/env bash
# Graba la pantalla con wf-recorder en H.264 yuv420p (4:2:0).
#   RecordToggle.sh           -> graba SIN audio
#   RecordToggle.sh audio     -> graba CON audio (micrófono / fuente por defecto)
# Es un TOGGLE: vuelve a pulsar el atajo (el mismo u otro) para PARAR.
# Al parar, remuxea rápido (faststart; si no había audio, añade pista silenciosa)
# para que el archivo sea compatible con móviles/WhatsApp sin re-encodear.

DIR="$HOME/Videos/Grabaciones"; mkdir -p "$DIR"
TMP="$DIR/.wfrec.mp4"

# --- Fuente de audio para el modo "audio" ---
# Vacío = fuente por defecto (tu MICRÓFONO).
# Para grabar el SONIDO DEL SISTEMA en vez del micro, pon aquí el monitor del altavoz:
#   AUDIO_DEV="alsa_output.pci-0000_00_1f.3.analog-stereo.monitor"
AUDIO_DEV=""

if pgrep -x wf-recorder >/dev/null; then
  # ---------- PARAR ----------
  pkill -INT -x wf-recorder
  while pgrep -x wf-recorder >/dev/null; do sleep 0.2; done
  sleep 0.3
  out="$DIR/rec_$(date +%Y%m%d_%H%M%S).mp4"
  if [ -f "$TMP" ]; then
    notify-send "Procesando grabacion" "Preparando para compartir..."
    if ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$TMP" 2>/dev/null | grep -q .; then
      # El archivo YA trae audio -> copiar tal cual + faststart
      ffmpeg -y -loglevel error -i "$TMP" -c copy -movflags +faststart "$out" && rm -f "$TMP" || mv "$TMP" "$out"
    else
      # Sin audio -> añadir pista silenciosa (compatibilidad)
      if ffmpeg -y -loglevel error -i "$TMP" \
          -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=44100 \
          -map 0:v:0 -map 1:a:0 -shortest \
          -c:v copy -c:a aac -b:a 128k -movflags +faststart "$out"; then
        rm -f "$TMP"
      else
        mv "$TMP" "$out"
      fi
    fi
    notify-send "Grabacion guardada" "${out##*/}"
  else
    notify-send "Grabacion detenida" "No se encontro el archivo temporal"
  fi
else
  # ---------- EMPEZAR ----------
  rm -f "$TMP"
  if [ "$1" = "audio" ]; then
    if [ -n "$AUDIO_DEV" ]; then AUDIO_ARG="--audio=$AUDIO_DEV"; else AUDIO_ARG="--audio"; fi
    wf-recorder $AUDIO_ARG -c libx264 -x yuv420p -f "$TMP" >/dev/null 2>&1 &
    notify-send "Grabando pantalla (CON audio)" "Pulsa el atajo otra vez para parar"
  else
    wf-recorder -c libx264 -x yuv420p -f "$TMP" >/dev/null 2>&1 &
    notify-send "Grabando pantalla (sin audio)" "Pulsa el atajo otra vez para parar"
  fi
fi
