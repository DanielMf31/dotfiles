// Cuna de Newton: 5 bolas colgando. Cada bola es un pendulo independiente; cuando dos
// bolas adyacentes se tocan acercandose, colisionan ELASTICAMENTE (masas iguales =>
// intercambio de velocidad). El impulso se PROPAGA por la fila y salen tantas bolas por
// el lado opuesto como entraron, igual que una cuna real. El numero de bolas levantadas
// se elige con el control.
SW.register('Cuna de Newton', function () {
  const N_BOLAS = 5;
  const R_BOLA = 18;
  const SEPARACION = 2 * R_BOLA;     // en reposo las bolas se tocan
  const L_HILO = 180;
  const G = 2800;
  const DAMPING = 0.99985;           // rozamiento minimo
  const ANGULO_MAX = 0.92;           // alzado inicial (~53 deg)
  const anchorY = -SW.WORLD * 0.45;
  const anchorXs = [];
  for (let i = 0; i < N_BOLAS; i++) anchorXs.push((i - (N_BOLAS - 1) / 2) * SEPARACION);

  const params = { levantadas: 1 };
  let bolas = [];
  let ultimasLevantadas = -1;

  function initBolas(nLev) {
    bolas = [];
    for (let i = 0; i < N_BOLAS; i++) bolas.push({ ang: 0, vel: 0 });
    // se levantan las nLev bolas de la izquierda hacia fuera (angulo negativo)
    for (let i = 0; i < nLev; i++) bolas[i].ang = -ANGULO_MAX;
  }

  function bottomX(i) { return anchorXs[i] + Math.sin(bolas[i].ang) * L_HILO; }
  function posicion(i) { return { x: bottomX(i), y: anchorY + Math.cos(bolas[i].ang) * L_HILO }; }

  initBolas(params.levantadas);
  ultimasLevantadas = params.levantadas;

  return {
    controls: [{ id: 'levantadas', label: 'Bolas levantadas', min: 1, max: 4, step: 1, value: 1 }],
    params,

    update(dt, speed) {
      const nLev = SW.clamp(Math.round(params.levantadas), 1, 4);
      if (nLev !== ultimasLevantadas) { initBolas(nLev); ultimasLevantadas = nLev; }

      const PASOS = 6;
      let sdt = (dt * speed) / PASOS;
      if (sdt > 1 / 120) sdt = 1 / 120;

      for (let s = 0; s < PASOS; s++) {
        // integrar cada pendulo (gravedad)
        for (const b of bolas) {
          const acc = -(G / L_HILO) * Math.sin(b.ang);
          b.vel = (b.vel + acc * sdt) * DAMPING;
          b.ang += b.vel * sdt;
          if (!isFinite(b.ang) || !isFinite(b.vel)) { b.ang = 0; b.vel = 0; }
        }
        // colisiones elasticas entre vecinas: varias pasadas para propagar el golpe
        // por toda la fila dentro del mismo sub-paso (cuna rigida).
        for (let pass = 0; pass < N_BOLAS; pass++) {
          let any = false;
          for (let i = 0; i < N_BOLAS - 1; i++) {
            const gap = bottomX(i + 1) - bottomX(i);
            // tocandose y acercandose (la izquierda va mas rapido hacia la derecha)
            if (gap <= 2 * R_BOLA + 0.5 && bolas[i].vel - bolas[i + 1].vel > 0.0005) {
              const t = bolas[i].vel; bolas[i].vel = bolas[i + 1].vel; bolas[i + 1].vel = t;
              any = true;
            }
          }
          if (!any) break;
        }
      }
    },

    draw(ctx) {
      const barW = (N_BOLAS - 1) * SEPARACION + R_BOLA * 3;
      ctx.strokeStyle = '#6c7086'; ctx.lineWidth = 5; ctx.lineCap = 'square';
      ctx.beginPath(); ctx.moveTo(-barW / 2, anchorY); ctx.lineTo(barW / 2, anchorY); ctx.stroke();
      ctx.lineWidth = 4;
      for (const sx of [-barW / 2, barW / 2]) {
        ctx.beginPath(); ctx.moveTo(sx, anchorY); ctx.lineTo(sx, anchorY + L_HILO + R_BOLA + 20); ctx.stroke();
      }

      for (let i = 0; i < N_BOLAS; i++) {
        const pos = posicion(i);
        ctx.strokeStyle = '#6c7086'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(anchorXs[i], anchorY); ctx.lineTo(pos.x, pos.y); ctx.stroke();

        const moviendo = Math.abs(bolas[i].vel) > 0.25;
        const color = moviendo ? '#89b4fa' : '#94e2d5';
        SW.glow(ctx, pos.x, pos.y, R_BOLA * 1.7, moviendo ? 'rgba(137,180,250,0.35)' : 'rgba(148,226,213,0.26)', 'rgba(0,0,0,0)');
        const grad = ctx.createRadialGradient(pos.x - R_BOLA * 0.3, pos.y - R_BOLA * 0.35, R_BOLA * 0.08, pos.x, pos.y, R_BOLA);
        grad.addColorStop(0, '#cdd6f4'); grad.addColorStop(0.45, color); grad.addColorStop(1, '#1e1e2e');
        ctx.beginPath(); ctx.arc(pos.x, pos.y, R_BOLA, 0, SW.TAU); ctx.fillStyle = grad; ctx.fill();
        ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#a6adc8'; ctx.beginPath(); ctx.arc(anchorXs[i], anchorY, 3, 0, SW.TAU); ctx.fill();
      }
    },
  };
});
