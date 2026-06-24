#!/usr/bin/env bash
choice=$(printf '%s\n' \
  'Sistema Solar' 'Agujero Negro' 'Pulsar' 'Laberinto' 'ECG' 'Doble Pendulo' 'N-Body' \
  'Game of Life' 'Tabla Periodica' 'Boids' 'Tela' 'Fluido' 'Ondas' 'Gas' 'Cuna de Newton' \
  'Campo Magnetico' 'Optica' 'Cuerda' 'Tiro Parabolico' 'Slingshot' 'Lorenz' 'Lissajous' \
  'Hormiga de Langton' 'Reaccion-Difusion' 'Julia' 'Juego del Caos' 'Mapa Logistico' \
  'Pendulo Magnetico' 'Depredador-Presa' 'Hormigas' 'L-System' 'Physarum' 'Epidemia SIR' \
  'Banco de Peces' 'DLA' 'Difusion' 'Autoensamblaje' 'Ordenacion' 'Pathfinding A*' 'Quadtree' \
  'PID Tanque' 'PID Balanceo' 'Ecuacion del Calor' 'Ecuacion de Onda' 'Epiciclos Fourier' \
  'Serie de Fourier' 'Brazo Robotico' 'Pomodoro' 'Vinilo' | rofi -dmenu -i -p "Widgets")
[ -z "$choice" ] && exit 0
case "$choice" in
  "Pomodoro") "$HOME/.config/hypr/UserScripts/pomodoro_widget_toggle.sh" ;;
  *)          "$HOME/.config/hypr/UserScripts/widget_open.sh" "$choice" ;;
esac
