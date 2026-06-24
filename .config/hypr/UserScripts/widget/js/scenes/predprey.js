// Lotka-Volterra: simula presas (x) y depredadores (y) con integracion RK4.
// Muestra dos vistas simultaneas:
//   - Mitad izquierda: curvas de poblacion vs tiempo (scroll horizontal)
//   - Mitad derecha:   plano de fases (x,y) con orbita reciente
// Presa en verde (#a6e3a1), depredador en rosa/rojo (#f38ba8).
SW.register('Depredador-Presa', function () {

  // --- Parametros biologicos (escala tipica: poblaciones en [0,5]) ---
  // dx/dt =  a*x - b*x*y   (crecimiento presa - caza)
  // dy/dt = -c*y + d*x*y   (muerte depredador + alimentacion)
  const A_BASE = 0.8;   // tasa reproduccion presa (sobreescrita por control)
  const C      = 0.6;   // tasa mortalidad depredador (fija, biologicamente razonable)
  const D      = 0.3;   // eficiencia de conversion presa->depredador (fija)

  const params = {
    caza:        0.4,   // tasa de caza b en [0.1, 1.5]
    reproduccion: 0.8,  // tasa de reproduccion presa a en [0.2, 2.0]
  };

  // Numero de sub-pasos RK4 por frame
  const PASOS = 6;

  // Capacidad del historial de poblaciones (puntos de tiempo)
  const MAX_HIST = 600;

  // Longitud maxima de la orbita en el plano de fases
  const MAX_FASE = 500;

  // Factor de escala: mapeo poblacion [0, PMAX] -> coordenadas de mundo
  const PMAX   = 6.0;    // poblacion maxima esperada
  const WORLD  = 320;    // SW.WORLD
  const MITAD  = WORLD * 0.46; // semianchura de cada panel (con margen entre ellos)

  // Condicion inicial estable aproximada para a=0.8, b=0.4, c=0.6, d=0.3
  // equilibrio: x*=c/d=2, y*=a/b=2
  let px, py;   // poblaciones actuales
  let t;        // tiempo simulado
  let hist;     // array de {t, x, y}
  let fase;     // array de {x, y} para plano de fases

  function reiniciar() {
    px   = SW.rand(1.5, 2.5);
    py   = SW.rand(1.0, 2.0);
    t    = 0;
    hist = [];
    fase = [];
  }

  reiniciar();

  // --- Derivadas Lotka-Volterra ---
  function deriv(x, y, a, b) {
    return {
      dx:  a * x - b * x * y,
      dy: -C * y + D * x * y,
    };
  }

  // --- Un paso RK4 ---
  function rk4(x, y, h, a, b) {
    const k1 = deriv(x,             y,             a, b);
    const k2 = deriv(x + h*k1.dx/2, y + h*k1.dy/2, a, b);
    const k3 = deriv(x + h*k2.dx/2, y + h*k2.dy/2, a, b);
    const k4 = deriv(x + h*k3.dx,   y + h*k3.dy,   a, b);
    return {
      nx: x + h * (k1.dx + 2*k2.dx + 2*k3.dx + k4.dx) / 6,
      ny: y + h * (k1.dy + 2*k2.dy + 2*k3.dy + k4.dy) / 6,
    };
  }

  // --- Mapeo poblacion -> coordenada de mundo para cada panel ---
  // Panel izquierdo de curvas: x en [-WORLD/2, 0], y en [-WORLD/2, WORLD/2]
  // Panel derecho de fase:     x en [0, WORLD/2],  y en [-WORLD/2, WORLD/2]

  const MARGEN_X = 14;
  const MARGEN_Y = 20;
  const PANEL_W  = WORLD / 2 - MARGEN_X * 2;  // anchura util de cada panel
  const PANEL_H  = WORLD - MARGEN_Y * 2;       // altura util

  // Convierte tiempo y poblacion a coordenada del panel izquierdo (curvas).
  // tMin es el tiempo mas antiguo visible (cola del historial).
  function curvaCoord(tVal, tMin, tMax, pobVal) {
    const tRango = tMax - tMin || 1;
    const cx = -WORLD / 2 + MARGEN_X + ((tVal - tMin) / tRango) * PANEL_W;
    const cy =  WORLD / 2 - MARGEN_Y - (SW.clamp(pobVal, 0, PMAX) / PMAX) * PANEL_H;
    return { cx, cy };
  }

  // Convierte (x, y) de poblacion a coordenada del plano de fases (panel derecho).
  function faseCoord(xPob, yPob) {
    const fx = MARGEN_X + (SW.clamp(xPob, 0, PMAX) / PMAX) * PANEL_W;
    const fy =  WORLD / 2 - MARGEN_Y - (SW.clamp(yPob, 0, PMAX) / PMAX) * PANEL_H;
    return { fx, fy };
  }

  // Dibuja ejes y etiquetas de texto pequeno
  function dibujarEjes(ctx) {
    ctx.strokeStyle = 'rgba(108,112,134,0.5)';
    ctx.lineWidth   = 0.7;
    ctx.setLineDash([3, 4]);

    // Lineas horizontales de referencia (25%, 50%, 75% de PMAX)
    for (let frac = 0.25; frac < 1.0; frac += 0.25) {
      const yRef = WORLD / 2 - MARGEN_Y - frac * PANEL_H;
      // Panel izquierdo
      ctx.beginPath();
      ctx.moveTo(-WORLD / 2 + MARGEN_X, yRef);
      ctx.lineTo(-MARGEN_X,             yRef);
      ctx.stroke();
      // Panel derecho
      ctx.beginPath();
      ctx.moveTo(MARGEN_X, yRef);
      ctx.lineTo(MARGEN_X + PANEL_W, yRef);
      ctx.stroke();
    }

    ctx.setLineDash([]);

    // Ejes base de cada panel
    ctx.strokeStyle = 'rgba(108,112,134,0.8)';
    ctx.lineWidth   = 1.0;

    // Eje X panel curvas
    const yBase = WORLD / 2 - MARGEN_Y;
    ctx.beginPath();
    ctx.moveTo(-WORLD / 2 + MARGEN_X, yBase);
    ctx.lineTo(-MARGEN_X,             yBase);
    ctx.stroke();

    // Eje Y panel curvas
    ctx.beginPath();
    ctx.moveTo(-WORLD / 2 + MARGEN_X, yBase);
    ctx.lineTo(-WORLD / 2 + MARGEN_X, yBase - PANEL_H);
    ctx.stroke();

    // Eje X panel fases
    ctx.beginPath();
    ctx.moveTo(MARGEN_X,             yBase);
    ctx.lineTo(MARGEN_X + PANEL_W,   yBase);
    ctx.stroke();

    // Eje Y panel fases
    ctx.beginPath();
    ctx.moveTo(MARGEN_X, yBase);
    ctx.lineTo(MARGEN_X, yBase - PANEL_H);
    ctx.stroke();

    // Etiquetas de panel
    ctx.fillStyle = 'rgba(205,214,244,0.55)';
    ctx.font      = '9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Poblacion vs Tiempo', -WORLD / 2 + MARGEN_X + PANEL_W / 2, -WORLD / 2 + 6);
    ctx.fillText('Plano de Fases',       MARGEN_X + PANEL_W / 2,              -WORLD / 2 + 6);

    // Etiquetas de ejes del plano de fases
    ctx.font      = '8px monospace';
    ctx.fillStyle = '#a6e3a1';
    ctx.textAlign = 'center';
    ctx.fillText('Presas ->', MARGEN_X + PANEL_W / 2, yBase + 11);
    ctx.save();
    ctx.translate(MARGEN_X - 9, yBase - PANEL_H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#f38ba8';
    ctx.fillText('Depredadores ->', 0, 0);
    ctx.restore();
  }

  // Linea suavizada a partir de un array de puntos {px, py}
  function trazarLinea(ctx, puntos, color, grosor, alpha) {
    if (puntos.length < 2) return;
    ctx.strokeStyle   = color;
    ctx.lineWidth     = grosor;
    ctx.globalAlpha   = alpha;
    ctx.lineCap       = 'round';
    ctx.lineJoin      = 'round';
    ctx.beginPath();
    ctx.moveTo(puntos[0].px, puntos[0].py);
    for (let i = 1; i < puntos.length; i++) {
      ctx.lineTo(puntos[i].px, puntos[i].py);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  return {
    controls: [
      {
        id:    'reproduccion',
        label: 'Reproduccion presa',
        min:   0.2,
        max:   2.0,
        step:  0.05,
        value: 0.8,
      },
      {
        id:    'caza',
        label: 'Tasa de caza',
        min:   0.05,
        max:   1.5,
        step:  0.05,
        value: 0.4,
      },
    ],
    params,

    update(dt, speed) {
      const a = SW.clamp(params.reproduccion, 0.01, 5.0);
      const b = SW.clamp(params.caza,         0.01, 5.0);

      const dtTotal = dt * speed;
      const h       = dtTotal / PASOS;

      // Guardia principal: paso invalido -> reinicio
      if (!isFinite(h) || Math.abs(h) > 1.0) {
        reiniciar();
        return;
      }

      for (let i = 0; i < PASOS; i++) {
        const res = rk4(px, py, h, a, b);

        // Guardia de explosion o NaN
        if (!isFinite(res.nx) || !isFinite(res.ny) ||
            res.nx > 200 || res.ny > 200 || res.nx < 0 || res.ny < 0) {
          reiniciar();
          return;
        }

        px  = res.nx;
        py  = res.ny;
        t  += h;
      }

      // Muestrear historial solo cada cierto intervalo para no saturar
      const ultimo = hist[hist.length - 1];
      if (!ultimo || (t - ultimo.t) > 0.05) {
        hist.push({ t, x: px, y: py });
        if (hist.length > MAX_HIST) hist.shift();
      }

      fase.push({ x: px, y: py });
      if (fase.length > MAX_FASE) fase.shift();
    },

    draw(ctx) {
      const n = hist.length;
      if (n < 2) return;

      const tMin = hist[0].t;
      const tMax = hist[n - 1].t;

      dibujarEjes(ctx);

      // --- Panel izquierdo: curvas presa y depredador vs tiempo ---
      const ptsPresa = new Array(n);
      const ptsDep   = new Array(n);
      for (let i = 0; i < n; i++) {
        const { cx: cpx, cy: cpy } = curvaCoord(hist[i].t, tMin, tMax, hist[i].x);
        const { cx: cdx, cy: cdy } = curvaCoord(hist[i].t, tMin, tMax, hist[i].y);
        ptsPresa[i] = { px: cpx, py: cpy };
        ptsDep[i]   = { px: cdx, py: cdy };
      }

      trazarLinea(ctx, ptsPresa, '#a6e3a1', 1.6, 0.85);
      trazarLinea(ctx, ptsDep,   '#f38ba8', 1.6, 0.85);

      // Punto actual en curvas
      const ult = hist[n - 1];
      const { cx: uxP, cy: uyP } = curvaCoord(ult.t, tMin, tMax, ult.x);
      const { cx: uxD, cy: uyD } = curvaCoord(ult.t, tMin, tMax, ult.y);

      SW.glow(ctx, uxP, uyP, 7, '#a6e3a1', 'rgba(0,0,0,0)');
      ctx.fillStyle = '#a6e3a1';
      ctx.beginPath();
      ctx.arc(uxP, uyP, 3, 0, SW.TAU);
      ctx.fill();

      SW.glow(ctx, uxD, uyD, 7, '#f38ba8', 'rgba(0,0,0,0)');
      ctx.fillStyle = '#f38ba8';
      ctx.beginPath();
      ctx.arc(uxD, uyD, 3, 0, SW.TAU);
      ctx.fill();

      // Leyenda compacta (panel izquierdo, esquina superior)
      ctx.font      = '8px monospace';
      ctx.textAlign = 'left';
      const lx = -WORLD / 2 + MARGEN_X + 4;
      const lyBase = -WORLD / 2 + 16;

      ctx.fillStyle   = '#a6e3a1';
      ctx.fillRect(lx, lyBase,      7, 7);
      ctx.fillStyle   = '#cdd6f4';
      ctx.fillText(' Presa', lx + 9, lyBase + 7);

      ctx.fillStyle   = '#f38ba8';
      ctx.fillRect(lx, lyBase + 11, 7, 7);
      ctx.fillStyle   = '#cdd6f4';
      ctx.fillText(' Depredador', lx + 9, lyBase + 18);

      // --- Panel derecho: plano de fases ---
      const nF   = fase.length;
      if (nF >= 2) {
        // Orbita con fade: mas brillante al final
        ctx.lineCap   = 'round';
        ctx.lineJoin  = 'round';

        for (let i = 1; i < nF; i++) {
          const t0   = i / nF;
          const alpha = t0 * t0 * 0.9;
          // Mezcla verde->rosa segun tiempo
          const r = Math.round(166 + (243 - 166) * t0);
          const g = Math.round(227 + (139 - 227) * t0);
          const b = Math.round(161 + (168 - 161) * t0);
          const { fx: ax, fy: ay } = faseCoord(fase[i - 1].x, fase[i - 1].y);
          const { fx: bx, fy: by } = faseCoord(fase[i].x,     fase[i].y);
          ctx.strokeStyle  = 'rgb(' + r + ',' + g + ',' + b + ')';
          ctx.lineWidth    = 1.2;
          ctx.globalAlpha  = alpha;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // Punto actual en plano de fases
        const { fx: cfx, fy: cfy } = faseCoord(px, py);
        SW.glow(ctx, cfx, cfy, 9, '#f9e2af', 'rgba(0,0,0,0)');
        ctx.fillStyle = '#f9e2af';
        ctx.beginPath();
        ctx.arc(cfx, cfy, 3.5, 0, SW.TAU);
        ctx.fill();
      }

      // Valores numericos actuales (esquina inferior central)
      ctx.font      = '8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#a6e3a1';
      ctx.globalAlpha = 0.8;
      ctx.fillText('P:' + px.toFixed(2), -WORLD / 2 + MARGEN_X + PANEL_W / 2, WORLD / 2 - 5);
      ctx.fillStyle = '#f38ba8';
      ctx.fillText('D:' + py.toFixed(2), MARGEN_X + PANEL_W / 2, WORLD / 2 - 5);
      ctx.globalAlpha = 1;
    },
  };
});
