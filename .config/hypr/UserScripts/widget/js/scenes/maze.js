// Laberinto aleatorio + raton cartoon (vista cenital plana) que busca el queso con
// DFS + backtracking. Se mueve celda a celda, despacio, con un pequeno delay entre
// celdas, y gira la cara hacia la direccion de avance con cierta inercia.
SW.register('Laberinto', function () {
  const S = SW.WORLD * 0.92;
  const MOVE = 0.42;   // segundos por celda (lento)
  const PAUSE = 0.13;  // delay pequeno entre celdas
  const params = { size: 12 };
  let N, grid, cs, off, walk, cheese;
  let idx, segT, mode, pos, headAng, targetAng, state, foundTimer;

  function center(gx, gy) { return { x: off + (gx + 0.5) * cs, y: off + (gy + 0.5) * cs }; }

  function gen() {
    N = SW.clamp(Math.round(params.size), 6, 32);
    cs = (2 * S) / N; off = -S;
    grid = [];
    for (let x = 0; x < N; x++) { grid[x] = []; for (let y = 0; y < N; y++) grid[x][y] = { v: false, w: [true, true, true, true] }; }
    const D = [[0, -1], [1, 0], [0, 1], [-1, 0]], OPP = [2, 3, 0, 1];
    const stack = [[0, 0]]; grid[0][0].v = true;
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const opts = [];
      for (let d = 0; d < 4; d++) { const nx = x + D[d][0], ny = y + D[d][1]; if (nx >= 0 && nx < N && ny >= 0 && ny < N && !grid[nx][ny].v) opts.push([nx, ny, d]); }
      if (opts.length) { const [nx, ny, d] = opts[Math.floor(Math.random() * opts.length)]; grid[x][y].w[d] = false; grid[nx][ny].w[OPP[d]] = false; grid[nx][ny].v = true; stack.push([nx, ny]); }
      else stack.pop();
    }
    do { cheese = [Math.floor(SW.rand(0, N)), Math.floor(SW.rand(0, N))]; } while (cheese[0] + cheese[1] < N * 0.8);
    walk = solve([0, 0], cheese);
    idx = 0; segT = 0; mode = 'move'; state = 'search'; foundTimer = 0;
    const c0 = center(0, 0); pos = { x: c0.x, y: c0.y }; headAng = 0; targetAng = 0;
  }

  function solve(start, goal) {
    const vis = []; for (let x = 0; x < N; x++) { vis[x] = []; for (let y = 0; y < N; y++) vis[x][y] = false; }
    const D = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const stack = [start]; vis[start[0]][start[1]] = true; const w = [start];
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      if (x === goal[0] && y === goal[1]) break;
      const opts = [];
      for (let d = 0; d < 4; d++) { if (!grid[x][y].w[d]) { const nx = x + D[d][0], ny = y + D[d][1]; if (nx >= 0 && nx < N && ny >= 0 && ny < N && !vis[nx][ny]) opts.push([nx, ny]); } }
      if (opts.length) { const n = opts[Math.floor(Math.random() * opts.length)]; vis[n[0]][n[1]] = true; stack.push(n); w.push(n); }
      else { stack.pop(); if (stack.length) w.push(stack[stack.length - 1]); }
    }
    return w;
  }

  function drawCheese(ctx, x, y, r) {
    ctx.fillStyle = '#f4cf4a'; ctx.strokeStyle = '#caa62f'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x - r, y + r * 0.7); ctx.lineTo(x + r, y + r * 0.7); ctx.lineTo(x - r * 0.2, y - r * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#caa62f';
    ctx.beginPath(); ctx.arc(x - r * 0.2, y + r * 0.3, r * 0.16, 0, SW.TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(x + r * 0.3, y + r * 0.45, r * 0.12, 0, SW.TAU); ctx.fill();
  }

  // Raton CENITAL plano, mirando hacia +x (la rotacion lo orienta segun headAng).
  function drawMouse(ctx, x, y, r, ang) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    // cola (detras, hacia -x)
    ctx.strokeStyle = '#b8b8c8'; ctx.lineWidth = Math.max(1.2, r * 0.16); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-r * 1.0, 0); ctx.quadraticCurveTo(-r * 1.7, r * 0.5, -r * 2.1, -r * 0.25); ctx.stroke();
    // cuerpo (ovalo gris alargado)
    ctx.fillStyle = '#9aa0ac'; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.15, r * 0.82, 0, 0, SW.TAU); ctx.fill();
    // orejas (dos circulos cerca de la cabeza)
    ctx.fillStyle = '#cdb4db';
    ctx.beginPath(); ctx.arc(r * 0.55, -r * 0.6, r * 0.32, 0, SW.TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.55, r * 0.6, r * 0.32, 0, SW.TAU); ctx.fill();
    // cabeza (un poco mas clara, delante)
    ctx.fillStyle = '#aab0bc'; ctx.beginPath(); ctx.arc(r * 0.75, 0, r * 0.62, 0, SW.TAU); ctx.fill();
    // ojos
    ctx.fillStyle = '#2a2a3a';
    ctx.beginPath(); ctx.arc(r * 0.95, -r * 0.24, r * 0.11, 0, SW.TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.95, r * 0.24, r * 0.11, 0, SW.TAU); ctx.fill();
    // nariz (rosa, en la punta)
    ctx.fillStyle = '#ff85a2'; ctx.beginPath(); ctx.arc(r * 1.32, 0, r * 0.13, 0, SW.TAU); ctx.fill();
    ctx.restore();
  }

  gen();

  return {
    controls: [{ id: 'size', label: 'Tamano laberinto', min: 6, max: 32, step: 1, value: 12 }],
    params,
    update(dt, speed) {
      if (SW.clamp(Math.round(params.size), 6, 32) !== N) gen();
      if (state === 'found') { foundTimer += dt; if (foundTimer > 3) gen(); return; }
      const sp = Math.max(speed, 0.15);
      // girar la cabeza hacia la direccion de avance, con inercia
      let da = targetAng - headAng;
      while (da > Math.PI) da -= SW.TAU; while (da < -Math.PI) da += SW.TAU;
      headAng += da * Math.min(1, dt * 7);
      if (mode === 'move') {
        segT += dt * sp;
        const a = walk[idx], b = walk[Math.min(idx + 1, walk.length - 1)];
        const ca = center(a[0], a[1]), cb = center(b[0], b[1]);
        if (cb.x !== ca.x || cb.y !== ca.y) targetAng = Math.atan2(cb.y - ca.y, cb.x - ca.x);
        const f = SW.clamp(segT / MOVE, 0, 1);
        const fe = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;   // easing suave
        pos = { x: ca.x + (cb.x - ca.x) * fe, y: ca.y + (cb.y - ca.y) * fe };
        if (f >= 1) {
          idx++; mode = 'pause'; segT = 0;
          if (idx >= walk.length - 1) { state = 'found'; foundTimer = 0; pos = cb; }
        }
      } else {
        segT += dt * sp;
        if (segT >= PAUSE) { mode = 'move'; segT = 0; }
      }
    },
    draw(ctx) {
      ctx.fillStyle = '#11111b'; ctx.fillRect(off, off, 2 * S, 2 * S);
      ctx.strokeStyle = '#5b6078'; ctx.lineWidth = Math.max(1.5, cs * 0.10); ctx.lineCap = 'round';
      for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
        const cx0 = off + x * cs, cy0 = off + y * cs, w = grid[x][y].w;
        ctx.beginPath();
        if (w[0]) { ctx.moveTo(cx0, cy0); ctx.lineTo(cx0 + cs, cy0); }
        if (w[1]) { ctx.moveTo(cx0 + cs, cy0); ctx.lineTo(cx0 + cs, cy0 + cs); }
        if (w[2]) { ctx.moveTo(cx0, cy0 + cs); ctx.lineTo(cx0 + cs, cy0 + cs); }
        if (w[3]) { ctx.moveTo(cx0, cy0); ctx.lineTo(cx0, cy0 + cs); }
        ctx.stroke();
      }
      const ch = center(cheese[0], cheese[1]);
      drawCheese(ctx, ch.x, ch.y, cs * 0.32);
      drawMouse(ctx, pos.x, pos.y, cs * 0.28, headAng);
      if (state === 'found') {
        ctx.fillStyle = 'rgba(166,227,161,0.96)'; ctx.font = 'bold ' + Math.max(14, cs * 0.5) + 'px system-ui'; ctx.textAlign = 'center';
        ctx.fillText('Queso!', ch.x, ch.y - cs * 0.75);
      }
    },
  };
});
