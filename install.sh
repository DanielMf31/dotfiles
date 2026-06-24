#!/usr/bin/env bash
# Restaura tu config de Hyprland en un PC NUEVO (copia el repo -> ~/.config/hypr).
# ANTES de esto: instala los dotfiles de KooL (JaKooLit) -> trae Hyprland + dependencias.
set -euo pipefail
REPO="$(cd "$(dirname "$0")" && pwd)"
TARGET="$HOME/.config/hypr"

if [ -e "$TARGET" ]; then
    bak="$TARGET.bak.$(date +%Y%m%d_%H%M%S)"
    echo "Backup de tu hypr actual -> $bak"
    mv "$TARGET" "$bak"
fi

mkdir -p "$HOME/.config"
cp -a "$REPO/.config/hypr" "$TARGET"

echo "✅ ~/.config/hypr restaurado desde el repo."
echo "   Recarga con SUPER+SHIFT+R (o cierra y abre sesión)."
echo "   ⚠️  Revisa monitors.conf: los nombres de monitor cambian de un PC a otro."
