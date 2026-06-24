#!/usr/bin/env python3
"""Vinilo flotante: disco girando + barras de cava + controles.
Metadatos en un HILO aparte (no bloquea el hilo gráfico) -> rotación fluida.
cava por su salida cruda. Carátula descargada en hilo."""
import gi, os, math, time, subprocess, urllib.request, threading
import cairo
gi.require_version("Gtk", "3.0")
from gi.repository import Gtk, GLib, Gdk, GdkPixbuf

GLib.set_prgname("vinyl-widget")
HOME = os.path.expanduser("~")
ART = f"{HOME}/.cache/vinyl_art"
CAVA_CFG = f"{HOME}/.config/cava/config-raw"
SEP = "@@@"
NBARS = 44

CSS = b"""
window { background-color: #0d0d14; }
.title  { font-size: 19px; font-weight: bold; color: #ffffff; }
.artist { font-size: 15px; color: #b0b0c8; }
button  { font-size: 20px; padding: 6px 16px; border-radius: 12px;
          background: #1c1c2a; color: #e8e8ff; }
"""

def pctl(*a):
    try: subprocess.Popen(["playerctl", *a])
    except Exception: pass

class Vinyl(Gtk.Window):
    def __init__(self):
        super().__init__(title="Vinilo")
        self.angle = 0.0; self.playing = False
        self.cur_url = None; self.pixbuf = None
        self.bars = [0.0] * NBARS
        self._stop = False; self._procs = []

        prov = Gtk.CssProvider(); prov.load_from_data(CSS)
        Gtk.StyleContext.add_provider_for_screen(
            Gdk.Screen.get_default(), prov, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)

        outer = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10)
        for m in ("set_margin_top", "set_margin_bottom", "set_margin_start", "set_margin_end"):
            getattr(outer, m)(18)
        self.add(outer)

        top = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=22, homogeneous=True)
        self.disc = Gtk.DrawingArea(); self.disc.set_size_request(150, 140); self.disc.connect("draw", self.draw_disc)
        self.cavaA = Gtk.DrawingArea(); self.cavaA.set_size_request(150, 140); self.cavaA.connect("draw", self.draw_cava)
        top.pack_start(self.disc, True, True, 0)
        top.pack_start(self.cavaA, True, True, 0)
        outer.pack_start(top, True, True, 0)

        self.title_lbl = Gtk.Label(label="—"); self.title_lbl.get_style_context().add_class("title"); self.title_lbl.set_ellipsize(3)
        self.artist_lbl = Gtk.Label(label=""); self.artist_lbl.get_style_context().add_class("artist"); self.artist_lbl.set_ellipsize(3)
        outer.pack_start(self.title_lbl, False, False, 0)
        outer.pack_start(self.artist_lbl, False, False, 0)

        ctr = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=14, halign=Gtk.Align.CENTER)
        for lbl, act in (("⏮", "previous"), ("⏯", "play-pause"), ("⏭", "next")):
            b = Gtk.Button(label=lbl); b.connect("clicked", lambda w, a=act: pctl(a)); ctr.pack_start(b, False, False, 0)
        outer.pack_start(ctr, False, False, 0)

        self.connect("key-press-event", lambda w, e: self.close() if e.keyval == Gdk.KEY_Escape else None)
        self.connect("destroy", self.on_destroy)

        threading.Thread(target=self.meta_loop, daemon=True).start()
        self.start_cava()
        GLib.timeout_add(16, self.spin)   # ~60 fps

    # ---- metadatos en hilo aparte ----
    def meta_loop(self):
        fmt = SEP.join(["{{status}}", "{{title}}", "{{artist}}", "{{mpris:artUrl}}"])
        while not self._stop:
            try:
                out = subprocess.run(["playerctl", "metadata", "--format", fmt],
                                     capture_output=True, text=True, timeout=2).stdout.strip()
            except Exception:
                out = ""
            GLib.idle_add(self.apply_meta, out)
            time.sleep(1)

    def apply_meta(self, out):
        if not out:
            self.playing = False; self.title_lbl.set_text("Nada sonando"); self.artist_lbl.set_text("")
            self.pixbuf = None; self.cur_url = None; self.disc.queue_draw(); return False
        f = (out.split(SEP) + ["", "", "", ""])[:4]
        status, title, artist, url = f
        self.playing = (status == "Playing")
        self.title_lbl.set_text(title or "—"); self.artist_lbl.set_text(artist)
        if url and url != self.cur_url:
            self.cur_url = url
            threading.Thread(target=self._load_art, args=(url,), daemon=True).start()
        return False

    def _load_art(self, url):
        try:
            if url.startswith("file://"):
                path = urllib.request.url2pathname(url[7:])
            else:
                urllib.request.urlretrieve(url, ART); path = ART
            pb = GdkPixbuf.Pixbuf.new_from_file_at_scale(path, 500, 500, False)
            GLib.idle_add(self._set_pb, pb)
        except Exception:
            pass

    def _set_pb(self, pb):
        self.pixbuf = pb; self.disc.queue_draw(); return False

    # ---- cava ----
    def start_cava(self):
        p = subprocess.Popen(["cava", "-p", CAVA_CFG], stdout=subprocess.PIPE, text=True, bufsize=1)
        self._procs.append(p)
        GLib.io_add_watch(p.stdout, GLib.IO_IN, self.on_cava)

    def on_cava(self, src, cond):
        line = src.readline()
        if not line: return True
        vals = [v for v in line.strip().split(";") if v != ""]
        if vals:
            try: self.bars = [int(v) / 100.0 for v in vals]
            except ValueError: pass
            self.cavaA.queue_draw()
        return True

    # ---- dibujo ----
    def spin(self):
        if self.playing:
            self.angle += 0.02
            self.disc.queue_draw()
        return True

    def draw_disc(self, area, cr):
        w = area.get_allocated_width(); h = area.get_allocated_height()
        cx, cy = w / 2, h / 2; r = min(w, h) / 2 - 8
        if r < 8: return
        cr.arc(cx, cy, r, 0, 2 * math.pi); cr.set_source_rgb(0.06, 0.06, 0.06); cr.fill()
        if self.pixbuf:
            pw = self.pixbuf.get_width()
            cr.save(); cr.translate(cx, cy); cr.rotate(self.angle)
            ar = r * 0.86; cr.arc(0, 0, ar, 0, 2 * math.pi); cr.clip()
            s = (2 * ar) / pw; cr.scale(s, s)
            Gdk.cairo_set_source_pixbuf(cr, self.pixbuf, -pw / 2, -pw / 2); cr.paint(); cr.restore()
        cr.arc(cx, cy, r, 0, 2 * math.pi); cr.set_source_rgb(0.16, 0.16, 0.2); cr.set_line_width(3); cr.stroke()
        cr.arc(cx, cy, r * 0.10, 0, 2 * math.pi); cr.set_source_rgb(0.02, 0.02, 0.02); cr.fill()
        cr.arc(cx, cy, r * 0.035, 0, 2 * math.pi); cr.set_source_rgb(0.4, 0.4, 0.45); cr.fill()

    def draw_cava(self, area, cr):
        w = area.get_allocated_width(); h = area.get_allocated_height()
        n = len(self.bars)
        if n == 0 or w < 4: return
        gap = 3; bw = (w - (n + 1) * gap) / n
        grad = cairo.LinearGradient(0, h, 0, 0)
        grad.add_color_stop_rgb(0.0, 0x74 / 255, 0x00 / 255, 0xb8 / 255)
        grad.add_color_stop_rgb(0.5, 0x4e / 255, 0xa8 / 255, 0xde / 255)
        grad.add_color_stop_rgb(1.0, 0x80 / 255, 0xff / 255, 0xdb / 255)
        cr.set_source(grad)
        for i, v in enumerate(self.bars):
            bh = max(3, v * h * 0.95)
            cr.rectangle(gap + i * (bw + gap), h - bh, bw, bh)
        cr.fill()

    def on_destroy(self, *a):
        self._stop = True
        for p in self._procs:
            try: p.terminate()
            except Exception: pass
        Gtk.main_quit()

if __name__ == "__main__":
    Vinyl().show_all()
    Gtk.main()
