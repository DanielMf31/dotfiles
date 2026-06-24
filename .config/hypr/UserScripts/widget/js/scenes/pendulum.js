// Pendulo de N eslabones (cadena). Fisica de Verlet + restricciones de distancia:
// estable (nunca NaN) y generaliza a cualquier numero de eslabones. Cada segmento se
// colorea por velocidad (azul lento -> rojo rapido). Controles: SW.pendLinks (eslabones),
// SW.pendAngle (angulo inicial en grados desde la vertical hacia abajo). Se puede ARRASTRAR
// cualquier bola con el raton para darle velocidad, y se auto-empuja si se queda quieto.
SW.register('Doble Pendulo', function () {
  const ANCHOR = { x: 0, y: -SW.WORLD * 0.62 };
  const G = 2600;            // gravedad (px/s^2): alto = mas rapido
  const ITER = 12;           // iteraciones de restriccion (rigidez/estabilidad)
  const FRICTION = 0.9996;   // amortiguamiento minimo (casi conserva energia)
  const params = { links: 3, angle: 90 };
  let N, L, pts, trail, lastLinks, lastAngle, grabIndex, calm;

  function links() { return SW.clamp(Math.round(params.links), 2, 8); }

  function build() {
    N = links();
    lastLinks = N; lastAngle = params.angle;
    L = (SW.WORLD * 1.18) / N;
    const th = params.angle * Math.PI / 180;  // 0=abajo, 90=horizontal, 180=arriba
    const dx = Math.sin(th), dy = Math.cos(th);
    pts = [{ x: ANCHOR.x, y: ANCHOR.y, px: ANCHOR.x, py: ANCHOR.y, fixed: true }];
    for (let i = 1; i <= N; i++) {
      const x = ANCHOR.x + dx * i * L, y = ANCHOR.y + dy * i * L;
      pts.push({ x: x, y: y, px: x, py: y, fixed: false });
    }
    trail = []; grabIndex = null; calm = 0;
  }

  build();

  return {
    controls: [
      { id: 'links', label: 'Eslabones', min: 2, max: 8, step: 1, value: 3 },
      { id: 'angle', label: 'Angulo inicial', min: 0, max: 180, step: 1, value: 90 },
    ],
    params,
    // el motor llama esto al hacer mousedown; devuelve true si agarra una bola
    tryGrab(wx, wy) {
      const rad = Math.max(16, L * 0.5);
      let best = -1, bd = rad * rad;
      for (let i = 1; i <= N; i++) {
        const d = (pts[i].x - wx) * (pts[i].x - wx) + (pts[i].y - wy) * (pts[i].y - wy);
        if (d < bd) { bd = d; best = i; }
      }
      if (best > 0) { grabIndex = best; return true; }
      return false;
    },
    release() { grabIndex = null; },

    update(dt, speed) {
      if (links() !== lastLinks || params.angle !== lastAngle) build();

      // bola agarrada: sigue al raton capturando su velocidad para soltarla con impulso
      if (grabIndex != null) {
        if (SW.mouse.x < 0) { grabIndex = null; }
        else { const p = pts[grabIndex]; p.px = p.x; p.py = p.y; p.x = SW.worldMouse.x; p.y = SW.worldMouse.y; }
      }

      const steps = 4;
      let sdt = (dt * speed) / steps;
      if (sdt > 1 / 120) sdt = 1 / 120;
      const g = G * sdt * sdt;
      for (let s = 0; s < steps; s++) {
        for (let i = 1; i <= N; i++) {
          if (i === grabIndex) continue;          // la bola agarrada no integra
          const p = pts[i];
          const vx = (p.x - p.px) * FRICTION, vy = (p.y - p.py) * FRICTION;
          p.px = p.x; p.py = p.y;
          p.x += vx; p.y += vy + g;
        }
        for (let k = 0; k < ITER; k++) {
          for (let i = 1; i <= N; i++) {
            const a = pts[i - 1], b = pts[i];
            const aFix = a.fixed || (i - 1 === grabIndex);   // ancla y bola agarrada = inmoviles
            const bFix = (i === grabIndex);
            if (aFix && bFix) continue;
            const dx = b.x - a.x, dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            if (d < 1e-6) continue;
            const diff = (d - L) / d;
            if (aFix) { b.x -= dx * diff; b.y -= dy * diff; }
            else if (bFix) { a.x += dx * diff; a.y += dy * diff; }
            else { const hx = dx * diff * 0.5, hy = dy * diff * 0.5; a.x += hx; a.y += hy; b.x -= hx; b.y -= hy; }
          }
        }
      }

      const tip = pts[N];
      trail.push({ x: tip.x, y: tip.y });
      if (trail.length > 240) trail.shift();

      // mantenerlo siempre mas o menos en movimiento: si se calma, empujon suave aleatorio
      if (grabIndex == null) {
        let mv = 0;
        for (let i = 1; i <= N; i++) mv += Math.hypot(pts[i].x - pts[i].px, pts[i].y - pts[i].py);
        if (mv < N * 0.18) calm += dt; else calm = 0;
        if (calm > 1.2) {
          const p = pts[N], ang = SW.rand(0, SW.TAU), imp = SW.rand(4, 7);
          p.px = p.x - Math.cos(ang) * imp; p.py = p.y - Math.sin(ang) * imp; calm = 0;
        }
      }
    },

    draw(ctx) {
      // estela de la punta (degradado cian -> rosa que se desvanece)
      for (let i = 1; i < trail.length; i++) {
        const t = i / trail.length;
        const a = trail[i - 1], b = trail[i];
        ctx.strokeStyle = 'hsla(' + (190 + t * 150).toFixed(0) + ',90%,65%,' + (t * 0.5).toFixed(3) + ')';
        ctx.lineWidth = 1 + t * 2.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      // segmentos y bolas coloreados por velocidad del extremo inferior
      for (let i = 1; i <= N; i++) {
        const a = pts[i - 1], b = pts[i];
        const sp = Math.hypot(b.x - b.px, b.y - b.py);
        const hue = SW.clamp(220 - sp * 16, 0, 220);   // lento=azul rapido=rojo
        ctx.strokeStyle = 'hsl(' + hue.toFixed(0) + ',85%,62%)';
        ctx.lineWidth = 2 + 4 * (1 - (i - 1) / N); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        const r = (5 + 7 * (1 - (i - 1) / N)) * (i === grabIndex ? 1.35 : 1);
        SW.glow(ctx, b.x, b.y, r * 2.2, 'hsla(' + hue.toFixed(0) + ',90%,65%,0.45)', 'hsla(' + hue.toFixed(0) + ',90%,65%,0)');
        ctx.fillStyle = 'hsl(' + hue.toFixed(0) + ',85%,60%)';
        ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, SW.TAU); ctx.fill();
      }
      ctx.fillStyle = '#cdd6f4';
      ctx.beginPath(); ctx.arc(ANCHOR.x, ANCHOR.y, 5, 0, SW.TAU); ctx.fill();
    },
  };
});
