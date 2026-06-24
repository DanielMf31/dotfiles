// Modo PALETIZADO del 'Brazo Robotico': el brazo recoge cajas de un alimentador fijo y las
// apila en capas sobre un pale, formando una rejilla cuadrada (cols x cols). Cuando el pale
// esta lleno hace una pausa para lucir la torre y luego reinicia.
SW.RobotModes.register('paletizado', 'Paletizado', function () {

  // ---- Geometria del escenario ----
  // Pale centrado a (PALE_X, PALE_Y) en el suelo; alimentador al otro lado.
  const PALE_X  = 90,  PALE_Y  = 0;
  const PALE_H  = 10;              // altura del pale (en z)
  const PALE_HX = 40,  PALE_HY = 36, PALE_HZ = PALE_H / 2;  // semidimensiones del pale
  const FEED_X  = -95, FEED_Y  = 0; // posicion del alimentador (centro de la caja en el suelo)
  const FEED_Z_BASE = 0;            // z del suelo en el alimentador

  // ---- Estado ----
  let stacked  = [];   // [{x,y,z}] cajas ya colocadas
  let feedBox  = null; // {x,y,z} caja actual en el alimentador (null si el brazo ya la tiene)
  let carried  = false;// true mientras la caja viaja en la punta
  let nextSlot = 0;    // indice del siguiente hueco libre en el pale (en el array de slots)
  let slots    = [];   // [{x,y,z}] coordenadas del centro de cada hueco de la rejilla
  let pauseTimer = 0;  // segundos de pausa al llenarse el pale (0 = no en pausa)
  let phase    = 'idle';
  let timer    = 0;
  let lastCols = -1, lastCaps = -1; // para detectar cambio de controles

  // ---- Helpers de layout ----
  function buildSlots(cols, caps) {
    const STEP = 2 * 11 + 4; // separacion centro-a-centro (2*BOX_R + 4)
    const out = [];
    for (let cap = 0; cap < caps; cap++) {
      for (let fi = 0; fi < cols; fi++) {
        for (let ci = 0; ci < cols; ci++) {
          out.push({
            x: PALE_X + (ci - (cols - 1) / 2) * STEP,
            y: PALE_Y + (fi - (cols - 1) / 2) * STEP,
            // z: base del pale + capa * diametro de caja + radio para centrar
            z: PALE_H + cap * (2 * 11) + 11,
          });
        }
      }
    }
    return out;
  }

  // Punto del centro de la caja en el alimentador (centro geometrico incluyendo radio)
  function feedPoint() {
    return { x: FEED_X, y: FEED_Y, z: FEED_Z_BASE + 11 };
  }

  // Reinicia el ciclo completo
  function reset(cols, caps) {
    stacked    = [];
    nextSlot   = 0;
    slots      = buildSlots(cols, caps);
    feedBox    = feedPoint();
    carried    = false;
    phase      = 'idle';
    timer      = 0;
    pauseTimer = 0;
    lastCols   = cols;
    lastCaps   = caps;
  }

  // Genera la siguiente caja en el alimentador (llamada tras recoger la anterior)
  function spawnFeed() {
    feedBox = feedPoint();
  }

  // ---- Estados en que la caja viaja en la punta ----
  const GRIP_LATCH = 0.55;
  function onTip(grip) {
    return (
      phase === 'liftBox'   ||
      phase === 'aboveDrop' ||
      phase === 'atDrop'    ||
      phase === 'opening'   ||
      (phase === 'closing' && grip > GRIP_LATCH)
    );
  }

  return {
    controls: [
      { id: 'pal_columnas', label: 'Columnas pale', min: 2, max: 3, step: 1, value: 2 },
      { id: 'pal_capas',    label: 'Capas',         min: 1, max: 4, step: 1, value: 3 },
    ],

    build() {
      // Diferimos al primer update si aun no tenemos params (instanciacion inicial)
      lastCols = -1; lastCaps = -1;
      stacked = []; slots = []; feedBox = null; carried = false;
      nextSlot = 0; phase = 'idle'; timer = 0; pauseTimer = 0;
    },

    update(dt, speed, api) {
      const cols = SW.clamp(Math.round(api.params.pal_columnas), 2, 3);
      const caps = SW.clamp(Math.round(api.params.pal_capas),    1, 4);

      // Build perezoso o por cambio de controles
      if (lastCols < 0 || cols !== lastCols || caps !== lastCaps) {
        reset(cols, caps);
      }

      const total = slots.length; // cols * cols * caps

      // ---- Pausa al llenar el pale ----
      if (pauseTimer > 0) {
        pauseTimer -= dt * speed;
        api.moveArm(dt, speed); // mantiene el brazo quieto
        if (pauseTimer <= 0) reset(cols, caps);
        return;
      }

      // ---- Maquina de estados pick-and-place ----
      if (phase === 'idle') {
        if (feedBox && nextSlot < total) {
          // Ir por encima del alimentador
          api.setGoal(api.above(feedBox));
          phase = 'aboveFeed';
        }
      }

      const reached = api.moveArm(dt, speed);

      switch (phase) {

        case 'aboveFeed':
          if (reached) { api.setGoal(feedBox); phase = 'atFeed'; }
          break;

        case 'atFeed':
          if (reached) { api.setGrip(1); phase = 'closing'; timer = 0; }
          break;

        case 'closing':
          timer += dt * speed;
          if (api.grip > 0.9 && timer > 0.25) {
            // Pieza agarrada; hacer nacer la siguiente caja en el alimentador para el proximo ciclo
            feedBox = null;
            carried = true;
            api.setGoal(api.above(feedPoint()));
            phase = 'liftBox';
          }
          break;

        case 'liftBox':
          if (reached) {
            api.setGoal(api.above(slots[nextSlot]));
            phase = 'aboveDrop';
          }
          break;

        case 'aboveDrop': {
          if (reached) {
            const s = slots[nextSlot];
            api.setGoal({ x: s.x, y: s.y, z: s.z + 1 }); // bajar hasta apoyar
            phase = 'atDrop';
          }
          break;
        }

        case 'atDrop':
          if (reached) { api.setGrip(0); phase = 'opening'; timer = 0; }
          break;

        case 'opening':
          timer += dt * speed;
          if (api.grip < 0.1 && timer > 0.25) {
            // Pieza depositada
            stacked.push({ x: slots[nextSlot].x, y: slots[nextSlot].y, z: slots[nextSlot].z });
            nextSlot++;
            carried = false;
            api.setGoal(api.above(slots[nextSlot - 1]));
            phase = 'retreat';
          }
          break;

        case 'retreat':
          if (reached) {
            if (nextSlot >= total) {
              // Pale lleno: pausa y reinicio
              pauseTimer = 2.5;
              phase = 'paused';
            } else {
              // Generar siguiente caja en el alimentador
              spawnFeed();
              phase = 'idle';
            }
          }
          break;

        case 'paused':
          // El bloque pauseTimer al inicio del update lo gestiona todo
          break;
      }

      // Marcar pieza en punta para que el core la dibuje entre las mordazas
      if (carried && onTip(api.grip)) {
        api.heldPiece = { kind: 'box', size: api.BOX_R };
      }
    },

    draw(ctx, api) {
      const cols = SW.clamp(Math.round(api.params.pal_columnas), 2, 3);
      const view = api.view;

      // ---- Pale (plataforma baja, tono madera) ----
      // Se dibuja como un cubo ancho y bajo centrado en (PALE_X, PALE_Y, PALE_HZ)
      (function () {
        const P  = { x: PALE_X, y: PALE_Y, z: PALE_HZ };
        const hx = PALE_HX, hy = PALE_HY, hz = PALE_HZ;
        const c = (dx, dy, dz) => ({ x: P.x + dx, y: P.y + dy, z: P.z + dz });
        const top = [c(-hx, -hy, hz), c(hx, -hy, hz), c(hx, hy, hz), c(-hx, hy, hz)];
        const bot = [c(-hx, -hy, -hz), c(hx, -hy, -hz), c(hx, hy, -hz), c(-hx, hy, -hz)];
        const sides = [];
        for (let i = 0; i < 4; i++) {
          const k = (i + 1) % 4;
          const mx = (top[i].x + top[k].x) / 2, my = (top[i].y + top[k].y) / 2;
          sides.push({
            q: [bot[i], bot[k], top[k], top[i]],
            d: mx * Math.sin(view) + my * Math.cos(view),
            i: i,
          });
        }
        sides.sort((a, b) => a.d - b.d);
        const SIDE_DARK = '#7a5a2e', SIDE_DK2 = '#5e4221';
        for (const f of sides.slice(2)) {
          api.fillQuad(ctx, f.q, f.i % 2 === 0 ? SIDE_DARK : SIDE_DK2, '#3c2810');
        }
        api.fillQuad(ctx, top, '#b5894e', '#c99a5a'); // tapa madera
      })();

      // ---- Alimentador: pedestal simple (un cubo pequeno oscuro en el suelo) ----
      (function () {
        const fp = feedPoint();
        const P = { x: fp.x, y: fp.y, z: 8 }; // centro del bloque pedestal
        api.cube(ctx, P, 14, false, '#3a3a48');
      })();

      // ---- Cajas ya apiladas en el pale ----
      // Ordenadas por profundidad para oclusion correcta
      const sorted = stacked.slice().sort(function (a, b) {
        return (a.x * Math.sin(view) + a.y * Math.cos(view)) -
               (b.x * Math.sin(view) + b.y * Math.cos(view));
      });
      for (const b of sorted) {
        api.cube(ctx, b, 11, false); // naranja industrial por defecto
      }

      // ---- Caja en el alimentador (si existe y no esta siendo transportada) ----
      if (feedBox) {
        api.cube(ctx, feedBox, 11, true);
      }

      // ---- Caja agarrada viajando en la punta ----
      // La asignacion de api.heldPiece se hace en update(); aqui reforzamos el frame de draw
      // (puede llamarse de forma independiente) para que nunca falte un frame.
      if (carried && onTip(api.grip)) {
        api.heldPiece = { kind: 'box', size: api.BOX_R };
      }
    },

    hud() {
      const total = lastCols > 0 && lastCaps > 0 ? lastCols * lastCols * lastCaps : 0;
      return 'cajas: ' + stacked.length + ' / ' + total;
    },
  };
});
