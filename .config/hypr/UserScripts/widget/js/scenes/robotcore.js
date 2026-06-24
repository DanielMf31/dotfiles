// Nucleo compartido del 'Brazo Robotico' (pick & place 4 GDL, vista isometrica con rotacion lenta).
// Una sola escena con N MODOS conmutables por sub-pestanas. El nucleo posee TODO lo comun:
// estado del brazo (angulos), cinematica inversa/directa analitica 4 GDL, proyeccion isometrica,
// render del brazo + pinza de mordazas paralelas, suelo, barra de sub-pestanas y el bucle
// update/draw que DESPACHA al modo activo. Cada modo se registra en SW.RobotModes y se carga
// en un archivo independiente (robotmode-*.js). La pieza agarrada se dibuja SIEMPRE entre las
// mordazas (el modo la marca via api.heldPiece) y nunca hay un frame sin ella.

// Registro de modos: los archivos robotmode-*.js llaman SW.RobotModes.register(...) al cargarse,
// SIEMPRE despues de este archivo (orden en index.html y orden alfabetico del smoke-test).
SW.RobotModes = (function () {
  const list = [];
  return {
    register(id, label, factory) { list.push({ id: id, label: label, factory: factory }); },
    list: list,
  };
})();

SW.register('Brazo Robotico', function () {
  const BASE_H = 60, L1 = 122, L2 = 104, L3 = 44, REACH = L1 + L2;
  const SCALE = 0.95, ELEV = 0.95, OY = SW.WORLD * 0.36, ARM_W = 2.4;
  const BOX_R = 11;            // medio-lado de caja / radio de mordaza cerrada (lo usan los modos)
  const APP = 52;             // altura de aproximacion por defecto
  // paleta industrial
  const ORA = '#e8943a', ORA_HI = '#ffce8a', ORA_DK = '#8f5316';
  const MET1 = '#9a9ab0', MET2 = '#34343f';

  let view = 0.8;
  const cur = { a0: 0, a1: 0.7, a2: -1.3, a3: -0.9 };   // angulos actuales del brazo
  let goalAngles = null;                                // objetivo de IK actual (o null)
  let grip = 0, gripTarget = 0;                         // 0 = abierta, 1 = cerrada

  // pieza agarrada que debe dibujarse ENTRE las mordazas este frame; el modo la asigna en su
  // update/draw (api.heldPiece). Forma: {kind:'ball'|'box', size, base?, hi?} (posicion = punta).
  let heldPiece = null;

  // helpers de vectores 3D
  function nrm(v) { const m = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / m, y: v.y / m, z: v.z / m }; }
  function add(a, b, s) { return { x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s }; }
  function above(p, h) { return { x: p.x, y: p.y, z: p.z + (h === undefined ? APP : h) }; }

  // IK 4GDL con pinza apuntando hacia abajo: la muneca queda L3 por encima del punto.
  function ik(t) {
    const a0 = Math.atan2(t.y, t.x);
    let r = Math.hypot(t.x, t.y), z = (t.z + L3) - BASE_H;   // muneca = punto + L3 arriba
    let D = Math.hypot(r, z) || 1e-6;
    const Dc = SW.clamp(D, Math.abs(L1 - L2) + 2, REACH - 2);
    r = r / D * Dc; z = z / D * Dc;
    let c2 = SW.clamp((r * r + z * z - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1);
    const a2 = -Math.acos(c2);
    const a1 = Math.atan2(z, r) - Math.atan2(L2 * Math.sin(a2), L1 + L2 * Math.cos(a2));
    const a3 = (-Math.PI / 2) - (a1 + a2);                    // L3 vertical hacia abajo
    return { a0: a0, a1: a1, a2: a2, a3: a3 };
  }

  function fk(a) {
    const ux = Math.cos(a.a0), uy = Math.sin(a.a0);
    const sh = { x: 0, y: 0, z: BASE_H };
    const e2 = a.a1 + a.a2, e3 = e2 + a.a3;
    const elbow = { x: L1 * Math.cos(a.a1) * ux, y: L1 * Math.cos(a.a1) * uy, z: BASE_H + L1 * Math.sin(a.a1) };
    const wrist = { x: elbow.x + L2 * Math.cos(e2) * ux, y: elbow.y + L2 * Math.cos(e2) * uy, z: elbow.z + L2 * Math.sin(e2) };
    const tip = { x: wrist.x + L3 * Math.cos(e3) * ux, y: wrist.y + L3 * Math.cos(e3) * uy, z: wrist.z + L3 * Math.sin(e3) };
    return { base: { x: 0, y: 0, z: 0 }, sh: sh, elbow: elbow, wrist: wrist, tip: tip };
  }

  function proj(p) {
    const ca = Math.cos(view), sa = Math.sin(view);
    const xr = p.x * ca - p.y * sa, yr = p.x * sa + p.y * ca;
    return { x: xr * SCALE, y: (yr * Math.sin(ELEV) - p.z * Math.cos(ELEV)) * SCALE + OY };
  }

  function aDist(a, b) { let d = (b - a) % SW.TAU; if (d > Math.PI) d -= SW.TAU; if (d < -Math.PI) d += SW.TAU; return Math.abs(d); }
  function aStep(c, t, m) { let d = (t - c) % SW.TAU; if (d > Math.PI) d -= SW.TAU; if (d < -Math.PI) d += SW.TAU; return Math.abs(d) <= m ? t : c + Math.sign(d) * m; }

  function setGoal(p) { goalAngles = ik(p); }

  // avanza los angulos hacia el objetivo; devuelve true cuando llego (mismas tolerancias de antes).
  function moveArm(dt, speed) {
    const w = dt * speed * ARM_W;
    if (goalAngles) {
      cur.a0 = aStep(cur.a0, goalAngles.a0, w); cur.a1 = aStep(cur.a1, goalAngles.a1, w);
      cur.a2 = aStep(cur.a2, goalAngles.a2, w); cur.a3 = aStep(cur.a3, goalAngles.a3, w);
    }
    return goalAngles && aDist(cur.a0, goalAngles.a0) < 0.025 && aDist(cur.a1, goalAngles.a1) < 0.025 &&
      aDist(cur.a2, goalAngles.a2) < 0.025 && aDist(cur.a3, goalAngles.a3) < 0.04;
  }

  // ================= INSTANCIA DE MODOS + CONTROLES =================
  // Control global 'rotacion' (lo gestiona el core); luego se anaden los controls de cada modo.
  const params = { rotacion: 20 };
  const controls = [{ id: 'rotacion', label: 'Rotacion vista', min: 0, max: 100, step: 1, value: 20 }];

  // instancia cada modo registrado (factory()) y une sus controls (ids unicos) en el superset.
  const modes = [];   // [{id, label, inst}]
  const seenCtrl = { rotacion: true };
  for (const m of SW.RobotModes.list) {
    const inst = m.factory();
    modes.push({ id: m.id, label: m.label, inst: inst });
    if (inst.controls) for (const c of inst.controls) {
      if (seenCtrl[c.id]) continue;   // id ya declarado por otro modo: no duplicar
      seenCtrl[c.id] = true;
      controls.push(c);
      if (params[c.id] === undefined) params[c.id] = c.value;
    }
  }
  let activeIdx = 0;   // indice del modo activo en 'modes'

  // Los modos se eligen desde un DESPLEGABLE en la barra (lo pinta main.js leyendo subScenes).

  // ================= API que el core pasa a cada modo =================
  // Render: ctx ya esta en el transform de camara; las funciones reciben coords de MUNDO.
  function makeApi(ctx) {
    return {
      // --- control del brazo (unico, compartido) ---
      setGoal: setGoal,                         // setGoal(point3d): fija objetivo (ik, pinza abajo)
      moveArm: moveArm,                         // moveArm(dt,speed): avanza; true si llego
      setGrip: function (v) { gripTarget = SW.clamp(v, 0, 1); },   // 1 cierra, 0 abre
      get grip() { return grip; },              // 0..1 (lectura)
      tip: function () { return fk(cur).tip; }, // efector actual (fk)
      above: above,                             // above(p,h=52): p + altura
      set heldPiece(v) { heldPiece = v; },      // pieza entre mordazas (o null); el core la dibuja
      get heldPiece() { return heldPiece; },
      // --- render (coords de mundo) ---
      proj: proj,
      cube: ctx ? function (c, P, s, shadow, topColor) { cube(c, P, s, shadow, topColor); } : null,
      ball: ctx ? function (c, P, r, base, hi, shadow) { ball(c, P, r, base, hi, shadow); } : null,
      fillQuad: ctx ? function (c, pts, fill, stroke) { fillQuad(c, pts, fill, stroke); } : null,
      drawArm: ctx ? function (c, held) { drawArm(c, held); } : null,
      drawFloor: ctx ? function (c) { drawFloor(c); } : null,
      view: view,
      // --- constantes / params ---
      REACH: REACH, BASE_H: BASE_H, L1: L1, L2: L2, L3: L3, BOX_R: BOX_R,
      params: params,
    };
  }

  // ----- helpers de render (reciben ctx explicito) -----
  function seg(ctx, a, b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  function poly(ctx, pts) { ctx.beginPath(); pts.forEach((q, i) => { const p = proj(q); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.closePath(); }
  function fillQuad(ctx, pts, fill, stroke) { poly(ctx, pts); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); } }
  function link(ctx, A, B, wd) {
    const a = proj(A), b = proj(B); ctx.lineCap = 'round';
    ctx.strokeStyle = ORA_DK; ctx.lineWidth = wd + 3; seg(ctx, a, b);
    ctx.strokeStyle = ORA; ctx.lineWidth = wd; seg(ctx, a, b);
    ctx.strokeStyle = ORA_HI; ctx.lineWidth = Math.max(2, wd * 0.3);
    seg(ctx, { x: a.x - 1.5, y: a.y - 2 }, { x: b.x - 1.5, y: b.y - 2 });
  }
  function metalLink(ctx, A, B, wd) {
    const a = proj(A), b = proj(B); ctx.lineCap = 'round';
    ctx.strokeStyle = MET2; ctx.lineWidth = wd + 3; seg(ctx, a, b);
    ctx.strokeStyle = '#54546a'; ctx.lineWidth = wd; seg(ctx, a, b);
  }
  function joint(ctx, P, r) {
    const p = proj(P); const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, r * 0.1, p.x, p.y, r);
    g.addColorStop(0, MET1); g.addColorStop(1, MET2); ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, SW.TAU); ctx.fill();
  }
  function ball(ctx, P, r, base, hi, shadow) {
    if (shadow) { const s = proj({ x: P.x, y: P.y, z: 0 }); ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(s.x, s.y, r * 0.9, r * 0.4, 0, 0, SW.TAU); ctx.fill(); }
    const p = proj(P); const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.1, p.x, p.y, r);
    g.addColorStop(0, hi); g.addColorStop(1, base); ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, SW.TAU); ctx.fill();
  }
  // cubo 3D sombreado centrado en P (medio-lado s). Cara superior clara, laterales oscuros.
  // 'topColor' opcional para la tapa (def naranja); util para piezas de otros modos.
  function cube(ctx, P, s, shadow, topColor) {
    if (shadow) { const sh = proj({ x: P.x, y: P.y, z: 0 }); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(sh.x, sh.y, s * 1.3, s * 0.55, 0, 0, SW.TAU); ctx.fill(); }
    const c = (dx, dy, dz) => ({ x: P.x + dx, y: P.y + dy, z: P.z + dz });
    const top = [c(-s, -s, s), c(s, -s, s), c(s, s, s), c(-s, s, s)];
    const bot = [c(-s, -s, -s), c(s, -s, -s), c(s, s, -s), c(-s, s, -s)];
    const sides = [];
    for (let i = 0; i < 4; i++) {
      const k = (i + 1) % 4;
      const cx = (top[i].x + top[k].x) / 2, cy = (top[i].y + top[k].y) / 2;
      sides.push({ q: [bot[i], bot[k], top[k], top[i]], d: cx * Math.sin(view) + cy * Math.cos(view), i: i });
    }
    sides.sort((a, b) => a.d - b.d);
    const front = sides.slice(2);
    for (const f of front) {
      const shade = (f.i % 2 === 0) ? '#6f4a1f' : '#5a3c19';
      fillQuad(ctx, f.q, shade, '#3c2810');
    }
    fillQuad(ctx, top, topColor || ORA, ORA_HI);   // tapa
  }

  // suelo cuadriculado
  function drawFloor(ctx) {
    ctx.strokeStyle = 'rgba(108,112,134,0.22)'; ctx.lineWidth = 1;
    const G = 210, ST = 52;
    for (let g = -G; g <= G; g += ST) {
      let a = proj({ x: g, y: -G, z: 0 }), b = proj({ x: g, y: G, z: 0 }); seg(ctx, a, b);
      a = proj({ x: -G, y: g, z: 0 }); b = proj({ x: G, y: g, z: 0 }); seg(ctx, a, b);
    }
  }

  // dibuja brazo (base->punta) + pinza de mordazas paralelas + (opcional) pieza 'held' entre ellas.
  // 'held' = {kind:'ball'|'box', size, base?, hi?}; se pinta en la punta (fk) entre las mordazas.
  function drawArm(ctx, held) {
    const j = fk(cur);
    // ====== BRAZO (base -> punta) ======
    joint(ctx, { x: 0, y: 0, z: 6 }, 18);                  // pedestal
    metalLink(ctx, j.base, j.sh, 20);                      // columna base
    link(ctx, j.sh, j.elbow, 16);                          // eslabon 1
    link(ctx, j.elbow, j.wrist, 12);                       // eslabon 2
    link(ctx, j.wrist, j.tip, 8);                          // muneca
    joint(ctx, j.sh, 13); joint(ctx, j.elbow, 11); joint(ctx, j.wrist, 8);

    // ====== PINZA de mordazas paralelas + pieza agarrada ======
    const ux = Math.cos(cur.a0), uy = Math.sin(cur.a0);
    const side = { x: -uy, y: ux, z: 0 };
    const dir = nrm({ x: j.tip.x - j.wrist.x, y: j.tip.y - j.wrist.y, z: j.tip.z - j.wrist.z });
    const closed = BOX_R + 2.5, opened = closed + 13;
    const sep = opened - (opened - closed) * grip;
    const fingerLen = 22;
    const wristPlate = add(j.tip, dir, -10);

    function gripperFinger(s) {
      const a = add(wristPlate, side, s * sep);
      const b = add(a, dir, fingerLen);
      const pa = proj(a), pb = proj(b); ctx.lineCap = 'round';
      ctx.strokeStyle = '#2b2b34'; ctx.lineWidth = 8; seg(ctx, pa, pb);
      ctx.strokeStyle = MET1; ctx.lineWidth = 5; seg(ctx, pa, pb);
    }
    function gripperPlate() {
      const half = opened + 4;
      const q = [
        add(add(wristPlate, side, -half), dir, -3), add(add(wristPlate, side, half), dir, -3),
        add(add(wristPlate, side, half), dir, 6), add(add(wristPlate, side, -half), dir, 6),
      ];
      fillQuad(ctx, q, '#5a5a6e', '#2b2b34');
    }

    // Orden: carcasa -> mordaza trasera -> PIEZA -> mordaza delantera.
    const frontSign = (Math.cos(view) >= 0) ? 1 : -1;
    gripperPlate();
    gripperFinger(-frontSign);
    if (held) {
      if (held.kind === 'ball') ball(ctx, j.tip, held.size, held.base, held.hi, false);
      else cube(ctx, j.tip, held.size, false, held.topColor);
    }
    gripperFinger(frontSign);
  }

  // construye el modo activo (postura neutra ya reseteada por el caller cuando toca).
  function buildActive() { modes[activeIdx].inst.build(); }

  // conmuta de modo: reinicia el brazo a postura neutra y reconstruye el modo destino.
  function switchMode(i) {
    activeIdx = i;
    cur.a0 = 0; cur.a1 = 0.7; cur.a2 = -1.3; cur.a3 = -0.9;
    goalAngles = null; grip = 0; gripTarget = 0; heldPiece = null;
    buildActive();
  }

  // construccion inicial del primer modo
  if (modes.length) buildActive();

  return {
    controls: controls,
    params: params,

    update(dt, speed) {
      view += dt * speed * (params.rotacion / 100) * 0.55;
      grip += SW.clamp(gripTarget - grip, -1, 1) * Math.min(1, dt * speed * 6);
      heldPiece = null;   // el modo lo re-asigna este frame si procede
      if (modes.length) modes[activeIdx].inst.update(dt, speed, makeApi(null));
    },

    // selector de modo (desplegable en la barra; lo pinta y maneja main.js)
    subScenes: modes.map(function (m) { return { id: m.id, label: m.label }; }),
    get subScene() { return modes.length ? modes[activeIdx].id : null; },
    setSubScene(id) { const i = modes.findIndex(function (m) { return m.id === id; }); if (i >= 0 && i !== activeIdx) switchMode(i); },

    draw(ctx) {
      const api = makeApi(ctx);
      // suelo
      drawFloor(ctx);
      // escenario + piezas del modo activo (el modo puede marcar api.heldPiece para la pinza)
      if (modes.length) modes[activeIdx].inst.draw(ctx, api);
      // brazo + pinza + pieza agarrada (siempre; nunca un frame sin la pieza)
      drawArm(ctx, heldPiece);

      // ====== Contador del modo activo (opcional: el modo expone hud()) ======
      const m = modes.length ? modes[activeIdx].inst : null;
      if (m && typeof m.hud === 'function') {
        ctx.fillStyle = '#cdd6f4'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center'; ctx.globalAlpha = 0.85;
        ctx.fillText(m.hud(), 0, -SW.WORLD * 0.78); ctx.globalAlpha = 1;
      }
    },
  };
});
