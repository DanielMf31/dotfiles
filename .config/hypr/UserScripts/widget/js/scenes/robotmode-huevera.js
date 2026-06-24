// Modo HUEVERA del 'Brazo Robotico': el brazo recoge pelotas flotantes y las coloca en los
// huecos de una huevera de 2 filas. Logica migrada VERBATIM del robotarm.js original, adaptada
// a la API del core (SW.RobotModes). El nucleo gestiona brazo/IK/render/pinza; este modo solo
// decide a donde ir, cuando agarrar/soltar y que pieza esta entre las mordazas.
SW.RobotModes.register('huevera', 'Huevera', function () {
  const CX = 72, CY = 0;     // centro de la huevera (suelo)

  // estado del modo
  let balls = [], placed = [], holes = [], currentBall = null, holeIdx = 0, lastCols = -1;
  let phase = 'idle', timer = 0, doneTimer = 0;

  // genera una pelota flotante alcanzable por el brazo (usa constantes del core via 'A').
  function spawnBall(A) {
    for (let t = 0; t < 50; t++) {
      const ang = SW.rand(0, SW.TAU), rr = SW.rand(82, A.REACH * 0.8), zz = SW.rand(85, 190);
      const x = Math.cos(ang) * rr, y = Math.sin(ang) * rr;
      const D = Math.hypot(rr, zz + A.L3 - A.BASE_H);
      if (D < A.REACH - 10 && D > Math.abs(A.L1 - A.L2) + 10) return { x: x, y: y, z: zz };
    }
    return { x: A.REACH * 0.4, y: 0, z: 120 };
  }

  // reconstruye la huevera y reparte una pelota por hueco. Necesita las constantes del core,
  // por eso guardamos un 'api' de referencia (se actualiza en cada update/draw).
  let lastApi = null;
  function buildWith(A) {
    const cols = SW.clamp(Math.round(A.params.huecos), 2, 5), rows = 2, SX = 33, SY = 31, H = 18;
    lastCols = cols; holes = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
      holes.push({ x: CX + (c - (cols - 1) / 2) * SX, y: CY + (r - (rows - 1) / 2) * SY, z: H });
    balls = []; for (let i = 0; i < holes.length; i++) balls.push(spawnBall(A));
    placed = []; currentBall = null; holeIdx = 0;
    phase = 'idle'; timer = 0; doneTimer = 0;
  }

  // estados en los que la pieza viaja pegada a la punta (entre las mordazas).
  const GRIP_LATCH = 0.55;
  function onTip(grip) {
    return (phase === 'liftBall' || phase === 'aboveHole' || phase === 'atHole' ||
      phase === 'opening' || (phase === 'closing' && grip > GRIP_LATCH));
  }

  return {
    // 'rotacion' lo gestiona el core; este modo solo declara su control propio.
    controls: [{ id: 'huecos', label: 'Huecos por fila', min: 2, max: 5, step: 1, value: 3 }],

    // build(): el core lo llama al instanciar/conmutar al modo. lastApi puede aun no existir
    // (instanciacion inicial antes del primer update), asi que diferimos a un build perezoso.
    build() { if (lastApi) buildWith(lastApi); else { lastCols = -1; balls = []; placed = []; holes = []; currentBall = null; phase = 'idle'; } },

    update(dt, speed, api) {
      lastApi = api;
      if (lastCols < 0 || holes.length === 0) buildWith(api);   // build perezoso si aun no se hizo
      if (SW.clamp(Math.round(api.params.huecos), 2, 5) !== lastCols) buildWith(api);

      if (phase === 'idle') {
        if (balls.length > 0) { currentBall = balls.shift(); api.setGoal(api.above(currentBall)); phase = 'aboveBall'; }
        else { doneTimer += dt * speed; if (doneTimer > 1.8) buildWith(api); }
      }
      const reached = api.moveArm(dt, speed);

      switch (phase) {
        case 'aboveBall': if (reached) { api.setGoal(currentBall); phase = 'atBall'; } break;
        case 'atBall': if (reached) { phase = 'closing'; api.setGrip(1); timer = 0; } break;
        case 'closing': timer += dt * speed; if (api.grip > 0.9 && timer > 0.25) { api.setGoal(api.above(currentBall)); phase = 'liftBall'; } break;
        case 'liftBall': if (reached) { api.setGoal(api.above(holes[holeIdx])); phase = 'aboveHole'; } break;
        case 'aboveHole': if (reached) { const h = holes[holeIdx]; api.setGoal({ x: h.x, y: h.y, z: h.z + 2 }); phase = 'atHole'; } break;
        case 'atHole': if (reached) { phase = 'opening'; api.setGrip(0); timer = 0; } break;
        case 'opening': timer += dt * speed; if (api.grip < 0.1 && timer > 0.25) { const h = holes[holeIdx]; placed.push({ x: h.x, y: h.y, z: h.z - 5 }); holeIdx++; currentBall = null; api.setGoal(api.above(h)); phase = 'retreat'; } break;
        case 'retreat': if (reached) { phase = 'idle'; } break;
      }
    },

    draw(ctx, api) {
      lastApi = api;
      const ELEV_SIN = Math.sin(0.95);   // mismo seno de elevacion que el proj del core (ELEV=0.95)
      // huevera
      (function () {
        const cols = SW.clamp(Math.round(api.params.huecos), 2, 5), SX = 33, SY = 31, H = 18, M = 19;
        const view = api.view;
        const minx = CX - (cols - 1) / 2 * SX - M, maxx = CX + (cols - 1) / 2 * SX + M;
        const miny = CY - SY / 2 - M, maxy = CY + SY / 2 + M;
        const fc = [[minx, miny], [maxx, miny], [maxx, maxy], [minx, maxy]];
        const fl = fc.map(c => ({ x: c[0], y: c[1], z: 0 })), tp = fc.map(c => ({ x: c[0], y: c[1], z: H }));
        const faces = [];
        for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; const cx = (fl[i].x + fl[k].x) / 2, cy = (fl[i].y + fl[k].y) / 2; faces.push({ q: [fl[i], fl[k], tp[k], tp[i]], d: cx * Math.sin(view) + cy * Math.cos(view) }); }
        faces.sort((a, b) => a.d - b.d);
        for (const f of faces) api.fillQuad(ctx, f.q, '#b6aa8a', '#897e62');
        api.fillQuad(ctx, tp, '#d8cba6', '#a89c78');
        for (const h of holes) { const p = api.proj({ x: h.x, y: h.y, z: H }); ctx.fillStyle = '#564f3c'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 11, 11 * ELEV_SIN, 0, 0, SW.TAU); ctx.fill(); }
      })();

      // pelotas ya colocadas
      for (const b of placed) api.ball(ctx, b, 8, '#f38ba8', '#ffd6e0', false);
      // pelotas flotando (las que aun no se procesan)
      for (const b of balls) api.ball(ctx, b, 8.5, '#f38ba8', '#ffd6e0', true);
      // pieza activa: si esta pegada a la punta, marcarla para que el core la pinte entre las
      // mordazas; si no, pintarla en su sitio de mundo (continua, nunca se pierde un frame).
      if (currentBall) {
        if (onTip(api.grip)) api.heldPiece = { kind: 'ball', size: 8, base: '#f38ba8', hi: '#ffd6e0' };
        else api.ball(ctx, currentBall, 8.5, '#f38ba8', '#ffd6e0', true);
      }
    },

    hud() { return placed.length + ' / ' + holes.length; },
  };
});
