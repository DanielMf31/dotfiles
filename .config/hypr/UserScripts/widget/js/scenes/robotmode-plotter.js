// Modo PLOTTER del 'Brazo Robotico': el brazo sostiene un rotulador (pinza cerrada) y dibuja
// figuras geometricas sobre una mesa. Control 'plot_figura': 3..12 = poligono regular de N lados,
// 13 = simbolo Pi. La figura se traza completa, se hace pausa ~2s, se borra y se repite.
// El trazo acumulado se pinta como polilinea proyectada en cian (#94e2d5).
SW.RobotModes.register('plotter', 'Plotter', function () {

  // ---- zona de dibujo (plano z=mesa) ----
  // Mesa centrada a CY~105 del origen. Radio max de figura ~58.
  // Verificacion de alcance: muneca = punta + L3(44) en z => z_muneca = MESA_Z + 44 = 52.
  // dist((0,0,60), muneca): r_horiz = hypot(CX, CY+58) ~ 163 < REACH=226 y > 18. OK.
  const MESA_Z = 8;   // z de la punta al dibujar (pen-down)
  const LIFT_Z = 62;  // z para pen-up entre desplazamientos
  const CX = 0;       // centro de la zona en X
  const CY = 100;     // centro de la zona en Y (delante del brazo)

  // convierte un punto 2D relativo al centro de la zona a coordenadas de mundo 3D.
  function toWorld(p2, z) {
    return { x: CX + p2.x, y: CY + p2.y, z: z };
  }

  // ---- generadores de figuras ----

  // Poligono regular de N lados, cerrado (el ultimo punto == el primero).
  function genPoligono(n) {
    const R = 58;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const ang = (i / n) * SW.TAU - Math.PI / 2;
      pts.push({ x: Math.cos(ang) * R, y: Math.sin(ang) * R });
    }
    return [pts]; // un unico trazo cerrado
  }

  // Simbolo Pi (letra griega): 3 trazos separados (pen-up entre ellos).
  // Escala ~50 unidades de alto. Coordenadas relativas al centro.
  function genPi() {
    const W = 54, H = 46, BAR_Y = -H / 2;
    // trazo 1: barra horizontal superior completa
    const barra = [
      { x: -W / 2, y: BAR_Y },
      { x:  W / 2, y: BAR_Y },
    ];
    // trazo 2: pata izquierda (desde barra hacia abajo, con pie curvado a la derecha)
    const pataIzq = [];
    const pasos = 18;
    for (let i = 0; i <= pasos; i++) {
      const t = i / pasos;
      // baja recta y al llegar al 80% curva el pie hacia la derecha
      const y = BAR_Y + t * H;
      let x = -W / 2 + W * 0.22;
      if (t > 0.8) {
        const u = (t - 0.8) / 0.2;
        x += u * W * 0.08; // pequeno pie
      }
      pataIzq.push({ x: x, y: y });
    }
    // trazo 3: pata derecha (simetrica, pie a la izquierda)
    const pataDer = [];
    for (let i = 0; i <= pasos; i++) {
      const t = i / pasos;
      const y = BAR_Y + t * H;
      let x = W / 2 - W * 0.22;
      if (t > 0.8) {
        const u = (t - 0.8) / 0.2;
        x -= u * W * 0.08;
      }
      pataDer.push({ x: x, y: y });
    }
    return [barra, pataIzq, pataDer];
  }

  // Devuelve los trazos para el valor de control dado (3..13).
  function genFigura(val) {
    const n = SW.clamp(Math.round(val), 3, 13);
    if (n === 13) return genPi();
    return genPoligono(n);
  }

  // ---- estado del plotter ----
  let trazos = [];       // lista de trazos de la figura activa
  let trazoCur = 0;      // indice del trazo actual
  let puntoCur = 0;      // indice del punto objetivo dentro del trazo actual
  let traceAcum = [];    // puntos 3D del trazo en curso (para la polilinea en vivo)
  let traceTotal = [];   // trazos ya terminados (cada uno es un array de puntos 3D)
  let penDown = false;   // true cuando la punta esta dibujando en la mesa
  let pauseTimer = 0;    // temporizador de pausa al terminar la figura
  let phase = 'idle';
  let lastFigVal = -1;   // valor previo del control para detectar cambio
  let figuraVal = 5;     // valor actual del control (espejo local)

  // Inicializa (o reinicia) la figura para el valor de control dado.
  function initFigura(val) {
    figuraVal = SW.clamp(Math.round(val), 3, 13);
    lastFigVal = figuraVal;
    trazos = genFigura(figuraVal);
    trazoCur = 0;
    puntoCur = 0;
    traceAcum = [];
    traceTotal = [];
    penDown = false;
    pauseTimer = 0;
    phase = 'penup_move'; // ir al inicio del primer trazo con pen-up
  }

  // Pasa al siguiente trazo o entra en pausa si todos estan terminados.
  function siguienteTrazo() {
    // Guardar trazo acumulado
    if (traceAcum.length > 1) traceTotal.push(traceAcum.slice());
    traceAcum = [];
    penDown = false;
    trazoCur++;
    puntoCur = 0;
    if (trazoCur >= trazos.length) {
      phase = 'pausa';
      pauseTimer = 0;
    } else {
      phase = 'penup_move';
    }
  }

  return {
    controls: [
      { id: 'plot_figura', label: 'Lados (13=Pi)', min: 3, max: 13, step: 1, value: 5 },
      { id: 'plot_vel',    label: 'Velocidad trazo', min: 10, max: 120, step: 1, value: 40 },
    ],

    build() {
      // Diferimos la inicializacion real al primer update (params aun no disponibles en build).
      lastFigVal = -1;
      trazos = []; trazoCur = 0; puntoCur = 0;
      traceAcum = []; traceTotal = [];
      penDown = false; pauseTimer = 0;
      phase = 'idle';
    },

    update(dt, speed, api) {
      // La pinza siempre cerrada (sostiene el rotulador).
      api.setGrip(1);

      const figVal = SW.clamp(Math.round(api.params.plot_figura), 3, 13);
      const vel    = SW.clamp(api.params.plot_vel, 10, 120);

      // Detectar cambio de figura por el control o primer arranque.
      if (phase === 'idle' || figVal !== lastFigVal) {
        initFigura(figVal);
        return;
      }

      // Maquina de estados
      switch (phase) {

        case 'penup_move': {
          // Desplazamiento en pen-up: primero sube, luego va al inicio del trazo actual.
          const trazo = trazos[trazoCur];
          const destUp = toWorld(trazo[0], LIFT_Z);
          api.setGoal(destUp);
          const ok = api.moveArm(dt, vel);
          if (ok) { puntoCur = 0; traceAcum = []; phase = 'pendown'; }
          break;
        }

        case 'pendown': {
          // Baja la punta al plano de la mesa en el primer punto del trazo.
          const trazo = trazos[trazoCur];
          const destDown = toWorld(trazo[0], MESA_Z);
          api.setGoal(destDown);
          const ok = api.moveArm(dt, vel);
          // Acumula desde el momento en que empieza a bajar para no perder trazo.
          const tip0 = api.tip();
          traceAcum.push({ x: tip0.x, y: tip0.y, z: tip0.z });
          if (ok) {
            penDown = true;
            puntoCur = 1; // punto 0 ya alcanzado; el siguiente objetivo es el punto 1
            phase = 'drawing';
          }
          break;
        }

        case 'drawing': {
          // Traza punto a punto del trazo actual, recorriendo TODOS los puntos.
          const trazo = trazos[trazoCur];
          // Acumula la posicion actual de la punta en cada frame.
          const tip = api.tip();
          traceAcum.push({ x: tip.x, y: tip.y, z: tip.z });

          if (puntoCur >= trazo.length) {
            // Todos los puntos del trazo recorridos: trazo completado.
            siguienteTrazo();
            break;
          }

          const destPt = toWorld(trazo[puntoCur], MESA_Z);
          api.setGoal(destPt);
          const ok = api.moveArm(dt, vel);
          if (ok) { puntoCur++; }
          break;
        }

        case 'pausa': {
          // Sube al centro y espera ~2 segundos de tiempo simulado.
          const centroUp = toWorld({ x: 0, y: 0 }, LIFT_Z);
          api.setGoal(centroUp);
          api.moveArm(dt, vel);
          pauseTimer += dt * speed;
          if (pauseTimer > 2.0) {
            // Borra y repite la misma figura (el control no ha cambiado).
            initFigura(figuraVal);
          }
          break;
        }
      }
    },

    draw(ctx, api) {
      // ---- Mesa de dibujo (quad tenue) ----
      const MX = 70, MY = 64;
      const mZ = MESA_Z - 1;
      const esquinas = [
        toWorld({ x: -MX, y: -MY }, mZ),
        toWorld({ x:  MX, y: -MY }, mZ),
        toWorld({ x:  MX, y:  MY }, mZ),
        toWorld({ x: -MX, y:  MY }, mZ),
      ];
      api.fillQuad(ctx, esquinas, 'rgba(203,214,245,0.07)', 'rgba(203,214,245,0.22)');

      // ---- Trazos ya terminados ----
      ctx.save();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#94e2d5';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const seg of traceTotal) {
        if (seg.length < 2) continue;
        ctx.beginPath();
        const p0 = api.proj(seg[0]);
        ctx.moveTo(p0.x, p0.y);
        for (let i = 1; i < seg.length; i++) {
          const p = api.proj(seg[i]);
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }

      // ---- Trazo en curso (acumulado este trazo) ----
      if ((penDown || phase === 'pendown') && traceAcum.length > 1) {
        ctx.beginPath();
        const p0 = api.proj(traceAcum[0]);
        ctx.moveTo(p0.x, p0.y);
        for (let i = 1; i < traceAcum.length; i++) {
          const p = api.proj(traceAcum[i]);
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    },

    hud() {
      if (figuraVal === 13) return 'Pi';
      return 'Poligono de ' + figuraVal + ' lados';
    },
  };
});
