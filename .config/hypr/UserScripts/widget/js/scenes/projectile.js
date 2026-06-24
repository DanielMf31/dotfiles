// Tiro parabolico con resistencia del aire (arrastre lineal proporcional a v).
// Lanza proyectiles desde abajo-izquierda, dibuja trayectoria predicha y rastro real.
// Se relanzan automaticamente de forma periodica; varios proyectiles conviven en pantalla.
SW.register('Tiro Parabolico', function () {

  const ORIGEN_X = -SW.WORLD * 0.78;
  const ORIGEN_Y =  SW.WORLD * 0.70;
  const G        = 380;    // gravedad (px/s^2) en coordenadas de mundo (Y+ = abajo)
  const MAX_PROJ = 6;      // maximo de proyectiles activos a la vez
  const TRAIL_MAX = 180;   // puntos de rastro por proyectil
  const PRED_STEPS = 280;  // pasos de la trayectoria predicha

  // Paleta Catppuccin
  const COLORS = ['#cba6f7', '#89b4fa', '#94e2d5', '#a6e3a1', '#f9e2af', '#fab387'];

  const params = { angulo: 45, velocidad: 260, resistencia: 0.35 };

  let proyectiles = [];
  let timer = 0;
  let intervalo = 1.8;  // segundos entre lanzamientos

  // Calcula la trayectoria predicha dado estado inicial y parametros actuales
  function calcTrayectoria(x0, y0, vx0, vy0, drag) {
    const puntos = [];
    let x = x0, y = y0, vx = vx0, vy = vy0;
    const dtStep = 0.022;
    for (let i = 0; i < PRED_STEPS; i++) {
      puntos.push({ x, y });
      const v = Math.hypot(vx, vy);
      const ax = -drag * vx;
      const ay = G - drag * vy;
      vx += ax * dtStep;
      vy += ay * dtStep;
      x  += vx * dtStep;
      y  += vy * dtStep;
      // Detener prediccion si baja del suelo o sale del mundo
      if (y > ORIGEN_Y + 10 || x > SW.WORLD * 1.1) break;
    }
    return puntos;
  }

  function lanzar() {
    const ang   = SW.clamp(params.angulo, 10, 80) * Math.PI / 180;
    const vel   = SW.clamp(params.velocidad, 80, 500);
    const drag  = SW.clamp(params.resistencia, 0, 2);
    // En coords de mundo: Y+ es abajo, lanzamos hacia arriba-derecha => vy negativo
    const vx0   =  vel * Math.cos(ang);
    const vy0   = -vel * Math.sin(ang);
    const color = COLORS[proyectiles.length % COLORS.length];
    const pred  = calcTrayectoria(ORIGEN_X, ORIGEN_Y, vx0, vy0, drag);
    proyectiles.push({
      x: ORIGEN_X, y: ORIGEN_Y,
      vx: vx0, vy: vy0,
      trail: [],
      pred,
      color,
      muerto: false,
      age: 0,
    });
    // Limitar numero maximo
    if (proyectiles.length > MAX_PROJ) proyectiles.shift();
  }

  // Lanzamiento inicial
  lanzar();

  return {
    controls: [
      { id: 'angulo',      label: 'Angulo (deg)',     min: 10,  max: 80,   step: 1,   value: 45   },
      { id: 'velocidad',   label: 'Vel. inicial',     min: 80,  max: 500,  step: 5,   value: 260  },
      { id: 'resistencia', label: 'Resistencia aire', min: 0,   max: 2,    step: 0.05, value: 0.35 },
    ],
    params,

    update(dt, speed) {
      const sdt = Math.min(dt * speed, 0.05);
      const drag = SW.clamp(params.resistencia, 0, 2);

      // Temporizador de relanzamiento
      timer += sdt;
      if (timer >= intervalo) {
        timer = 0;
        lanzar();
      }

      for (let p of proyectiles) {
        if (p.muerto) continue;
        p.age += sdt;

        // Fisica: arrastre lineal (ax = -k*vx, ay = g - k*vy)
        const ax = -drag * p.vx;
        const ay = G - drag * p.vy;
        p.vx += ax * sdt;
        p.vy += ay * sdt;
        // Limitar velocidad para evitar NaN a drag muy alto
        const vMax = 1200;
        const vNow = Math.hypot(p.vx, p.vy);
        if (vNow > vMax) { p.vx *= vMax / vNow; p.vy *= vMax / vNow; }

        p.x += p.vx * sdt;
        p.y += p.vy * sdt;

        // Guardar rastro
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > TRAIL_MAX) p.trail.shift();

        // Muere si baja del suelo o sale del mundo horizontalmente
        if (p.y > ORIGEN_Y + 8 || p.x > SW.WORLD * 1.05 || p.x < -SW.WORLD * 1.05) {
          p.muerto = true;
        }
      }

      // Eliminar proyectiles muy antiguos y muertos para no acumular
      proyectiles = proyectiles.filter(p => !p.muerto || p.trail.length > 0);
      // Si todos han muerto y se borro todo, forzar relanzamiento inmediato
      if (proyectiles.length === 0) { lanzar(); timer = 0; }
    },

    draw(ctx) {
      // Linea de suelo
      ctx.save();
      ctx.strokeStyle = 'rgba(108,112,134,0.4)';
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(-SW.WORLD, ORIGEN_Y);
      ctx.lineTo( SW.WORLD, ORIGEN_Y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Punto de origen
      SW.glow(ctx, ORIGEN_X, ORIGEN_Y, 10, 'rgba(249,226,175,0.55)', 'rgba(249,226,175,0)');
      ctx.fillStyle = '#f9e2af';
      ctx.beginPath();
      ctx.arc(ORIGEN_X, ORIGEN_Y, 4, 0, SW.TAU);
      ctx.fill();

      for (let p of proyectiles) {
        // Trayectoria predicha (linea punteada tenue para proyectiles vivos)
        if (!p.muerto && p.pred && p.pred.length > 1) {
          ctx.save();
          ctx.setLineDash([3, 7]);
          ctx.globalAlpha = 0.28;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.pred[0].x, p.pred[0].y);
          for (let i = 1; i < p.pred.length; i++) ctx.lineTo(p.pred[i].x, p.pred[i].y);
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.setLineDash([]);
          ctx.restore();
        }

        // Rastro degradado
        if (p.trail.length > 1) {
          for (let i = 1; i < p.trail.length; i++) {
            const t = i / p.trail.length;
            ctx.globalAlpha = t * 0.75;
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 1 + t * 2.2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(p.trail[i - 1].x, p.trail[i - 1].y);
            ctx.lineTo(p.trail[i].x,     p.trail[i].y);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }

        // Bola del proyectil (solo si vivo)
        if (!p.muerto) {
          const r = 5;
          ctx.save();
          ctx.shadowBlur  = 14;
          ctx.shadowColor = p.color;
          ctx.fillStyle   = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, SW.TAU);
          ctx.fill();
          ctx.restore();
        }
      }
    },
  };
});
