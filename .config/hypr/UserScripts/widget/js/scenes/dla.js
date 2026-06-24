SW.register('DLA', function () {

  // Paleta Catppuccin ordenada por indice de pegado (frio->caliente)
  const PALETA = [
    '#89b4fa', // azul  - centro
    '#94e2d5', // cian
    '#a6e3a1', // verde
    '#f9e2af', // amarillo
    '#fab387', // naranja
    '#f38ba8', // rosa  - punta mas reciente
  ];

  const WORLD  = 320;
  const RADIO_PEGADO = 3.5; // distancia minima para pegarse (px mundo)
  const MAX_PARTICULAS = 600; // tope de caminantes en simultane
  const MAX_AGREGADO   = 2000; // tope de nodos en el agregado

  const params = {
    caminantes: 80,  // numero de caminantes simultaneos
    paso:       2.5, // tamano de paso por segundo-simulacion
  };

  // --- estado interno ---
  let nodos       = [];   // {x, y, color}
  let caminantes  = [];   // {x, y}
  let radioMax    = 0;    // radio maximo del agregado actual
  let pegadoCount = 0;    // total de nodos pegados (para color)

  // Cuadricula de ocupacion para deteccion rapida (celda = RADIO_PEGADO*2)
  const CELL = RADIO_PEGADO * 2;
  let grid    = new Map(); // clave "cx,cy" -> array de indices en nodos[]

  function clave(x, y) {
    return (Math.round(x / CELL) | 0) + ',' + (Math.round(y / CELL) | 0);
  }

  function insertarEnGrid(idx) {
    const n = nodos[idx];
    const k = clave(n.x, n.y);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(idx);
  }

  // Comprueba si (x,y) esta pegado a algun nodo del agregado
  function toca(x, y) {
    const cx = Math.round(x / CELL) | 0;
    const cy = Math.round(y / CELL) | 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const k = (cx + dx) + ',' + (cy + dy);
        const lista = grid.get(k);
        if (!lista) continue;
        for (let i = 0; i < lista.length; i++) {
          const n = nodos[lista[i]];
          const d2 = (x - n.x) ** 2 + (y - n.y) ** 2;
          if (d2 <= RADIO_PEGADO * RADIO_PEGADO) return true;
        }
      }
    }
    return false;
  }

  function colorPorOrden(idx, total) {
    const t = total <= 1 ? 0 : idx / (total - 1);
    const seg = (PALETA.length - 1) * t;
    const i   = Math.min(Math.floor(seg), PALETA.length - 2);
    return PALETA[i + (seg - i > 0.5 ? 1 : 0)];
  }

  function reiniciar() {
    nodos      = [];
    caminantes = [];
    grid       = new Map();
    radioMax   = RADIO_PEGADO * 2;
    pegadoCount = 0;

    // Semilla central
    nodos.push({ x: 0, y: 0, color: PALETA[0] });
    insertarEnGrid(0);
    pegadoCount = 1;

    // Caminantes iniciales
    rellenarCaminantes();
  }

  // Spawna un caminante en el borde del circulo activo + margen
  function spawnCaminante() {
    const r     = radioMax + 20 + SW.rand(0, 10);
    const angle = SW.rand(0, SW.TAU);
    return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
  }

  function rellenarCaminantes() {
    const objetivo = Math.min(params.caminantes, MAX_PARTICULAS);
    while (caminantes.length < objetivo) {
      caminantes.push(spawnCaminante());
    }
  }

  function limiteKill(px, py) {
    // Si se va muy lejos, reinyectalo
    return Math.sqrt(px * px + py * py) > WORLD + 30;
  }

  reiniciar();

  // --- logica de simulacion ---
  return {
    controls: [
      { id: 'caminantes', label: 'Caminantes', min: 10, max: 200, step: 5,  value: 80  },
      { id: 'paso',       label: 'Paso',       min: 0.5, max: 8,  step: 0.5, value: 2.5 },
    ],
    params,

    update(dt, speed) {
      if (nodos.length >= MAX_AGREGADO) return; // agregado completo, pausa

      const dtSim   = Math.min(dt * speed, 0.1); // cap para evitar explosion
      const paso    = params.paso;
      const dist    = paso * dtSim * 60; // px por frame a 60fps

      // Ajustar numero de caminantes
      const objetivo = Math.min(params.caminantes, MAX_PARTICULAS);
      if (caminantes.length > objetivo) caminantes.length = objetivo;
      rellenarCaminantes();

      const muertos = [];

      for (let i = 0; i < caminantes.length; i++) {
        const c = caminantes[i];

        // Sub-pasos para no saltar sobre el agregado
        const subpasos = Math.max(1, Math.ceil(dist / RADIO_PEGADO));
        const subDist  = dist / subpasos;

        let pegado = false;
        for (let s = 0; s < subpasos; s++) {
          const ang = SW.rand(0, SW.TAU);
          c.x += subDist * Math.cos(ang);
          c.y += subDist * Math.sin(ang);

          if (toca(c.x, c.y)) {
            // Se pega
            const color = colorPorOrden(pegadoCount, MAX_AGREGADO);
            const idx   = nodos.length;
            nodos.push({ x: c.x, y: c.y, color });
            insertarEnGrid(idx);
            pegadoCount++;

            const r = Math.sqrt(c.x * c.x + c.y * c.y);
            if (r > radioMax) radioMax = r;

            muertos.push(i);
            pegado = true;
            break;
          }

          // Reinyectar si se escapa
          if (limiteKill(c.x, c.y)) {
            const nuevo = spawnCaminante();
            c.x = nuevo.x;
            c.y = nuevo.y;
            break;
          }
        }
      }

      // Eliminar caminantes pegados (de atras hacia adelante)
      for (let i = muertos.length - 1; i >= 0; i--) {
        caminantes.splice(muertos[i], 1);
      }

      // Rellenar huecos
      rellenarCaminantes();
    },

    draw(ctx) {
      // --- dibuja agregado ---
      const r = RADIO_PEGADO - 0.5;
      for (let i = 0; i < nodos.length; i++) {
        const n = nodos[i];
        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, SW.TAU);
        ctx.fillStyle = n.color;
        ctx.shadowColor  = n.color;
        ctx.shadowBlur   = 4;
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      // --- dibuja caminantes como puntos tenues ---
      ctx.fillStyle = 'rgba(205, 214, 244, 0.18)';
      for (let i = 0; i < caminantes.length; i++) {
        const c = caminantes[i];
        ctx.beginPath();
        ctx.arc(c.x, c.y, 1.2, 0, SW.TAU);
        ctx.fill();
      }

      // Contador en esquina
      if (nodos.length >= MAX_AGREGADO) {
        ctx.fillStyle   = '#cdd6f4';
        ctx.font        = '13px monospace';
        ctx.textAlign   = 'center';
        ctx.fillText('Agregado completo (' + nodos.length + ' nodos)', 0, WORLD - 20);
      }
    },
  };
});
