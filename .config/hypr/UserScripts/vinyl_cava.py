#!/usr/bin/env python3
"""Puente cava -> feed/cava.js para la escena Vinilo del widget.
Lee las barras de cava (modo raw ascii: 44 barras 0-100, separadas por ';')
por stdout y vuelca window.__CAVA al feed de forma atomica, limitando la
frecuencia de escritura a ~30fps. Si cava muere, reintenta."""
import os
import subprocess
import time
import json

HOME = os.path.expanduser("~")
WIDGET = os.path.join(HOME, ".config/hypr/UserScripts/widget")
FEED = os.path.join(WIDGET, "feed")
CAVA_CFG = os.path.join(HOME, ".config/cava/config-raw")
OUT = os.path.join(FEED, "cava.js")
TMP = OUT + ".tmp"
MAXR = 100.0          # ascii_max_range del config-raw
MIN_DT = 0.033        # ~30 fps maximo de escritura


def write_bars(bars):
    data = {"ts": int(time.time() * 1000), "bars": bars}
    with open(TMP, "w") as f:
        f.write("window.__CAVA = " + json.dumps(data) + ";")
    os.replace(TMP, OUT)   # atomico: la escena nunca lee a medias


def main():
    os.makedirs(FEED, exist_ok=True)
    last = 0.0
    while True:
        try:
            p = subprocess.Popen(["cava", "-p", CAVA_CFG],
                                 stdout=subprocess.PIPE, text=True, bufsize=1)
            for line in p.stdout:
                line = line.strip()
                if not line:
                    continue
                vals = [v for v in line.split(";") if v != ""]
                if not vals:
                    continue
                try:
                    bars = [min(1.0, max(0.0, int(v) / MAXR)) for v in vals]
                except ValueError:
                    continue
                now = time.time()
                if now - last >= MIN_DT:
                    last = now
                    write_bars(bars)
        except Exception:
            time.sleep(2)   # cava cayo o no hay audio: reintenta


if __name__ == "__main__":
    main()
