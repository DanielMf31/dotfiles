// Modo SOLDADURA del 'Brazo Robotico': el brazo recorre puntos de soldadura a lo largo del
// borde superior de una carroceria de coche estilizada, emitiendo chispas en cada punto.
SW.RobotModes.register('soldadura', 'Soldadura', function () {

  // ---- Geometria de la carroceria ----
  // Chasis alargado bajo + cabina encima, centrado en (CAR_X, CAR_Y).
  // Coordenadas en mundo; z=0 es el suelo.
  const CAR_X   = 100, CAR_Y = 0;    // centro horizontal del chasis
  const CHASIS_HX = 52, CHASIS_HY = 22, CHASIS_HZ = 10;  // semidimensiones chasis
  const CAB_HX   = 26, CAB_HY  = 19, CAB_HZ = 13;        // semidimensiones cabina
  const CHASIS_Z  = CHASIS_HZ;       // z del centro del chasis (yace en el suelo)
  const CAB_Z     = CHASIS_HZ * 2 + CAB_HZ;              // z del centro de la cabina

  // Colores metalicos gris
  const COL_CHASIS_TOP  = '#8a8a96';
  const COL_CHASIS_SIDE = '#6a6a78';
  const COL_CHASIS_DK   = '#4a4a56';
  const COL_CAB_TOP     = '#9a9aaa';
  const COL_CAB_SIDE    = '#74748a';
  const COL_CAB_DK      = '#525260';

  // ---- Chispas ----
  // Cada chispa: {x,y,z,vx,vy,vz,life,maxLife,col}
  const GRAV      = -180;   // aceleracion z (hacia abajo, unidades/s^2)
  const SPARK_COLS = ['#f9e2af', '#fab387', '#f9e2af', '#fab387', '#f9e2af'];

  // ---- Estado ----
  let sparks      = [];
  let weldPts     = [];   // puntos de soldadura en el mundo
  let weldIdx     = 0;    // indice actual
  let phase       = 'idle';
  let timer       = 0;
  let pauseTimer  = 0;
  let lastN       = -1;

  // Genera los puntos de soldadura distribuidos a lo largo del borde superior del chasis.
  // Los puntos van por el borde superior del chasis (z = CHASIS_HZ*2) y la cabina (z = CAB_Z+CAB_HZ).
  function buildWeldPts(n) {
    lastN = n;
    weldPts = [];
    // Distribuimos n puntos: primero por el borde delantero del chasis (y=-CHASIS_HY),
    // luego por el borde trasero (y=+CHASIS_HY), recorriendo en X.
    // Usamos la cara superior del chasis en distintos X.
    const topZ = CHASIS_HZ * 2;   // z de la cara superior del chasis
    const half  = Math.ceil(n / 2);
    const rest  = n - half;
    // Frente: de x izquierdo a derecho por y = -CHASIS_HY, z = topZ
    for (let i = 0; i < half; i++) {
      const t  = half === 1 ? 0.5 : i / (half - 1);
      const px = (CAR_X - CHASIS_HX) + t * (CHASIS_HX * 2);
      weldPts.push({ x: px, y: CAR_Y - CHASIS_HY, z: topZ });
    }
    // Trasera: de x derecho a izquierdo por y = +CHASIS_HY, z = topZ
    for (let i = 0; i < rest; i++) {
      const t  = rest === 1 ? 0.5 : i / (rest - 1);
      const px = (CAR_X + CHASIS_HX) - t * (CHASIS_HX * 2);
      weldPts.push({ x: px, y: CAR_Y + CHASIS_HY, z: topZ });
    }
    weldIdx = 0;
    sparks  = [];
    phase   = 'idle';
    timer   = 0;
    pauseTimer = 0;
  }

  // Emite un estallido de chispas desde la punta del brazo.
  function emitSparks(tip, count) {
    for (let i = 0; i < count; i++) {
      const ang  = SW.rand(0, SW.TAU);
      const elev = SW.rand(0.2, 1.1);   // angulo de elevacion (radianes)
      const spd  = SW.rand(40, 130);
      const vx   = Math.cos(ang) * Math.cos(elev) * spd;
      const vy   = Math.sin(ang) * Math.cos(elev) * spd;
      const vz   = Math.abs(Math.sin(elev)) * spd + SW.rand(20, 60);
      const life = SW.rand(0.18, 0.55);
      sparks.push({
        x: tip.x, y: tip.y, z: tip.z,
        vx, vy, vz, life, maxLife: life,
        col: SPARK_COLS[Math.floor(SW.rand(0, SPARK_COLS.length - 0.01))],
      });
    }
  }

  // ---- Helpers de render de la carroceria ----
  // Dibuja un solido rectangular con tapa coloreada; ordena laterales por profundidad.
  function drawBox(ctx, api, cx, cy, cz, hx, hy, hz, colTop, colSide, colDk) {
    const view = api.view;
    const c = (dx, dy, dz) => ({ x: cx + dx, y: cy + dy, z: cz + dz });
    const top = [c(-hx,-hy, hz), c(hx,-hy, hz), c(hx, hy, hz), c(-hx, hy, hz)];
    const bot = [c(-hx,-hy,-hz), c(hx,-hy,-hz), c(hx, hy,-hz), c(-hx, hy,-hz)];
    const sides = [];
    for (let i = 0; i < 4; i++) {
      const k  = (i + 1) % 4;
      const mx = (top[i].x + top[k].x) / 2, my = (top[i].y + top[k].y) / 2;
      sides.push({
        q: [bot[i], bot[k], top[k], top[i]],
        d: mx * Math.sin(view) + my * Math.cos(view),
        i: i,
      });
    }
    sides.sort((a, b) => a.d - b.d);
    for (const f of sides.slice(2)) {
      api.fillQuad(ctx, f.q, f.i % 2 === 0 ? colSide : colDk, colDk);
    }
    api.fillQuad(ctx, top, colTop, colSide);
  }

  return {
    controls: [
      { id: 'sld_puntos', label: 'Puntos de soldadura', min: 4, max: 12, step: 1, value: 7 },
    ],

    build() {
      // Build perezoso: params aun no disponibles en instanciacion; se completa en el primer update.
      lastN   = -1;
      sparks  = [];
      weldPts = [];
      weldIdx = 0;
      phase   = 'idle';
      timer   = 0;
      pauseTimer = 0;
    },

    update(dt, speed, api) {
      const n = SW.clamp(Math.round(api.params.sld_puntos), 4, 12);

      // Build perezoso o por cambio de control
      if (lastN < 0 || n !== lastN) buildWeldPts(n);

      // ---- Actualizar chispas ----
      const eff = dt * speed;
      for (const s of sparks) {
        s.x    += s.vx * eff;
        s.y    += s.vy * eff;
        s.z    += s.vz * eff;
        s.vz   += GRAV * eff;
        s.life -= eff;
      }
      sparks = sparks.filter(s => s.life > 0 && s.z >= 0);

      // ---- Pausa entre rondas ----
      if (pauseTimer > 0) {
        pauseTimer -= eff;
        api.moveArm(dt, speed);
        if (pauseTimer <= 0) {
          weldIdx = 0;
          phase   = 'idle';
        }
        return;
      }

      // ---- Maquina de estados ----
      // Ciclo: ir encima -> bajar -> soldar (emitir chispas) -> subir -> siguiente punto
      if (phase === 'idle') {
        const wp = weldPts[weldIdx];
        api.setGoal(api.above(wp));
        phase = 'approach';
      }

      const reached = api.moveArm(dt, speed);

      switch (phase) {

        case 'approach':
          if (reached) {
            api.setGoal(weldPts[weldIdx]);
            phase = 'descend';
          }
          break;

        case 'descend':
          if (reached) {
            // Asentar la cabeza de soldadura (pinza cerrada = cabezal presionado)
            api.setGrip(1);
            phase = 'welding';
            timer = 0;
          }
          break;

        case 'welding':
          timer += eff;
          // Emitir chispas de forma continua mientras suelda
          if (Math.random() < 0.7) emitSparks(api.tip(), SW.clamp(Math.round(SW.rand(2, 6)), 2, 6));
          if (timer > 0.55) {
            // Termino de soldar este punto; subir
            api.setGrip(0);
            api.setGoal(api.above(weldPts[weldIdx]));
            phase = 'lift';
          }
          break;

        case 'lift':
          if (reached) {
            weldIdx++;
            if (weldIdx >= weldPts.length) {
              // Ronda completa; pausa antes de repetir
              pauseTimer = 1.8;
              phase      = 'paused';
            } else {
              phase = 'idle';
            }
          }
          break;

        case 'paused':
          // Gestionado por el bloque pauseTimer arriba
          break;
      }
    },

    draw(ctx, api) {
      const view = api.view;

      // ---- Suelo ----
      api.drawFloor(ctx);

      // ---- Carroceria: chasis (base) ----
      drawBox(
        ctx, api,
        CAR_X, CAR_Y, CHASIS_Z,
        CHASIS_HX, CHASIS_HY, CHASIS_HZ,
        COL_CHASIS_TOP, COL_CHASIS_SIDE, COL_CHASIS_DK
      );

      // ---- Carroceria: cabina (encima del chasis, ligeramente mas estrecha) ----
      drawBox(
        ctx, api,
        CAR_X, CAR_Y, CAB_Z,
        CAB_HX, CAB_HY, CAB_HZ,
        COL_CAB_TOP, COL_CAB_SIDE, COL_CAB_DK
      );

      // ---- Puntos de soldadura: marcas en el chasis ----
      const topZ = CHASIS_HZ * 2;
      for (let i = 0; i < weldPts.length; i++) {
        const wp = weldPts[i];
        const p  = api.proj(wp);
        const done  = i < weldIdx || (i === weldIdx && phase === 'lift') || phase === 'paused';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, SW.TAU);
        ctx.fillStyle = done ? '#f9e2af' : '#555566';
        ctx.fill();
        if (done) {
          // Anillo de soldadura completada
          ctx.strokeStyle = '#fab387';
          ctx.lineWidth   = 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 5, 0, SW.TAU);
          ctx.stroke();
        }
      }

      // ---- Chispas ----
      for (const s of sparks) {
        const alpha = SW.clamp(s.life / s.maxLife, 0, 1);
        const p     = api.proj({ x: s.x, y: s.y, z: s.z });
        ctx.globalAlpha = alpha;
        ctx.fillStyle   = s.col;
        ctx.beginPath();
        ctx.arc(p.x, p.y, SW.rand(0.8, 2.2), 0, SW.TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },

    hud() {
      const n    = lastN > 0 ? lastN : 0;
      const curr = SW.clamp(weldIdx + 1, 1, n);
      return 'soldando ' + curr + '/' + n;
    },
  };
});
