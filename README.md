# dotfiles — Hyprland (KooL)

Mi configuración de Hyprland, versionada para clonarla en **cualquier PC sin pelearme**.

## En un PC NUEVO
1. Instala los dotfiles de **KooL (JaKooLit)** → trae Hyprland + todas las dependencias.
2. Restaura tu config:
   ```bash
   git clone https://gitea.monters.org/DanielMf31/dotfiles.git
   cd dotfiles && ./install.sh
   ```
3. Recarga Hyprland (`SUPER+SHIFT+R`) y **revisa `monitors.conf`** (los nombres de monitor cambian por máquina).

## En ESTE PC — guardar cambios
Cada vez que toques la config y quieras respaldarla:
```bash
~/dotfiles/guardar.sh    # copia ~/.config/hypr al repo y lo sube a Gitea
```

## Qué se guarda
Todo `~/.config/hypr` **excepto**:
- `wallpaper_effects/` → cache de wallpapers (se regenera sola).
- `.initial_startup_done` → para que un PC nuevo haga su primer arranque de KooL.

## Modelo
Copia (no symlink), para no tocar la config viva de esta máquina:
`install.sh` repo → home · `guardar.sh` home → repo.
