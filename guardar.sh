#!/usr/bin/env bash
# Guarda tu ~/.config/hypr ACTUAL en el repo y lo sube a Gitea.
# Úsalo cada vez que toques la config de Hyprland y quieras respaldarla.
set -euo pipefail
REPO="$(cd "$(dirname "$0")" && pwd)"

rsync -a --delete \
    --exclude 'wallpaper_effects/' \
    --exclude '.initial_startup_done' \
    "$HOME/.config/hypr/" "$REPO/.config/hypr/"

cd "$REPO"
git add -A
if git commit -q -m "hypr: $(date +%Y-%m-%d_%H:%M)"; then
    git push -q && echo "✅ Config subida a Gitea."
else
    echo "Sin cambios que guardar."
fi
