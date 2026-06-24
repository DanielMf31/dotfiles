#!/usr/bin/env gjs
// Widget de Pomodoro a pantalla completa (GJS / GTK3 + Cairo).
// Comparte estado con la barra (waybar) vía Pomodoro.sh y ~/.cache/pomodoro.state.
// La clase de ventana "pomodoro-widget" la usan las WindowRules de Hyprland.

imports.gi.versions.Gtk = '3.0';
const { Gtk, Gdk, GLib, Gio } = imports.gi;
const Cairo = imports.cairo;

GLib.set_prgname('pomodoro-widget'); // -> app_id/clase de la ventana para Hyprland

const HOME = GLib.get_home_dir();
const STATE = `${HOME}/.cache/pomodoro.state`;
const SCRIPT = `${HOME}/.config/hypr/UserScripts/Pomodoro.sh`;

// Paleta por fase: [r,g,b] 0..1 para el anillo + clase CSS para el reloj.
const PHASES = {
    work:  { name: '🍅  TRABAJO',         cls: 'work',  rgb: [1.00, 0.48, 0.48] },
    short: { name: '☕  DESCANSO',         cls: 'break', rgb: [0.37, 0.88, 0.54] },
    long:  { name: '🌙  DESCANSO LARGO',   cls: 'break', rgb: [0.48, 0.72, 1.00] },
};

const CSS = `
@define-color bg1 #1a1a26;
@define-color bg2 #0e0e16;

window {
    background-image: radial-gradient(circle at 50% 38%, @bg1 0%, @bg2 75%);
    color: #e8e8ff;
}
.phase {
    font-size: 18px;
    font-weight: bold;
    color: #c8c8f0;
    letter-spacing: 2px;
}
.count {
    font-size: 12px;
    color: #6f6f93;
    letter-spacing: 2px;
}
.time {
    font-size: 54px;
    font-weight: bold;
    font-family: "JetBrainsMono Nerd Font", "JetBrains Mono", monospace;
    color: #f2f2ff;
}
.time.work  { color: #ff7a7a; }
.time.break { color: #5fe08a; }
.state {
    font-size: 12px;
    color: #8a8ab0;
    letter-spacing: 3px;
}
.lbl { color: #9a9ac0; font-size: 14px; }

button {
    background-color: rgba(255,255,255,0.06);
    color: #e8e8ff;
    border: none;
    border-radius: 13px;
    padding: 9px 6px;
    font-size: 14px;
    box-shadow: none;
    transition: background-color 150ms ease;
}
button:hover  { background-color: rgba(255,255,255,0.14); }
button:active { background-color: rgba(255,255,255,0.20); }

.primary {
    background-color: rgba(255,122,122,0.20);
    color: #ffd9d9;
    font-weight: bold;
}
.primary:hover { background-color: rgba(255,122,122,0.34); }

spinbutton, spinbutton entry {
    background-color: rgba(255,255,255,0.06);
    color: #f2f2ff;
    border: none;
    border-radius: 12px;
    font-size: 16px;
    min-height: 34px;
}
spinbutton button { border-radius: 9px; }
`;

function readState() {
    try {
        const [ok, bytes] = GLib.file_get_contents(STATE);
        if (!ok) throw new Error('no state');
        const p = new TextDecoder().decode(bytes).trim().split(/\s+/);
        return {
            phase: p[0] || 'work',
            running: parseInt(p[1]) || 0,
            remaining: parseInt(p[2]) || 0,
            count: parseInt(p[3]) || 0,
            end: parseInt(p[4]) || 0,
            orig: p.length > 5 ? (parseInt(p[5]) || 1500) : 1500,
        };
    } catch (e) {
        return { phase: 'work', running: 0, remaining: 0, count: 0, end: 0, orig: 1500 };
    }
}

function call(...args) {
    try { Gio.Subprocess.new([SCRIPT, ...args], Gio.SubprocessFlags.NONE); }
    catch (e) { logError(e); }
}

// ---- estado del dibujo (lo lee el handler 'draw') ----
let ringFrac = 0;
let ringRGB = PHASES.work.rgb;

function drawRing(area, cr) {
    const w = area.get_allocated_width();
    const h = area.get_allocated_height();
    const cx = w / 2, cy = h / 2;
    const lw = Math.max(14, Math.min(w, h) * 0.06);
    const radius = Math.min(w, h) / 2 - lw;
    const start = -Math.PI / 2;
    const end = start + 2 * Math.PI * Math.max(0, Math.min(1, ringFrac));
    const [r, g, b] = ringRGB;

    cr.setLineCap(Cairo.LineCap.ROUND);

    // Pista de fondo
    cr.setLineWidth(lw);
    cr.setSourceRGBA(1, 1, 1, 0.07);
    cr.arc(cx, cy, radius, 0, 2 * Math.PI);
    cr.stroke();

    // Halo del progreso
    cr.setLineWidth(lw + 10);
    cr.setSourceRGBA(r, g, b, 0.12);
    cr.arc(cx, cy, radius, start, end);
    cr.stroke();

    // Arco de progreso
    cr.setLineWidth(lw);
    cr.setSourceRGBA(r, g, b, 1);
    cr.arc(cx, cy, radius, start, end);
    cr.stroke();

    cr.$dispose();
    return false;
}

