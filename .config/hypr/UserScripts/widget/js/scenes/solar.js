// Sistema Solar (coordenadas de mundo, centro en 0,0). Velocidad angular ~1/periodo,
// lunas, cinturon de asteroides, sombra dia/noche, cometas aleatorios, nombre al hover.
SW.register('Sistema Solar', function () {
  const PLANETS = [
    { n: 'Mercurio', c: '#a6a6a6', r: 4,   o: 0.12, p: 0.241 },
    { n: 'Venus',    c: '#e6c98a', r: 6.5, o: 0.18, p: 0.615 },
    { n: 'Tierra',   c: '#5b9bd5', r: 7,   o: 0.25, p: 1.0,   moon: 1, land: true },
    { n: 'Marte',    c: '#d9683f', r: 5.5, o: 0.32, p: 1.881 },
    { n: 'Jupiter',  c: '#d9a86c', r: 16,  o: 0.46, p: 11.86, band: '#b88a52', spot: true, moon: 3 },
    { n: 'Saturno',  c: '#e6cf94', r: 13,  o: 0.59, p: 29.46, rings: true, moon: 1 },
    { n: 'Urano',    c: '#8fd6d6', r: 10,  o: 0.71, p: 84.01 },
    { n: 'Neptuno',  c: '#4a6fd0', r: 9.5, o: 0.83, p: 164.8 },
  ];
  PLANETS.forEach((pl) => { pl.ang = SW.rand(0, SW.TAU); pl.moons = Array.from({ length: pl.moon || 0 }, () => SW.rand(0, SW.TAU)); });
  const belt = Array.from({ length: 70 }, () => ({ o: SW.rand(0.37, 0.41), ang: SW.rand(0, SW.TAU), sp: SW.rand(0.8, 1.3) }));
  const stars = SW.makeStars(110);
  let comets = [];
  let cometTimer = SW.rand(4, 9);
  const BASE_SEC_PER_YEAR = 8;

  function spawnComet() {
    const R = SW.WORLD * 1.5, edge = SW.rand(0, SW.TAU);
    const x = Math.cos(edge) * R, y = Math.sin(edge) * R;
    const tx = SW.rand(-SW.WORLD * 0.2, SW.WORLD * 0.2), ty = SW.rand(-SW.WORLD * 0.2, SW.WORLD * 0.2);
    let dx = tx - x, dy = ty - y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const sp = SW.rand(130, 210);
    comets.push({ x, y, vx: dx * sp, vy: dy * sp, trail: [] });
  }

  function drawPlanet(ctx, px, py, r, pl) {
    ctx.save();
    ctx.beginPath(); ctx.arc(px, py, r, 0, SW.TAU); ctx.fillStyle = pl.c; ctx.fill();
    ctx.clip();
    if (pl.band) { ctx.fillStyle = pl.band; ctx.fillRect(px - r, py - r * 0.30, r * 2, r * 0.20); ctx.fillRect(px - r, py + r * 0.12, r * 2, r * 0.16); }
    if (pl.spot) { ctx.fillStyle = '#c5523a'; ctx.beginPath(); ctx.ellipse(px + r * 0.3, py + r * 0.18, r * 0.22, r * 0.14, 0, 0, SW.TAU); ctx.fill(); }
    if (pl.land) {
      ctx.fillStyle = '#5fb56a';
      ctx.beginPath(); ctx.ellipse(px - r * 0.25, py - r * 0.1, r * 0.5, r * 0.32, 0.4, 0, SW.TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(px + r * 0.3, py + r * 0.3, r * 0.3, r * 0.2, 0, 0, SW.TAU); ctx.fill();
    }
    // sombra: oscura en la cara opuesta al sol (origen 0,0)
    const d = Math.hypot(px, py) || 1, ux = px / d, uy = py / d;
    const sg = ctx.createLinearGradient(px - ux * r, py - uy * r, px + ux * r, py + uy * r);
    sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(0.45, 'rgba(0,0,0,0.12)'); sg.addColorStop(1, 'rgba(0,0,0,0.72)');
    ctx.fillStyle = sg; ctx.fillRect(px - r, py - r, r * 2, r * 2);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(px, py, r, 0, SW.TAU); ctx.stroke();
  }

  function drawRings(ctx, px, py, r) {
    ctx.save(); ctx.translate(px, py); ctx.rotate(-0.5);
    ctx.strokeStyle = 'rgba(230,207,148,0.78)'; ctx.lineWidth = Math.max(1.5, r * 0.20);
    ctx.beginPath(); ctx.ellipse(0, 0, r * 2.0, r * 0.7, 0, 0, SW.TAU); ctx.stroke();
    ctx.restore();
  }

  return {
    update(dt, speed) {
      const sec = BASE_SEC_PER_YEAR / Math.max(speed, 0.01);
      for (const pl of PLANETS) {
        pl.ang += (dt / (pl.p * sec)) * SW.TAU;
        for (let i = 0; i < pl.moons.length; i++) pl.moons[i] += dt * (1.4 + i * 0.6) * speed;
      }
      for (const a of belt) a.ang += (dt / (5 * sec)) * SW.TAU * a.sp;
      cometTimer -= dt;
      if (cometTimer <= 0) { spawnComet(); cometTimer = SW.rand(6, 14); }
      for (const c of comets) { c.x += c.vx * dt * speed; c.y += c.vy * dt * speed; c.trail.push({ x: c.x, y: c.y }); if (c.trail.length > 20) c.trail.shift(); }
      comets = comets.filter((c) => Math.hypot(c.x, c.y) < SW.WORLD * 2);
    },
    draw(ctx) {
      const R = SW.WORLD;
      SW.drawStars(ctx, stars);
      if (SW.showOrbits) {
        ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
        for (const pl of PLANETS) { ctx.beginPath(); ctx.arc(0, 0, pl.o * R, 0, SW.TAU); ctx.stroke(); }
      }
      ctx.fillStyle = 'rgba(180,170,150,0.6)';
      for (const a of belt) { ctx.beginPath(); ctx.arc(Math.cos(a.ang) * a.o * R, Math.sin(a.ang) * a.o * R, 1, 0, SW.TAU); ctx.fill(); }
      SW.glow(ctx, 0, 0, 70, 'rgba(255,210,70,0.6)', 'rgba(255,160,30,0)');
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(0, 0, 26, 0, SW.TAU); ctx.fill();
      let hover = null;
      for (const pl of PLANETS) {
        const px = Math.cos(pl.ang) * pl.o * R, py = Math.sin(pl.ang) * pl.o * R;
        if (pl.rings) drawRings(ctx, px, py, pl.r);
        drawPlanet(ctx, px, py, pl.r, pl);
        for (let i = 0; i < pl.moons.length; i++) {
          const md = pl.r + 5 + i * 4;
          ctx.fillStyle = '#cfcfcf'; ctx.beginPath(); ctx.arc(px + Math.cos(pl.moons[i]) * md, py + Math.sin(pl.moons[i]) * md, Math.max(1.4, pl.r * 0.16), 0, SW.TAU); ctx.fill();
        }
        if (SW.mouse.x >= 0 && Math.hypot(SW.worldMouse.x - px, SW.worldMouse.y - py) < pl.r + 7) hover = { pl, px, py };
        else if (SW.showLabels) { ctx.fillStyle = 'rgba(205,214,244,0.78)'; ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.fillText(pl.n, px, py + pl.r + 13); }
      }
      for (const c of comets) {
        for (let i = 0; i < c.trail.length; i++) { const t = c.trail[i], a = i / c.trail.length; ctx.globalAlpha = a * 0.6; ctx.fillStyle = '#bfe6ff'; ctx.beginPath(); ctx.arc(t.x, t.y, a * 2.6, 0, SW.TAU); ctx.fill(); }
        ctx.globalAlpha = 1; SW.glow(ctx, c.x, c.y, 6, '#ffffff', 'rgba(180,220,255,0)');
        ctx.fillStyle = '#eaf6ff'; ctx.beginPath(); ctx.arc(c.x, c.y, 2.2, 0, SW.TAU); ctx.fill();
      }
      if (hover) { ctx.fillStyle = 'rgba(205,214,244,0.97)'; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'center'; ctx.fillText(hover.pl.n, hover.px, hover.py - hover.pl.r - 10); }
    },
  };
});
