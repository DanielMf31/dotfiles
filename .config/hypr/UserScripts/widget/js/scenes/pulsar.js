// Pulsar (coordenadas de mundo, centro 0,0): estrella de neutrones girando con dos
// haces opuestos que barren como un faro, lineas de campo magnetico y nucleo pulsante.
SW.register('Pulsar', function () {
  const stars = SW.makeStars(150);
  const R = SW.WORLD * 0.9;
  let rot = 0;

  return {
    update(dt, speed) { rot += dt * speed * 2.2; },
    draw(ctx) {
      SW.drawStars(ctx, stars);
      const pulse = 0.6 + 0.4 * Math.abs(Math.sin(rot * 1.4));
      for (const off of [0, Math.PI]) {
        ctx.save(); ctx.rotate(rot + off);
        const g = ctx.createLinearGradient(0, 0, R * 1.5, 0);
        g.addColorStop(0, 'rgba(150,200,255,' + (0.55 * pulse).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(150,200,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R * 1.5, -R * 0.16); ctx.lineTo(R * 1.5, R * 0.16); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.save(); ctx.rotate(rot * 0.3);
      ctx.strokeStyle = 'rgba(120,170,255,0.18)'; ctx.lineWidth = 1.5;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(0, 0, R * 0.5, R * 0.22, s * 0.5, 0, SW.TAU); ctx.stroke(); }
      ctx.restore();
      SW.glow(ctx, 0, 0, 32 * pulse, 'rgba(205,232,255,' + pulse.toFixed(3) + ')', 'rgba(120,180,255,0)');
      ctx.fillStyle = '#dff0ff'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, SW.TAU); ctx.fill();
    },
  };
});
