// Optica dinamica: haces de luz que entran desde la izquierda, se DOBLAN al cruzar la
// interfase entre dos medios (ley de Snell) y siguen hacia adelante. La luz viaja con
// fotones animados que van mas LENTOS en el medio denso (v = c/n), asi se ve el cambio
// de direccion y de velocidad en directo. Angulo e indice se cambian con Opciones.
SW.register('Optica', function () {
  const params = { indice: 150, angulo: 40, rayos: 7 };  // indice/100 = n2
  const PPR = 6;                                          // fotones por rayo
  const BASE = 280;                                       // velocidad visual (px/s) en el aire
  const COL_INC = '#89b4fa', COL_REF = '#a6e3a1', COL_INT = '#cba6f7', COL_TXT = '#cdd6f4';
  let photons = null, nRays = 0;

  function geom() {
    const W = SW.WORLD;
    const n2 = SW.clamp(params.indice / 100, 1.0, 2.5);
    const angInc = SW.clamp(params.angulo, 0, 80) * SW.TAU / 360;
    const num = Math.round(SW.clamp(params.rayos, 3, 15));
    const sinRef = SW.clamp(Math.sin(angInc) / n2, -1, 1);   // n1=1
    const refRad = Math.asin(sinRef);
    const dInc = { x: Math.cos(angInc), y: Math.sin(angInc) };
    const dRef = { x: Math.cos(refRad), y: Math.sin(refRad) };
    const Linc = W * 0.95, Lref = W * 0.95;
    const sep = (W * 1.35) / ((num - 1) || 1), y0 = -W * 0.68;
    return { W, n2, angInc, refRad, num, dInc, dRef, Linc, Lref, sep, y0 };
  }

  function impactY(g, i) { return g.y0 + i * g.sep; }

  return {
    controls: [
      { id: 'indice', label: 'Indice n2 x100', min: 100, max: 250, step: 1, value: 150 },
      { id: 'angulo', label: 'Angulo incidencia', min: 0, max: 80, step: 1, value: 40 },
      { id: 'rayos', label: 'Numero de rayos', min: 3, max: 15, step: 1, value: 7 },
    ],
    params,

    update(dt, speed) {
      const g = geom();
      if (!photons || nRays !== g.num) {
        photons = []; nRays = g.num;
        for (let i = 0; i < g.num; i++) {
          const arr = [];
          for (let k = 0; k < PPR; k++) arr.push((k / PPR) * (g.Linc + g.Lref));
          photons.push(arr);
        }
      }
      const total = g.Linc + g.Lref;
      for (let i = 0; i < g.num; i++) {
        for (let k = 0; k < photons[i].length; k++) {
          let d = photons[i][k];
          const rate = (d < g.Linc ? BASE : BASE / g.n2);   // mas lento en el medio denso
          d += rate * dt * speed;
          d = ((d % total) + total) % total;
          photons[i][k] = d;
        }
      }
    },

    draw(ctx) {
      const g = geom();
      const W = g.W;
      // tintes de los dos medios
      ctx.fillStyle = 'rgba(137,180,250,0.04)'; ctx.fillRect(-W, -W, W, W * 2);
      ctx.fillStyle = 'rgba(203,166,247,' + (0.04 + (g.n2 - 1) / 1.5 * 0.12).toFixed(3) + ')'; ctx.fillRect(0, -W, W, W * 2);
      // interfase
      ctx.save(); ctx.strokeStyle = COL_INT; ctx.lineWidth = 2; ctx.shadowColor = COL_INT; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(0, -W); ctx.lineTo(0, W); ctx.stroke(); ctx.restore();

      for (let i = 0; i < g.num; i++) {
        const yi = impactY(g, i);
        const origin = { x: -g.dInc.x * g.Linc, y: yi - g.dInc.y * g.Linc };
        const endRef = { x: g.dRef.x * g.Lref, y: yi + g.dRef.y * g.Lref };
        // lineas guia tenues
        ctx.globalAlpha = 0.18; ctx.lineWidth = 1;
        ctx.strokeStyle = COL_INC; ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(0, yi); ctx.stroke();
        ctx.strokeStyle = COL_REF; ctx.beginPath(); ctx.moveTo(0, yi); ctx.lineTo(endRef.x, endRef.y); ctx.stroke();
        ctx.globalAlpha = 1;
        // fotones
        for (let k = 0; k < photons[i].length; k++) {
          const d = photons[i][k];
          let px, py, col;
          if (d < g.Linc) { const f = d / g.Linc; px = origin.x + (0 - origin.x) * f; py = origin.y + (yi - origin.y) * f; col = COL_INC; }
          else { const f = (d - g.Linc) / g.Lref; px = endRef.x * f; py = yi + (endRef.y - yi) * f; col = COL_REF; }
          SW.glow(ctx, px, py, 9, col === COL_INC ? 'rgba(137,180,250,0.55)' : 'rgba(166,227,161,0.55)', 'rgba(0,0,0,0)');
          ctx.fillStyle = col; ctx.beginPath(); ctx.arc(px, py, 2.6, 0, SW.TAU); ctx.fill();
        }
      }
      // normal punteada en el rayo central
      const yc = impactY(g, Math.floor(g.num / 2));
      ctx.save(); ctx.strokeStyle = '#6c7086'; ctx.lineWidth = 0.8; ctx.setLineDash([4, 4]); ctx.globalAlpha = 0.5;
      ctx.beginPath(); ctx.moveTo(-46, yc); ctx.lineTo(46, yc); ctx.stroke(); ctx.restore();
      // etiquetas
      ctx.save(); ctx.font = '11px monospace'; ctx.textAlign = 'center'; ctx.globalAlpha = 0.85;
      ctx.fillStyle = COL_TXT; ctx.fillText('n1 = 1.00', -W * 0.55, -W * 0.85);
      ctx.fillText('n2 = ' + g.n2.toFixed(2), W * 0.55, -W * 0.85);
      ctx.fillStyle = COL_INC; ctx.fillText('incidencia ' + (g.angInc * 360 / SW.TAU).toFixed(0) + ' grados', -W * 0.5, W * 0.86);
      ctx.fillStyle = COL_REF; ctx.fillText('refraccion ' + (g.refRad * 360 / SW.TAU).toFixed(1) + ' grados', W * 0.5, W * 0.86);
      ctx.restore();
    },
  };
});
