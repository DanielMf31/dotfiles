SW.register('Quadtree', function () {

  // Parametros del usuario
  const params = {
    numPuntos: 120,
    capacidad: 4,
  };

  const W = 320; // radio del mundo
  const LADO = W * 2; // lado total de la caja raiz

  // Colores Catppuccin
  const COL_BORDE   = '#6c7086'; // gris para los cuadros del arbol
  const COL_BORDE_H = '#cba6f7'; // morado para celdas con muchos puntos
  const COL_PUNTO   = '#89b4fa'; // azul para los puntos
  const COL_GLOW    = '#94e2d5'; // cian para el brillo

  // --- Estado de la simulacion ---
  let puntos = [];

  function crearPuntos(n) {
    puntos = [];
    for (let i = 0; i < n; i++) {
      puntos.push({
        x:  SW.rand(-W + 10, W - 10),
        y:  SW.rand(-W + 10, W - 10),
        vx: SW.rand(-60, 60),
        vy: SW.rand(-60, 60),
      });
    }
  }

  crearPuntos(params.numPuntos);

  // --- Quadtree ---
  // Cada nodo: { x, y, w, h, puntos[], hijos[] }
  // x,y = centro; w,h = semiancho/semialto

  function qtNodo(cx, cy, hw, hh) {
    return { cx, cy, hw, hh, pts: [], hijos: null };
  }

  function qtInsertar(nodo, p, cap) {
    // Comprobar si el punto cabe en este nodo
    if (p.x < nodo.cx - nodo.hw || p.x > nodo.cx + nodo.hw ||
        p.y < nodo.cy - nodo.hh || p.y > nodo.cy + nodo.hh) {
      return false;
    }
    if (nodo.hijos === null) {
      nodo.pts.push(p);
      if (nodo.pts.length > cap && nodo.hw > 4) {
        qtSubdividir(nodo, cap);
      }
      return true;
    }
    for (let i = 0; i < 4; i++) {
      if (qtInsertar(nodo.hijos[i], p, cap)) return true;
    }
    // Fallback: guardarlo aqui si no cabe en hijo (borde exacto)
    nodo.pts.push(p);
    return true;
  }

  function qtSubdividir(nodo, cap) {
    const hw2 = nodo.hw / 2;
    const hh2 = nodo.hh / 2;
    nodo.hijos = [
      qtNodo(nodo.cx - hw2, nodo.cy - hh2, hw2, hh2), // NO
      qtNodo(nodo.cx + hw2, nodo.cy - hh2, hw2, hh2), // NE
      qtNodo(nodo.cx - hw2, nodo.cy + hh2, hw2, hh2), // SO
      qtNodo(nodo.cx + hw2, nodo.cy + hh2, hw2, hh2), // SE
    ];
    // Redistribuir puntos a hijos
    const sobrantes = [];
    for (let i = 0; i < nodo.pts.length; i++) {
      let metido = false;
      for (let j = 0; j < 4; j++) {
        if (qtInsertar(nodo.hijos[j], nodo.pts[i], cap)) {
          metido = true;
          break;
        }
      }
      if (!metido) sobrantes.push(nodo.pts[i]);
    }
    nodo.pts = sobrantes;
  }

  function construirArbol(pts, cap) {
    const raiz = qtNodo(0, 0, W, W);
    for (let i = 0; i < pts.length; i++) {
      qtInsertar(raiz, pts[i], cap);
    }
    return raiz;
  }

  // --- Dibujo recursivo del arbol ---
  function dibujarNodo(ctx, nodo, profundidad) {
    // Color del borde segun profundidad y numero de puntos
    const t = Math.min(profundidad / 6, 1.0);
    // interpolar entre gris y morado segun profundidad
    ctx.strokeStyle = profundidad === 0 ? COL_BORDE : (nodo.pts.length > 0 ? COL_BORDE_H : COL_BORDE);
    ctx.globalAlpha = 0.25 + 0.55 * t;
    ctx.lineWidth = Math.max(0.4, 1.2 - profundidad * 0.15);
    ctx.strokeRect(
      nodo.cx - nodo.hw,
      nodo.cy - nodo.hh,
      nodo.hw * 2,
      nodo.hh * 2
    );
    ctx.globalAlpha = 1.0;

    if (nodo.hijos !== null) {
      for (let i = 0; i < 4; i++) {
        dibujarNodo(ctx, nodo.hijos[i], profundidad + 1);
      }
    }
  }

  // --- update y draw ---
  let arbol = null;

  return {
    controls: [
      { id: 'numPuntos', label: 'Puntos',     min: 10, max: 300, step: 5,  value: 120 },
      { id: 'capacidad', label: 'Cap. celda', min: 1,  max: 20,  step: 1,  value: 4   },
    ],
    params,

    update(dt, speed) {
      // Ajustar numero de puntos si cambio el slider
      const n = Math.round(params.numPuntos);
      if (puntos.length !== n) {
        crearPuntos(n);
      }

      const dtEfectivo = SW.clamp(dt * speed, 0, 0.05);
      const borde = W - 8;

      for (let i = 0; i < puntos.length; i++) {
        const p = puntos[i];
        p.x += p.vx * dtEfectivo;
        p.y += p.vy * dtEfectivo;

        // Rebotar en las paredes
        if (p.x < -borde) { p.x = -borde; p.vx = Math.abs(p.vx); }
        if (p.x >  borde) { p.x =  borde; p.vx = -Math.abs(p.vx); }
        if (p.y < -borde) { p.y = -borde; p.vy = Math.abs(p.vy); }
        if (p.y >  borde) { p.y =  borde; p.vy = -Math.abs(p.vy); }

        // Guardar contra NaN
        if (!isFinite(p.x) || !isFinite(p.y)) {
          p.x = SW.rand(-100, 100);
          p.y = SW.rand(-100, 100);
          p.vx = SW.rand(-60, 60);
          p.vy = SW.rand(-60, 60);
        }
      }

      // Reconstruir el arbol cada frame (es rapido para ~300 puntos)
      const cap = Math.max(1, Math.round(params.capacidad));
      arbol = construirArbol(puntos, cap);
    },

    draw(ctx) {
      // Borde de la caja principal
      ctx.strokeStyle = '#6c7086';
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.4;
      ctx.strokeRect(-W, -W, W * 2, W * 2);
      ctx.globalAlpha = 1.0;

      // Dibujar el quadtree
      if (arbol !== null) {
        dibujarNodo(ctx, arbol, 0);
      }

      // Dibujar los puntos encima
      for (let i = 0; i < puntos.length; i++) {
        const p = puntos[i];
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5, 0, SW.TAU);
        ctx.fillStyle = COL_PUNTO;
        ctx.shadowColor = COL_GLOW;
        ctx.shadowBlur = 6;
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    },
  };
});