function buildUI() {
    Gtk.init(null); // <-- imprescindible en GJS antes de crear widgets

    const win = new Gtk.Window({ title: 'Pomodoro' });
    win.set_default_size(440, 580);

    const provider = new Gtk.CssProvider();
    provider.load_from_data(CSS);
    Gtk.StyleContext.add_provider_for_screen(
        Gdk.Screen.get_default(), provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

    // Contenido centrado (no se estira en pantalla completa)
    const root = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL, spacing: 16,
        halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER,
    });
    ['top', 'bottom', 'start', 'end'].forEach(s => root[`set_margin_${s}`](26));
    win.add(root);

    const phaseLbl = new Gtk.Label({ label: '🍅  TRABAJO' });
    phaseLbl.get_style_context().add_class('phase');
    const countLbl = new Gtk.Label({ label: 'POMODOROS · 0' });
    countLbl.get_style_context().add_class('count');
    root.pack_start(phaseLbl, false, false, 0);
    root.pack_start(countLbl, false, false, 0);

    // Anillo + reloj superpuesto (clic = iniciar/pausar)
    const overlay = new Gtk.Overlay();
    const ring = new Gtk.DrawingArea();
    ring.set_size_request(230, 230);
    ring.connect('draw', drawRing);
    overlay.add(ring);

    const center = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL, spacing: 2,
        halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER,
    });
    const timeLbl = new Gtk.Label({ label: '25:00' });
    timeLbl.get_style_context().add_class('time');
    timeLbl.get_style_context().add_class('work');
    const stateLbl = new Gtk.Label({ label: 'EN PAUSA' });
    stateLbl.get_style_context().add_class('state');
    center.pack_start(timeLbl, false, false, 0);
    center.pack_start(stateLbl, false, false, 0);
    overlay.add_overlay(center);
    overlay.set_overlay_pass_through(center, true);

    const ringClick = new Gtk.EventBox();
    ringClick.add(overlay);
    ringClick.connect('button-press-event', () => { call('toggle'); return true; });
    root.pack_start(ringClick, false, false, 10);

    // Controles, con ancho acotado para que no crucen toda la pantalla
    const controls = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL, spacing: 14, halign: Gtk.Align.CENTER });
    controls.set_size_request(360, -1);

    const minRow = new Gtk.Box({ orientation: Gtk.Orientation.HORIZONTAL, spacing: 10 });
    const minLbl = new Gtk.Label({ label: 'Minutos' });
    minLbl.get_style_context().add_class('lbl');
    const spin = Gtk.SpinButton.new_with_range(1, 180, 1);
    spin.set_value(25);
    const applyBtn = new Gtk.Button({ label: 'Aplicar' });
    applyBtn.connect('clicked', () => call('set', String(spin.get_value_as_int())));
    minRow.pack_start(minLbl, false, false, 2);
    minRow.pack_start(spin, true, true, 0);
    minRow.pack_start(applyBtn, false, false, 0);
    controls.pack_start(minRow, false, false, 0);

    const btnRow = new Gtk.Box({
        orientation: Gtk.Orientation.HORIZONTAL, spacing: 10, homogeneous: true });
    const toggleBtn = new Gtk.Button({ label: '▶  Iniciar' });
    toggleBtn.get_style_context().add_class('primary');
    toggleBtn.connect('clicked', () => call('toggle'));
    const resetBtn = new Gtk.Button({ label: '↺  Reiniciar' });
    resetBtn.connect('clicked', () => call('reset'));
    const skipBtn = new Gtk.Button({ label: '⏭  Saltar' });
    skipBtn.connect('clicked', () => call('skip'));
    [toggleBtn, resetBtn, skipBtn].forEach(b => btnRow.pack_start(b, true, true, 0));
    controls.pack_start(btnRow, false, false, 0);

    root.pack_start(controls, false, false, 0);

    // Esc cierra la pantalla completa
    win.connect('key-press-event', (w, ev) => {
        if (ev.get_keyval()[1] === Gdk.KEY_Escape) { Gtk.main_quit(); return true; }
        return false;
    });

    function refresh() {
        const s = readState();
        const now = Math.floor(Date.now() / 1000);
        const rem = s.running ? Math.max(0, s.end - now) : s.remaining;

        const mm = String(Math.floor(rem / 60)).padStart(2, '0');
        const ss = String(rem % 60).padStart(2, '0');
        timeLbl.set_text(`${mm}:${ss}`);

        const info = PHASES[s.phase] || PHASES.work;
        phaseLbl.set_text(info.name);
        countLbl.set_text(`POMODOROS · ${s.count}`);
        stateLbl.set_text(s.running ? 'EN MARCHA' : 'EN PAUSA');
        toggleBtn.set_label(s.running ? '⏸  Pausar' : '▶  Iniciar');

        const tctx = timeLbl.get_style_context();
        tctx.remove_class('work'); tctx.remove_class('break');
        tctx.add_class(info.cls);

        ringRGB = info.rgb;
        ringFrac = s.orig > 0 ? rem / s.orig : 0;
        ring.queue_draw();
        return GLib.SOURCE_CONTINUE;
    }

    win.connect('destroy', () => Gtk.main_quit());
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, refresh);
    refresh();

    win.show_all();
}

buildUI();
Gtk.main();
