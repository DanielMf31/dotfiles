// Atractor de Lorenz: integra el sistema con RK4, proyecta (x,z) a coordenadas de mundo,
// dibuja una estela larga con degradado de color y rotacion lenta para efecto 3D.
SW.register('Lorenz', function () {

  // --- Parametros del sistema de Lorenz ---
  // sigma y beta son clasicos; rho controla el caos (rho>24.74 = caos clasico)
  const SIGMA = 10.0;
  const BETA  = 8.0 / 3.0;

  // Sub-pasos por frame: el atractor necesita pasos pequenos para precision
  const PASOS = 8;

  // Longitud maxima de la estela en puntos (cada sub-paso agrega un punto)
  const MAX_ESTELA = 1800;

  // Escala: el atractor clasico vive en [-20,20] en x, [0,50] en z aprox.
  // Centramos en z=25 y escalamos para caber en WORLD=320
  const ESCALA = 6.2;

  // Paleta: la estela recorre morado -> cian -> verde -> amarillo segun edad
  const COLORES_ESTELA = [
    '#cba6f7', // morado  (mas antiguo)
    '#89b4fa', // azul
    '#94e2d5', // cian
    '#a6e3a1', // verde
    '#f9e2af', // amarillo (mas reciente)
  ];

  const estrellas = SW.makeStars(90);

  // --- Estado de la simulacion ---
  const params = {
    rho:    28,   // parametro rho (10-50); rho~28 es el caos clasico
    velocidad: 1, // multiplicador interno de velocidad del atractor
  };

  // Posicion actual en el espacio de Lorenz
  let px, py, pz;
  // Angulo de rotacion lenta (para proyeccion pseudo-3D)
  let angulo = 0;
  // Estela: array de {x, z} ya proyectados al plano de rotacion
  let estela = [];

  function reiniciar() {
    // Condicion inicial ligeramente fuera del equilibrio trivial
    px = SW.rand(-0.5, 0.5) + 0.1;
    py = SW.rand(-0.5, 0.5) + 0.1;
    pz = SW.rand(20, 30);
    angulo = 0;
    estela = [];
  }

  reiniciar();

  // --- Derivadas del sistema de Lorenz ---
  function derivadas(x, y, z, rho) {
    return {
      dx: SIGMA * (y - x),
      dy: x * (rho - z) - y,
      dz: x * y - BETA * z,
    };
  }

  // --- Un paso RK4 ---
  function rk4(x, y, z, h, rho) {
    const k1 = derivadas(x,            y,            z,            rho);
    const k2 = derivadas(x + h*k1.dx/2, y + h*k1.dy/2, z + h*k1.dz/2, rho);
    const k3 = derivadas(x + h*k2.dx/2, y + h*k2.dy/2, z + h*k2.dz/2, rho);
    const k4 = derivadas(x + h*k3.dx, y + h*k3.dy, z + h*k3.dz, rho);

    return {
      nx: x + h * (k1.dx + 2*k2.dx + 2*k3.dx + k4.dx) / 6,
      ny: y + h * (k1.dy + 2*k2.dy + 2*k3.dy + k4.dy) / 6,
      nz: z + h * (k1.dz + 2*k2.dz + 2*k3.dz + k4.dz) / 6,
    };
  }

  // Proyecta (x, y, z) del espacio de Lorenz a coordenadas 2D de mundo.
  // Rota alrededor del eje vertical (z de mundo) usando el angulo actual.
  // El atractor esta centrado aprox en (0, 0, 25); centramos en 0.
  function proyectar(x, y, z) {
    // Coordenada horizontal: combinacion de x e y con el angulo de rotacion
    const wx = (x * Math.cos(angulo) + y * Math.sin(angulo)) * ESCALA;
    // Coordenada vertical: z centrada en 25
    const wy = -(z - 25) * ESCALA;
    return { wx, wy };
  }

  // Interpola color entre los nodos de COLORES_ESTELA segun t in [0,1]
  function colorEstela(t) {
    const n   = COLORES_ESTELA.length - 1;
    const pos = SW.clamp(t, 0, 1) * n;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    if (idx >= n) return COLORES_ESTELA[n];

    // Parsear hex a rgb
    function hexRGB(h) {
      const v = parseInt(h.slice(1), 16);
      return [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
    }
    const c0 = hexRGB(COLORES_ESTELA[idx]);
    const c1 = hexRGB(COLORES_ESTELA[idx + 1]);
    const r = Math.round(c0[0] + frac * (c1[0] - c0[0]));
    const g = Math.round(c0[1] + frac * (c1[1] - c0[1]));
    const b = Math.round(c0[2] + frac * (c1[2] - c0[2]));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  return {
    controls: [
      {
        id: 'rho',
        label: 'Rho',
        min: 10,
        max: 50,
        step: 0.5,
        value: 28,
      },
      {
        id: 'velocidad',
        label: 'Velocidad',
        min: 0.2,
        max: 4.0,
        step: 0.1,
        value: 1.0,
      },
    ],
    params,

    update(dt, speed) {
      const rho  = SW.clamp(params.rho, 1, 100);
      const vel  = SW.clamp(params.velocidad, 0.01, 10);

      // Paso de integracion total escalado por velocidad y speed global
      const dtTotal = dt * speed * vel;
      const h       = dtTotal / PASOS;

      // Guardia: si h es demasiado grande o NaN, reiniciar
      if (!isFinite(h) || Math.abs(h) > 0.5) {
        reiniciar();
        return;
      }

      for (let i = 0; i < PASOS; i++) {
        const res = rk4(px, py, pz, h, rho);

        // Guardia de explosion: el atractor no deberia superar ~200 en ninguna coordenada
        if (!isFinite(res.nx) || !isFinite(res.ny) || !isFinite(res.nz) ||
            Math.abs(res.nx) > 500 || Math.abs(res.ny) > 500 || Math.abs(res.nz) > 500) {
          reiniciar();
          return;
        }

        px = res.nx;
        py = res.ny;
        pz = res.nz;

        // Guardar punto proyectado en la estela
        const p = proyectar(px, py, pz);
        estela.push({ wx: p.wx, wy: p.wy });
        if (estela.length > MAX_ESTELA) estela.shift();
      }

      // Rotacion lenta: una vuelta completa cada ~40 s a velocidad normal
      angulo += dt * speed * vel * 0.016;
      if (angulo > SW.TAU) angulo -= SW.TAU;
    },

    draw(ctx) {
      SW.drawStars(ctx, estrellas);

      const n = estela.length;
      if (n < 2) return;

      // Dibujar la estela segmento a segmento con grosor y alpha variables
      ctx.lineCap  = 'round';
      ctx.lineJoin = 'round';

      for (let i = 1; i < n; i++) {
        const t     = i / n;          // 0 = antiguo, 1 = reciente
        const alpha = t * t * 0.85;   // fade cuadratico: extremo antiguo casi invisible
        const grosor = 0.6 + t * 1.6; // linea mas gruesa en la punta reciente

        ctx.globalAlpha = alpha;
        ctx.strokeStyle = colorEstela(t);
        ctx.lineWidth   = grosor;
        ctx.beginPath();
        ctx.moveTo(estela[i - 1].wx, estela[i - 1].wy);
        ctx.lineTo(estela[i].wx,     estela[i].wy);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;

      // Punto actual con glow
      const cabeza = estela[n - 1];
      SW.glow(ctx, cabeza.wx, cabeza.wy, 10, '#f9e2af', 'rgba(0,0,0,0)');
      SW.glow(ctx, cabeza.wx, cabeza.wy,  5, '#ffffff', 'rgba(0,0,0,0)');

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cabeza.wx, cabeza.wy, 2.2, 0, SW.TAU);
      ctx.fill();
    },
  };
});
