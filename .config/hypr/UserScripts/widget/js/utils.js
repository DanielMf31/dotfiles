// Nucleo compartido. Las escenas dibujan en COORDENADAS DE MUNDO centradas en (0,0);
// main.js aplica la camara (zoom-fit segun el tamano de ventana + pan + zoom de rueda).
const SW = {
  scenes: {}, order: [],
  W: 600, H: 600,
  WORLD: 320,                 // "radio" de referencia del mundo; la camara lo ajusta a la ventana
  zoom: 1,                    // zoom efectivo actual (lo fija main.js cada frame)
  mouse: { x: -1, y: -1 },    // posicion del raton en pixeles de pantalla (-1 = fuera)
  worldMouse: { x: 0, y: 0 }, // raton convertido a coordenadas de mundo
  showOrbits: true,
  showLabels: true,
};

SW.TAU = Math.PI * 2;
SW.rand = (a, b) => a + Math.random() * (b - a);
SW.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
SW.register = (name, factory) => { SW.scenes[name] = factory; SW.order.push(name); };

SW.glow = (ctx, x, y, r, inner, outer) => {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, SW.TAU); ctx.fill();
};

// Estrellas en coordenadas de mundo (se mueven y escalan con la camara, sensacion de profundidad)
SW.makeStars = (n) => Array.from({ length: n }, () => ({
  x: SW.rand(-580, 580), y: SW.rand(-580, 580), a: SW.rand(0.2, 0.7), s: SW.rand(0.4, 1.6),
}));
SW.drawStars = (ctx, stars) => {
  ctx.fillStyle = '#ffffff';
  for (const s of stars) { ctx.globalAlpha = s.a; ctx.beginPath(); ctx.arc(s.x, s.y, s.s, 0, SW.TAU); ctx.fill(); }
  ctx.globalAlpha = 1;
};
