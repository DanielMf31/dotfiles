// Agujero Negro (coordenadas de mundo, centro 0,0): disco de acrecion de canto,
// particulas en espiral cayendo al horizonte, anillo de fotones.
SW.register('Agujero Negro', function () {
  const stars = SW.makeStars(150);
  const R = SW.WORLD * 0.92, hr = R * 0.22;
  const parts = Array.from({ length: 170 }, () => ({ ang: SW.rand(0, SW.TAU), rad: SW.rand(0.25, 1.0) }));

  return {
    update(dt, speed) {
      for (const p of parts) {
        p.ang += (0.5 / p.rad) * dt * speed;
        p.rad -= dt * speed * 0.05 / p.rad;
        if (p.rad < 0.22) { p.rad = SW.rand(0.85, 1.0); p.ang = SW.rand(0, SW.TAU); }
      }
    },
    draw(ctx) {
      SW.drawStars(ctx, stars);
      ctx.save(); ctx.scale(1, 0.4);
      const g = ctx.createRadialGradient(0, 0, hr, 0, 0, R);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.28, 'rgba(255,190,90,0.85)');
      g.addColorStop(0.55, 'rgba(255,110,40,0.6)');
      g.addColorStop(0.85, 'rgba(190,55,20,0.35)');
      g.addColorStop(1, 'rgba(120,30,10,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, SW.TAU); ctx.fill();
      ctx.restore();
      for (const p of parts) {
        const x = Math.cos(p.ang) * p.rad * R, y = Math.sin(p.ang) * p.rad * R * 0.4;
        const heat = SW.clamp(1 - (p.rad - 0.22) / 0.78, 0, 1);
        ctx.globalAlpha = 0.45 + heat * 0.55;
        ctx.fillStyle = 'rgb(255,' + Math.floor(150 + 90 * heat) + ',' + Math.floor(50 + 80 * heat) + ')';
        ctx.beginPath(); ctx.arc(x, y, 1.5, 0, SW.TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
      SW.glow(ctx, 0, 0, hr * 1.7, 'rgba(255,205,130,0.55)', 'rgba(255,150,60,0)');
      ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.arc(0, 0, hr, 0, SW.TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,235,190,0.95)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, hr * 1.07, 0, SW.TAU); ctx.stroke();
    },
  };
});
