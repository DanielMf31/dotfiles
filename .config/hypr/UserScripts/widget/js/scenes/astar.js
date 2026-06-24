// Pathfinding A*: rejilla con obstaculos, busqueda animada celda a celda.
// Muestra open set (frontera) y closed set (explorado) con colores distintos,
// y al final resalta el camino optimo. Reinicia con mapa nuevo tras pausa.
SW.register('Pathfinding A*', function () {
  const S = SW.WORLD * 0.92;
  const params = { gridSize: 28, density: 30 };

  // --- estado de la simulacion ---
  let N, cs, off;
  let grid;          // grid[x][y] = { wall, g, h, f, parent:[px,py], state:'none'|'open'|'closed' }
  let openHeap;      // cola de prioridad minima (array como heap)
  let startCell, goalCell;
  let phase;         // 'search' | 'path' | 'pause'
  let pathCells;     // camino final [[x,y],...]
  let pathIdx;       // celda del camino que se va resaltando
  let timer;
  let stepAcc;       // acumulador para controlar pasos por segundo

  // pasos de A* por segundo segun velocidad
  const BASE_STEPS_PER_SEC = 120;
  // celdas del camino reveladas por segundo
  const PATH_REVEAL_PER_SEC = 20;
  const PAUSE_DURATION = 2.2;

  // --- heap minimo por f ---
  function heapPush(h, node) {
    h.push(node);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (h[p].f <= h[i].f) break;
      const tmp = h[p]; h[p] = h[i]; h[i] = tmp;
      i = p;
    }
  }
  function heapPop(h) {
    const top = h[0];
    const last = h.pop();
    if (h.length === 0) return top;
    h[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let s = i;
      if (l < h.length && h[l].f < h[s].f) s = l;
      if (r < h.length && h[r].f < h[s].f) s = r;
      if (s === i) break;
      const tmp = h[s]; h[s] = h[i]; h[i] = tmp;
      i = s;
    }
    return top;
  }

  // heuristica Manhattan
  function heur(x, y) {
    return Math.abs(x - goalCell[0]) + Math.abs(y - goalCell[1]);
  }

  function cellCenter(x, y) {
    return { x: off + (x + 0.5) * cs, y: off + (y + 0.5) * cs };
  }

  function initGrid() {
    N = SW.clamp(Math.round(params.gridSize), 10, 50);
    const dens = SW.clamp(params.density, 5, 60) / 100;
    cs = (2 * S) / N;
    off = -S;

    grid = [];
    for (let x = 0; x < N; x++) {
      grid[x] = [];
      for (let y = 0; y < N; y++) {
        grid[x][y] = { wall: false, g: Infinity, h: 0, f: Infinity, parent: null, state: 'none' };
      }
    }

    // inicio arriba-izquierda, meta abajo-derecha (zona)
    startCell = [1, 1];
    goalCell  = [N - 2, N - 2];

    // obstaculos aleatorios; no tapar inicio ni meta ni sus adyacentes
    for (let x = 0; x < N; x++) {
      for (let y = 0; y < N; y++) {
        const dx0 = Math.abs(x - startCell[0]), dy0 = Math.abs(y - startCell[1]);
        const dx1 = Math.abs(x - goalCell[0]),  dy1 = Math.abs(y - goalCell[1]);
        if (dx0 + dy0 <= 1 || dx1 + dy1 <= 1) continue;
        if (Math.random() < dens) grid[x][y].wall = true;
      }
    }

    // inicializar A*
    openHeap = [];
    const sg = grid[startCell[0]][startCell[1]];
    sg.g = 0;
    sg.h = heur(startCell[0], startCell[1]);
    sg.f = sg.h;
    sg.state = 'open';
    heapPush(openHeap, { x: startCell[0], y: startCell[1], f: sg.f });

    phase    = 'search';
    pathCells = null;
    pathIdx  = 0;
    timer    = 0;
    stepAcc  = 0;
  }

  // vecinos 4-direccionales
  const DIRS = [[1,0],[-1,0],[0,1],[0,-1]];

  // ejecuta un paso de A*; devuelve true si termino (meta encontrada o sin camino)
  function astarStep() {
    if (openHeap.length === 0) return true; // sin camino

    const cur = heapPop(openHeap);
    const cx = cur.x, cy = cur.y;
    const cell = grid[cx][cy];

    // puede que ya este en closed (entrada duplicada en el heap)
    if (cell.state === 'closed') return false;
    cell.state = 'closed';

    if (cx === goalCell[0] && cy === goalCell[1]) {
      // reconstruir camino
      pathCells = [];
      let nx = cx, ny = cy;
      while (nx !== null) {
        pathCells.unshift([nx, ny]);
        const p = grid[nx][ny].parent;
        if (!p) break;
        nx = p[0]; ny = p[1];
      }
      return true;
    }

    for (let d = 0; d < 4; d++) {
      const nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
      if (nx < 0 || nx >= N || ny < 0 || ny >= N) continue;
      const nb = grid[nx][ny];
      if (nb.wall || nb.state === 'closed') continue;
      const ng = cell.g + 1;
      if (ng < nb.g) {
        nb.g      = ng;
        nb.h      = heur(nx, ny);
        nb.f      = ng + nb.h;
        nb.parent = [cx, cy];
        nb.state  = 'open';
        heapPush(openHeap, { x: nx, y: ny, f: nb.f });
      }
    }
    return false;
  }

  initGrid();

  return {
    controls: [
      { id: 'gridSize', label: 'Tamano rejilla', min: 10, max: 50, step: 2, value: 28 },
      { id: 'density',  label: 'Densidad obstaculos %', min: 5, max: 60, step: 5, value: 30 },
    ],
    params,

    update(dt, speed) {
      // reiniciar si cambiaron parametros clave
      const newN = SW.clamp(Math.round(params.gridSize), 10, 50);
      if (newN !== N) { initGrid(); return; }

      const sp = Math.max(speed, 0.1);

      if (phase === 'search') {
        // ejecutar varios pasos por frame segun velocidad
        stepAcc += dt * sp * BASE_STEPS_PER_SEC;
        const steps = Math.floor(stepAcc);
        stepAcc -= steps;
        for (let i = 0; i < steps; i++) {
          const done = astarStep();
          if (done) {
            phase = 'path';
            pathIdx = 0;
            timer   = 0;
            break;
          }
        }

      } else if (phase === 'path') {
        // revelar camino celda a celda
        if (pathCells && pathCells.length > 0) {
          timer += dt * sp * PATH_REVEAL_PER_SEC;
          pathIdx = Math.min(Math.floor(timer), pathCells.length - 1);
          if (pathIdx >= pathCells.length - 1) {
            phase = 'pause';
            timer = 0;
          }
        } else {
          // sin camino; pausa directa
          phase = 'pause';
          timer = 0;
        }

      } else if (phase === 'pause') {
        timer += dt;
        if (timer >= PAUSE_DURATION) {
          // regenerar con mismos parametros
          initGrid();
        }
      }
    },

    draw(ctx) {
      // fondo de la rejilla
      ctx.fillStyle = '#181825';
      ctx.fillRect(off, off, 2 * S, 2 * S);

      const r = cs * 0.5;  // radio de cada celda (desde su centro)

      // dibujar celdas
      for (let x = 0; x < N; x++) {
        for (let y = 0; y < N; y++) {
          const c = grid[x][y];
          const wx = off + x * cs;
          const wy = off + y * cs;
          const pad = cs * 0.04;

          if (c.wall) {
            ctx.fillStyle = '#45475a';
            ctx.fillRect(wx + pad, wy + pad, cs - 2 * pad, cs - 2 * pad);
          } else if (c.state === 'closed') {
            // cerrado: explorado (cian apagado)
            ctx.fillStyle = 'rgba(148,226,213,0.22)';
            ctx.fillRect(wx + pad, wy + pad, cs - 2 * pad, cs - 2 * pad);
          } else if (c.state === 'open') {
            // frontera: amarillo suave
            ctx.fillStyle = 'rgba(249,226,175,0.30)';
            ctx.fillRect(wx + pad, wy + pad, cs - 2 * pad, cs - 2 * pad);
          }
        }
      }

      // camino revelado hasta pathIdx
      if (pathCells && pathIdx >= 0) {
        const revEnd = (phase === 'path') ? pathIdx : pathCells.length - 1;
        for (let i = 0; i <= revEnd; i++) {
          const [px, py] = pathCells[i];
          const wx = off + px * cs;
          const wy = off + py * cs;
          const pad = cs * 0.12;
          ctx.fillStyle = 'rgba(203,166,247,0.65)';
          ctx.fillRect(wx + pad, wy + pad, cs - 2 * pad, cs - 2 * pad);
        }
        // brillo sobre la celda del frente del camino
        if (phase === 'path' && pathIdx < pathCells.length) {
          const [fx, fy] = pathCells[pathIdx];
          const fc = cellCenter(fx, fy);
          SW.glow(ctx, fc.x, fc.y, cs * 0.7, '#cba6f7', 'rgba(203,166,247,0)');
        }
      }

      // bordes de la rejilla (lineas finas)
      ctx.strokeStyle = '#313244';
      ctx.lineWidth   = 0.5;
      for (let x = 0; x <= N; x++) {
        ctx.beginPath();
        ctx.moveTo(off + x * cs, off);
        ctx.lineTo(off + x * cs, off + N * cs);
        ctx.stroke();
      }
      for (let y = 0; y <= N; y++) {
        ctx.beginPath();
        ctx.moveTo(off, off + y * cs);
        ctx.lineTo(off + N * cs, off + y * cs);
        ctx.stroke();
      }

      // celda inicio
      const sc = cellCenter(startCell[0], startCell[1]);
      SW.glow(ctx, sc.x, sc.y, cs * 0.6, '#a6e3a1', 'rgba(166,227,161,0)');
      ctx.fillStyle = '#a6e3a1';
      ctx.beginPath();
      const rS = cs * 0.28;
      ctx.moveTo(sc.x, sc.y - rS);
      ctx.lineTo(sc.x + rS * 0.866, sc.y + rS * 0.5);
      ctx.lineTo(sc.x - rS * 0.866, sc.y + rS * 0.5);
      ctx.closePath();
      ctx.fill();

      // celda meta
      const gc = cellCenter(goalCell[0], goalCell[1]);
      SW.glow(ctx, gc.x, gc.y, cs * 0.6, '#f38ba8', 'rgba(243,139,168,0)');
      ctx.fillStyle = '#f38ba8';
      const rG = cs * 0.28;
      ctx.fillRect(gc.x - rG, gc.y - rG, rG * 2, rG * 2);

      // leyenda (fase actual)
      if (phase === 'pause' && (!pathCells || pathCells.length === 0)) {
        ctx.fillStyle = '#f38ba8';
        ctx.font = 'bold ' + Math.max(11, cs * 0.55) + 'px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('Sin camino', 0, off - cs * 0.3);
      } else if (phase === 'pause' && pathCells) {
        ctx.fillStyle = '#a6e3a1';
        ctx.font = 'bold ' + Math.max(11, cs * 0.55) + 'px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('Camino: ' + (pathCells.length - 1) + ' pasos', 0, off - cs * 0.3);
      }
    },
  };
});
