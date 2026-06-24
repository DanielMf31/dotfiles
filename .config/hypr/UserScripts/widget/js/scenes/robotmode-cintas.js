// Modo CINTAS del 'Brazo Robotico': dos cintas a la altura de la mesa. La cinta A trae cajas
// (emergen de un conducto opaco) hasta un punto de recogida; el brazo las traslada a la cinta B,
// que las lleva por un tramo plano, las sube por una rampa y las engulle por un conducto de
// salida. Logica (colas/rampa/conductos/rafagas) migrada VERBATIM del robotarm.js original,
// adaptada a la API del core. El nucleo gestiona brazo/IK/render/pinza.
SW.RobotModes.register('cintas', 'Cintas', function () {
  const BELT_Z = 22;            // altura de la superficie de la cinta (tramo plano)
  const BOX_R = 11;             // medio-lado de la caja (radio de la mordaza cerrada)
  const A_Y = -64, B_Y = 64;    // las dos cintas a lado y lado del eje X
  const BELT_X0 = -120, BELT_X1 = 120;   // extremos de cada cinta (en X)
  const A_PICK = { x: BELT_X1 - 26, y: A_Y, z: BELT_Z + BOX_R };   // recogida al final de A
  const B_DROP = { x: BELT_X0 + 26, y: B_Y, z: BELT_Z + BOX_R };   // entrada de B (tramo plano)
  const MAX_BOXES_A = 6;        // cap de cajas en la cinta A
  const BELT_HW = 18;           // medio-ancho de la cinta en Y
  const QUEUE_GAP = 3;          // hueco minimo entre cajas en cola (caras separadas)
  const QUEUE_PITCH = 2 * BOX_R + QUEUE_GAP;   // distancia centro-a-centro en cola (25)
  const A_MOUTH = BELT_X0 + 4;  // boca del conducto de entrada de A: las cajas nacen aqui
  const DUCT_HW = BELT_HW + 6;  // medio-ancho de las carcasas/conductos
  const RAMP_X0 = 40, RAMP_X1 = 110, RAMP_H = 40;   // tramo de rampa de B
  const B_END = RAMP_X1 + 6;    // x a la que la caja desaparece dentro del conducto de salida

  // estado del modo
  let boxes = [];          // cajas vivas (cada una con su stage: 'A' / 'arm' / 'B')
  let carried = null;      // caja que lleva el brazo ahora mismo
  let beltT = 0;           // fase de animacion de las franjas/rodillos
  let boxTimer = 0;        // temporizador de spawn de cajas en A (cadencia normal)
  let burstTimer = 0;      // cuenta atras hasta la proxima rafaga
  let burstLeft = 0;       // cajas que quedan por soltar en la rafaga actual
  let burstGap = 0;        // cuenta atras entre cajas de la rafaga (spawn rapido)
  let phase = 'idle', timer = 0;

  // z de la superficie de B segun x: plano (BELT_Z) hasta RAMP_X0, luego sube por la rampa.
  function beltZB(x) {
    if (x <= RAMP_X0) return BELT_Z;
    const t = SW.clamp((x - RAMP_X0) / (RAMP_X1 - RAMP_X0), 0, 1);
    return BELT_Z + t * RAMP_H;
  }

  function spawnBox() { boxes.push({ stage: 'A', x: A_MOUTH, y: A_Y, z: BELT_Z + BOX_R }); }

  // intenta soltar una caja en la boca de A respetando el cap y sin solapar con la ultima caja.
  function trySpawnA() {
    const inA = boxes.filter(b => b.stage === 'A').length;
    if (inA >= MAX_BOXES_A) return false;
    const minX = boxes.filter(b => b.stage === 'A').reduce((mn, b) => Math.min(mn, b.x), Infinity);
    if (minX !== Infinity && minX < A_MOUTH + QUEUE_PITCH) return false;
    spawnBox();
    return true;
  }

  // relajacion de cola: empuja cada caja trasera para que no se acerque a la delantera menos de
  // QUEUE_PITCH. La lider ya viene topada por su clamp (A_PICK / B_END).
  function relaxQueue(stage) {
    const q = boxes.filter(b => b.stage === stage).sort((a, b) => a.x - b.x);
    for (let i = q.length - 2; i >= 0; i--) {
      const front = q[i + 1], back = q[i];
      if (front.x - back.x < QUEUE_PITCH) back.x = front.x - QUEUE_PITCH;
    }
  }

  // estados en los que la caja viaja pegada a la punta (entre las mordazas).
  const GRIP_LATCH = 0.55;
  function onTip(grip) {
    return (phase === 'liftBox' || phase === 'aboveDrop' || phase === 'atDrop' ||
      phase === 'opening' || (phase === 'closing' && grip > GRIP_LATCH));
  }

  // primera caja lista para recoger en A (la mas avanzada, ya en el punto)
  function pickReady() {
    let best = null;
    for (const b of boxes) if (b.stage === 'A' && b.x >= A_PICK.x - 0.5) { if (!best || b.x > best.x) best = b; }
    return best;
  }

  return {
    // 'rotacion' lo gestiona el core; este modo declara su control de velocidad de cinta.
    controls: [{ id: 'velcinta', label: 'Velocidad cinta', min: 10, max: 200, step: 1, value: 80 }],

    build() {
      boxes = []; carried = null; beltT = 0; boxTimer = 0;
      burstTimer = SW.rand(15, 25); burstLeft = 0; burstGap = 0;
      spawnBox();
      phase = 'idle'; timer = 0;
    },

    update(dt, speed, api) {
      const belt = (api.params.velcinta / 80) * 46;   // velocidad lineal (unidades/seg)
      const step = dt * speed * belt;
      beltT += step;

      // --- SPAWN: cadencia normal (1-entra-1-sale) + rafagas ocasionales ---
      burstTimer -= dt * speed;
      if (burstLeft > 0) {
        burstGap -= dt * speed;
        if (burstGap <= 0) {
          if (trySpawnA()) { burstLeft--; burstGap = 0.45; }
          else { burstGap = 0.15; }
        }
      } else {
        boxTimer += dt * speed;
        if (boxTimer > 3.4) { if (trySpawnA()) boxTimer = 0; }
        if (burstTimer <= 0) {
          burstLeft = Math.round(SW.rand(2, 4)); burstGap = 0;
          burstTimer = SW.rand(15, 25);
        }
      }

      // avance de cajas en cinta A (hasta el punto de recogida) y en cinta B (hasta el conducto)
      for (const b of boxes) {
        if (b.stage === 'A') {
          b.x = Math.min(b.x + step, A_PICK.x);
          b.y = A_Y; b.z = BELT_Z + BOX_R;
        } else if (b.stage === 'B') {
          b.x = Math.min(b.x + step, B_END);
          b.y = B_Y; b.z = beltZB(b.x) + BOX_R;
        }
      }
      // COLISION/COLA: tras mover, relajar para que las cajas se toquen pero no se solapen.
      relaxQueue('A');
      relaxQueue('B');
      for (const b of boxes) if (b.stage === 'B') b.z = beltZB(b.x) + BOX_R;
      // despawn al entrar al conducto de salida (solo cajas que el brazo no maneja)
      boxes = boxes.filter(b => !(b.stage === 'B' && b.x >= B_END - 0.01));

      if (phase === 'idle') {
        const b = pickReady();
        if (b) { carried = b; api.setGoal(api.above(A_PICK)); phase = 'aboveBox'; }
      }
      const reached = api.moveArm(dt, speed);

      switch (phase) {
        case 'aboveBox': if (reached) { api.setGoal(A_PICK); phase = 'atBox'; } break;
        case 'atBox': if (reached) { phase = 'closing'; api.setGrip(1); timer = 0; } break;
        case 'closing': timer += dt * speed; if (api.grip > 0.9 && timer > 0.25) { carried.stage = 'arm'; api.setGoal(api.above(A_PICK)); phase = 'liftBox'; } break;
        case 'liftBox': if (reached) { api.setGoal(api.above(B_DROP)); phase = 'aboveDrop'; } break;
        case 'aboveDrop': if (reached) { api.setGoal(B_DROP); phase = 'atDrop'; } break;
        case 'atDrop': if (reached) { phase = 'opening'; api.setGrip(0); timer = 0; } break;
        case 'opening': timer += dt * speed; if (api.grip < 0.1 && timer > 0.25) { carried.stage = 'B'; carried.x = B_DROP.x; carried.y = B_Y; carried.z = BELT_Z + BOX_R; api.setGoal(api.above(B_DROP)); phase = 'retreat'; } break;
        case 'retreat': if (reached) { carried = null; phase = 'idle'; } break;
      }
    },

    draw(ctx, api) {
      const view = api.view;
      // si la caja agarrada viaja en la punta, marcarla para el core (entre las mordazas).
      const heldOnTip = carried && onTip(api.grip);
      if (heldOnTip) api.heldPiece = { kind: 'box', size: BOX_R };

      // Render por cinta con su propia oclusion. La caja que el brazo lleva (carried) en la punta
      // la pinta el core; aqui van las de cinta (y carried si todavia esta en su sitio de mundo).
      const beltBoxes = (cy) => boxes
        .filter(b => Math.abs(b.y - cy) < 4 && !(b === carried && heldOnTip))
        .sort((a, b) => (a.x * Math.sin(view) + a.y * Math.cos(view)) - (b.x * Math.sin(view) + b.y * Math.cos(view)));

      // Dibuja la superficie de una cinta (lateral lejano, tapa, franjas, lateral cercano).
      function drawBeltSurface(cy, col, ramp) {
        const hw = BELT_HW;
        const x1 = ramp ? RAMP_X1 : BELT_X1;
        const surfZ = (x) => ramp ? beltZB(x) : BELT_Z;
        const xs = ramp ? [BELT_X0, RAMP_X0, RAMP_X1] : [BELT_X0, BELT_X1];

        const cap = [];
        for (let i = 0; i < xs.length - 1; i++) {
          const xa = xs[i], xb = xs[i + 1], za = surfZ(xa), zb = surfZ(xb);
          cap.push([
            { x: xa, y: cy - hw, z: za }, { x: xb, y: cy - hw, z: zb },
            { x: xb, y: cy + hw, z: zb }, { x: xa, y: cy + hw, z: za },
          ]);
        }
        const sideStrip = (y) => {
          const out = [];
          for (let i = 0; i < xs.length - 1; i++) {
            const xa = xs[i], xb = xs[i + 1], za = surfZ(xa), zb = surfZ(xb);
            out.push([{ x: xa, y: y, z: 0 }, { x: xb, y: y, z: 0 }, { x: xb, y: y, z: zb }, { x: xa, y: y, z: za }]);
          }
          return out;
        };
        const farY = (Math.cos(view) > 0) ? cy - hw : cy + hw;
        const nearY = (Math.cos(view) > 0) ? cy + hw : cy - hw;
        // 1) lateral lejano
        for (const q of sideStrip(farY)) api.fillQuad(ctx, q, '#2a2a34', '#1d1d24');
        // 2) tapa / rampa
        for (const q of cap) api.fillQuad(ctx, q, col, '#22222b');
        // 3) franjas animadas (se desplazan con beltT, siguen el perfil de la superficie)
        ctx.save();
        const span = x1 - BELT_X0;
        for (let s = 0; s <= span; s += 22) {
          const xx = BELT_X0 + ((s + beltT) % span);
          const xe = Math.min(xx + 6, x1);
          const za = surfZ(xx) + 0.5, zb = surfZ(xe) + 0.5;
          const q = [
            { x: xx, y: cy - hw, z: za }, { x: xe, y: cy - hw, z: zb },
            { x: xe, y: cy + hw, z: zb }, { x: xx, y: cy + hw, z: za },
          ];
          api.fillQuad(ctx, q, 'rgba(120,124,150,0.55)', null);
        }
        ctx.restore();
        // 4) lateral cercano
        for (const q of sideStrip(nearY)) api.fillQuad(ctx, q, '#33333f', '#1d1d24');
      }

      // Carcasa/CONDUCTO OPACO 3D centrado en (cx, cy): caja solida oscura que tapa las cajas
      // que emergen (entrada) o que entran (salida).
      function drawDuct(cx, cy, topZ) {
        const hw = DUCT_HW, hx = 16, z1 = topZ + 2 * BOX_R + 6;
        const c = (dx, dy, dz) => ({ x: cx + dx, y: cy + dy, z: dz });
        const corners = [[-hx, -hw], [hx, -hw], [hx, hw], [-hx, hw]].map(p => c(p[0], p[1], 0));
        const tops = corners.map(p => ({ x: p.x, y: p.y, z: z1 }));
        const sides = [];
        for (let i = 0; i < 4; i++) {
          const k = (i + 1) % 4;
          const mx = (corners[i].x + corners[k].x) / 2, my = (corners[i].y + corners[k].y) / 2;
          sides.push({ q: [corners[i], corners[k], tops[k], tops[i]], d: mx * Math.sin(view) + my * Math.cos(view), i: i });
        }
        sides.sort((a, b) => a.d - b.d);
        for (const f of sides.slice(2)) {
          const shade = (f.i % 2 === 0) ? '#26262f' : '#1c1c24';
          api.fillQuad(ctx, f.q, shade, '#101015');
        }
        api.fillQuad(ctx, tops, '#33333f', '#1d1d24');   // tapa superior
      }

      // --- CINTA A (entrada, plana): superficie -> cajas -> conducto de entrada opaco encima ---
      drawBeltSurface(A_Y, '#3a3a48', false);
      for (const b of beltBoxes(A_Y)) api.cube(ctx, b, BOX_R, true);
      drawDuct(A_MOUTH, A_Y, BELT_Z);

      // --- CINTA B (salida): superficie plana+rampa -> cajas -> conducto de salida opaco encima ---
      drawBeltSurface(B_Y, '#3a3a48', true);
      for (const b of beltBoxes(B_Y)) api.cube(ctx, b, BOX_R, true);
      drawDuct(B_END, B_Y, BELT_Z + RAMP_H);
    },

    hud() { return 'cajas: ' + boxes.length; },
  };
});
