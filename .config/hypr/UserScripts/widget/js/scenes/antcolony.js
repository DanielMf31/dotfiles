SW.register('Hormigas', function () {
  // --- Parametros de la simulacion ---
  const params = {
    numHormigas: 60,
    evaporacion: 0.3,
  };

  // --- Constantes de mundo ---
  const R = SW.WORLD; // ~320
  const GRID = 80;    // celdas de la rejilla de feromona (bajo para eficiencia)
  const CELL = (R * 2) / GRID;

  // --- Estado ---
  let hormigas = [];
  let feromona;   // Float32Array GRID*GRID
  let comidas = [];
  const N_COMIDA = 6;

  // Velocidad y sensores de las hormigas (en unidades de mundo)
  const VEL = 60;       // px/s
  const SENSOR_DIST = 18;
  const SENSOR_ANG = Math.PI / 4;
  const GIRO_MAX = Math.PI * 0.6;
  const FEROMONA_DEPOSITO = 2.5;
  const FEROMONA_MAX = 10;

  // Colores Catppuccin
  const C_NIDO    = '#cba6f7';
  const C_HORMIGA = '#f38ba8';
  const C_COMIDA  = '#a6e3a1';
  const C_FEROMONA = '#89b4fa';

  // --- Utilidades de rejilla ---
  function wToG(v) {
    return Math.floor((v + R) / CELL);
  }

  function feromAt(gx, gy) {
    if (gx < 0 || gx >= GRID || gy < 0 || gy >= GRID) return 0;
    return feromona[gy * GRID + gx];
  }

  function feromAdd(wx, wy, v) {
    const gx = wToG(wx);
    const gy = wToG(wy);
    if (gx < 0 || gx >= GRID || gy < 0 || gy >= GRID) return;
    const idx = gy * GRID + gx;
    feromona[idx] = Math.min(FEROMONA_MAX, feromona[idx] + v);
  }

  // Muestrea feromona en direccion angulo desde posicion dada
  function sensorFeromona(x, y, ang) {
    const sx = x + Math.cos(ang) * SENSOR_DIST;
    const sy = y + Math.sin(ang) * SENSOR_DIST;
    return feromAt(wToG(sx), wToG(sy));
  }

  // --- Inicializacion ---
  function crearComidas() {
    comidas = [];
    for (let i = 0; i < N_COMIDA; i++) {
      const ang = SW.TAU * i / N_COMIDA + SW.rand(0, 0.3);
      const d   = SW.rand(R * 0.38, R * 0.72);
      comidas.push({ x: Math.cos(ang) * d, y: Math.sin(ang) * d, radio: 14 });
    }
  }

  function crearHormiga() {
    return {
      x: 0, y: 0,
      ang: SW.rand(0, SW.TAU),
      tieneComida: false,
      vida: 0,   // tiempo total viva (para evitar bucles infinitos)
    };
  }

  function init() {
    feromona = new Float32Array(GRID * GRID);
    crearComidas();
    hormigas = [];
    for (let i = 0; i < params.numHormigas; i++) {
      hormigas.push(crearHormiga());
    }
  }

  init();

  // --- Ajustar numero de hormigas al slider ---
  function syncHormigas() {
    const n = Math.round(params.numHormigas);
    while (hormigas.length < n) hormigas.push(crearHormiga());
    if (hormigas.length > n) hormigas.length = n;
  }

  // --- Update ---
  function update(dt, speed) {
    const adt = Math.min(dt * speed, 0.05); // cap para robustez
    syncHormigas();

    // Evaporacion de feromonas
    const evap = Math.pow(1 - params.evaporacion, adt);
    for (let i = 0; i < feromona.length; i++) {
      feromona[i] *= evap;
      if (feromona[i] < 0.01) feromona[i] = 0;
    }

    for (let i = 0; i < hormigas.length; i++) {
      const h = hormigas[i];
      h.vida += adt;

      // Reiniciar si lleva demasiado tiempo perdida (evita bucles infinitos)
      if (h.vida > 60) {
        hormigas[i] = crearHormiga();
        continue;
      }

      if (!h.tieneComida) {
        // --- Exploracion: buscar comida ---
        // Comprobar si toca alguna fuente de comida
        for (let c = 0; c < comidas.length; c++) {
          const dx = h.x - comidas[c].x;
          const dy = h.y - comidas[c].y;
          if (dx * dx + dy * dy < comidas[c].radio * comidas[c].radio) {
            h.tieneComida = true;
            // Girar hacia el nido
            h.ang = Math.atan2(-h.y, -h.x) + SW.rand(-0.3, 0.3);
            break;
          }
        }

        if (!h.tieneComida) {
          // Seguir feromona de regreso (color de vuelta) con un poco de azar
          const fC  = sensorFeromona(h.x, h.y, h.ang);
          const fL  = sensorFeromona(h.x, h.y, h.ang - SENSOR_ANG);
          const fR  = sensorFeromona(h.x, h.y, h.ang + SENSOR_ANG);

          if (fL > fC && fL > fR) {
            h.ang -= SW.rand(0, GIRO_MAX * 0.5);
          } else if (fR > fC && fR > fL) {
            h.ang += SW.rand(0, GIRO_MAX * 0.5);
          } else {
            // Giro aleatorio pequeno
            h.ang += SW.rand(-GIRO_MAX * 0.25, GIRO_MAX * 0.25);
          }
        }
      } else {
        // --- Vuelta al nido depositando feromona ---
        feromAdd(h.x, h.y, FEROMONA_DEPOSITO * adt * 60);

        const dx = -h.x;
        const dy = -h.y;
        const dist2 = dx * dx + dy * dy;

        if (dist2 < 12 * 12) {
          // Llego al nido
          h.tieneComida = false;
          h.vida = 0;
          h.ang = SW.rand(0, SW.TAU);
        } else {
          // Navegar hacia el nido con algo de ruido
          const angNido = Math.atan2(dy, dx);
          let diff = angNido - h.ang;
          // Normalizar diff a [-PI, PI]
          while (diff >  Math.PI) diff -= SW.TAU;
          while (diff < -Math.PI) diff += SW.TAU;
          h.ang += SW.clamp(diff, -GIRO_MAX * adt * 3, GIRO_MAX * adt * 3);
          h.ang += SW.rand(-0.05, 0.05);
        }
      }

      // Mover
      h.x += Math.cos(h.ang) * VEL * adt;
      h.y += Math.sin(h.ang) * VEL * adt;

      // Rebotar en los limites del mundo
      if (h.x < -R || h.x > R || h.y < -R || h.y > R) {
        h.x = SW.clamp(h.x, -R + 1, R - 1);
        h.y = SW.clamp(h.y, -R + 1, R - 1);
        h.ang += Math.PI + SW.rand(-0.4, 0.4);
      }
    }
  }

  // --- Draw ---
  function draw(ctx) {
    // Dibujar mapa de feromona como overlay de celdas
    for (let gy = 0; gy < GRID; gy++) {
      for (let gx = 0; gx < GRID; gx++) {
        const v = feromona[gy * GRID + gx];
        if (v < 0.05) continue;
        const wx = -R + gx * CELL;
        const wy = -R + gy * CELL;
        const alpha = Math.min(1, v / FEROMONA_MAX) * 0.55;
        ctx.fillStyle = C_FEROMONA;
        ctx.globalAlpha = alpha;
        ctx.fillRect(wx, wy, CELL + 0.5, CELL + 0.5);
      }
    }
    ctx.globalAlpha = 1;

    // Dibujar fuentes de comida
    for (let c = 0; c < comidas.length; c++) {
      const fc = comidas[c];
      ctx.save();
      ctx.shadowColor = C_COMIDA;
      ctx.shadowBlur  = 12;
      ctx.fillStyle   = C_COMIDA;
      ctx.beginPath();
      ctx.arc(fc.x, fc.y, fc.radio, 0, SW.TAU);
      ctx.fill();
      ctx.restore();
    }

    // Dibujar nido
    SW.glow(ctx, 0, 0, 22, C_NIDO, 'rgba(203,166,247,0)');
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, SW.TAU);
    ctx.fillStyle = C_NIDO;
    ctx.fill();

    // Dibujar hormigas
    for (let i = 0; i < hormigas.length; i++) {
      const h = hormigas[i];
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(h.ang);

      if (h.tieneComida) {
        // Brillo verde cuando lleva comida
        ctx.shadowColor = C_COMIDA;
        ctx.shadowBlur  = 6;
      } else {
        ctx.shadowColor = C_HORMIGA;
        ctx.shadowBlur  = 3;
      }

      // Cuerpo: elipse pequena
      ctx.fillStyle = h.tieneComida ? C_COMIDA : C_HORMIGA;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4, 2, 0, 0, SW.TAU);
      ctx.fill();

      ctx.restore();
    }
  }

  return {
    controls: [
      { id: 'numHormigas', label: 'Hormigas', min: 20, max: 150, step: 1,  value: 60  },
      { id: 'evaporacion', label: 'Evaporacion', min: 0.02, max: 0.95, step: 0.01, value: 0.3 },
    ],
    params,
    update,
    draw,
  };
});
