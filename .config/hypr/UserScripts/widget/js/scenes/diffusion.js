SW.register('Difusion', function () {
  // --- Parametros controlables ---
  const params = {
    numParticulas: 200,  // numero total de particulas (mitad por lado)
    temperatura: 50,     // velocidad base (1-100)
    barrera: 1,          // 1 = barrera activa, 0 = sin barrera (toggle via slider 0/1)
  };

  // --- Estado interno ---
  const RADIO = 4;           // radio visual de cada particula
  const MEDIO = 280;         // mitad del ancho de la caja (caja: -MEDIO..+MEDIO x -MEDIO..+MEDIO)
  const ALTO  = 240;         // semialtura de la caja
  const GROSOR_BARRERA = 6;  // grosor visual de la pared central

  let particulas = [];
  let mezcla = 0;            // porcentaje [0..100] de mezcla

  // Colores Catppuccin
  const COL_IZQ  = '#89b4fa'; // azul - lado izquierdo (origen)
  const COL_DER  = '#f38ba8'; // rosa - lado derecho (origen)
  const COL_CAJA = '#6c7086'; // gris para las paredes
  const COL_BAR  = '#f9e2af'; // amarillo para la barrera
  const COL_TEXT = '#cdd6f4';

  function crearParticula(lado) {
    // lado: -1 = izquierda, +1 = derecha
    const margen = RADIO + 2;
    const xMin = lado === -1 ? -MEDIO + margen : margen;
    const xMax = lado === -1 ? -margen         : MEDIO - margen;
    return {
      x: SW.rand(xMin, xMax),
      y: SW.rand(-ALTO + margen, ALTO - margen),
      vx: SW.rand(-1, 1),
      vy: SW.rand(-1, 1),
      color: lado === -1 ? COL_IZQ : COL_DER,
      lado0: lado, // lado de origen (para calcular mezcla)
    };
  }

  function inicializar() {
    particulas = [];
    const n = Math.max(10, Math.min(400, Math.round(params.numParticulas)));
    const mitad = Math.floor(n / 2);
    for (let i = 0; i < mitad; i++) particulas.push(crearParticula(-1));
    for (let i = 0; i < n - mitad; i++) particulas.push(crearParticula(+1));
    // Normalizacion de velocidades
    normalizarVelocidades();
  }

  function velocidadBase() {
    // temperatura 1..100 => velocidad 20..200 unidades/seg
    return 20 + (params.temperatura / 100) * 180;
  }

  function normalizarVelocidades() {
    const vb = velocidadBase();
    for (const p of particulas) {
      // direccion aleatoria, magnitud = vb
      const ang = SW.rand(0, SW.TAU);
      p.vx = Math.cos(ang) * vb;
      p.vy = Math.sin(ang) * vb;
    }
  }

  // Inicializacion en primera carga
  inicializar();

  // Guarda cuantas particulas habia la ultima vez para detectar cambio
  let _ultimoN = params.numParticulas;
  let _ultimaTemp = params.temperatura;

  return {
    controls: [
      {
        id: 'numParticulas',
        label: 'Particulas',
        min: 20,
        max: 400,
        step: 10,
        value: 200,
      },
      {
        id: 'temperatura',
        label: 'Temperatura',
        min: 1,
        max: 100,
        step: 1,
        value: 50,
      },
      {
        id: 'barrera',
        label: 'Barrera (0=quitar)',
        min: 0,
        max: 1,
        step: 1,
        value: 1,
      },
    ],
    params,

    update(dt, speed) {
      // Detectar cambio de N => reinicializar
      const nAhora = Math.round(params.numParticulas);
      if (nAhora !== _ultimoN) {
        _ultimoN = nAhora;
        inicializar();
      }

      // Detectar cambio de temperatura => reescalar velocidades
      if (params.temperatura !== _ultimaTemp) {
        _ultimaTemp = params.temperatura;
        const vb = velocidadBase();
        for (const p of particulas) {
          const mag = Math.sqrt(p.vx * p.vx + p.vy * p.vy) || 1;
          p.vx = (p.vx / mag) * vb;
          p.vy = (p.vy / mag) * vb;
        }
      }

      const hayBarrera = params.barrera >= 0.5;
      const dtsim = Math.min(dt * speed, 0.05); // maximo 50ms simulados por frame

      // Limites de la caja
      const xMin = -MEDIO + RADIO;
      const xMax =  MEDIO - RADIO;
      const yMin = -ALTO  + RADIO;
      const yMax =  ALTO  - RADIO;

      for (const p of particulas) {
        p.x += p.vx * dtsim;
        p.y += p.vy * dtsim;

        // Rebote con paredes de la caja
        if (p.x < xMin) { p.x = xMin; p.vx = Math.abs(p.vx); }
        if (p.x > xMax) { p.x = xMax; p.vx = -Math.abs(p.vx); }
        if (p.y < yMin) { p.y = yMin; p.vy = Math.abs(p.vy); }
        if (p.y > yMax) { p.y = yMax; p.vy = -Math.abs(p.vy); }

        // Rebote con barrera central (x en [-GROSOR_BARRERA/2 .. +GROSOR_BARRERA/2])
        if (hayBarrera) {
          const mitadGrosor = GROSOR_BARRERA / 2 + RADIO;
          if (p.x > -mitadGrosor && p.x < mitadGrosor) {
            if (p.vx < 0) {
              // venia de la derecha, la empujamos de vuelta a la derecha
              p.x = mitadGrosor;
              p.vx = Math.abs(p.vx);
            } else {
              // venia de la izquierda
              p.x = -mitadGrosor;
              p.vx = -Math.abs(p.vx);
            }
          }
        }

        // Pequena perturbacion termica para evitar estados estacionarios perfectos
        const ruido = velocidadBase() * 0.05;
        p.vx += SW.rand(-ruido, ruido);
        p.vy += SW.rand(-ruido, ruido);

        // Limitar velocidad maxima para robustez
        const vmax = velocidadBase() * 2;
        const vm2 = p.vx * p.vx + p.vy * p.vy;
        if (vm2 > vmax * vmax) {
          const escala = vmax / Math.sqrt(vm2);
          p.vx *= escala;
          p.vy *= escala;
        }

        // Nan guard
        if (!isFinite(p.x) || !isFinite(p.y)) {
          p.x = SW.rand(-MEDIO * 0.4, MEDIO * 0.4);
          p.y = SW.rand(-ALTO * 0.4, ALTO * 0.4);
          const ang = SW.rand(0, SW.TAU);
          const vb = velocidadBase();
          p.vx = Math.cos(ang) * vb;
          p.vy = Math.sin(ang) * vb;
        }
      }

      // Calcular porcentaje de mezcla:
      // mezcla = fraccion de particulas que estan en el lado contrario a su origen
      let mezcladas = 0;
      for (const p of particulas) {
        const ladoActual = p.x < 0 ? -1 : 1;
        if (ladoActual !== p.lado0) mezcladas++;
      }
      mezcla = particulas.length > 0 ? (mezcladas / particulas.length) * 100 : 0;
    },

    draw(ctx) {
      const hayBarrera = params.barrera >= 0.5;

      // --- Caja exterior ---
      ctx.save();
      ctx.strokeStyle = COL_CAJA;
      ctx.lineWidth = 3;
      ctx.strokeRect(-MEDIO, -ALTO, MEDIO * 2, ALTO * 2);

      // Fondo semitransparente de la caja
      ctx.fillStyle = 'rgba(30,30,46,0.55)';
      ctx.fillRect(-MEDIO, -ALTO, MEDIO * 2, ALTO * 2);
      ctx.restore();

      // --- Barrera central ---
      if (hayBarrera) {
        ctx.save();
        ctx.fillStyle = COL_BAR;
        ctx.shadowColor = COL_BAR;
        ctx.shadowBlur = 8;
        ctx.fillRect(-GROSOR_BARRERA / 2, -ALTO, GROSOR_BARRERA, ALTO * 2);
        ctx.restore();
      }

      // --- Particulas ---
      for (const p of particulas) {
        ctx.save();
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, RADIO, 0, SW.TAU);
        ctx.fill();
        ctx.restore();
      }

      // --- HUD: porcentaje de mezcla ---
      const pctStr = mezcla.toFixed(1) + '% mezcla';
      ctx.save();
      ctx.font = 'bold 18px monospace';
      ctx.fillStyle = COL_TEXT;
      ctx.shadowColor = '#cba6f7';
      ctx.shadowBlur = 10;
      ctx.textAlign = 'center';
      ctx.fillText(pctStr, 0, -ALTO - 16);
      ctx.restore();

      // --- Leyenda de colores ---
      const lblY = ALTO + 18;
      ctx.save();
      ctx.font = '13px monospace';
      ctx.textAlign = 'center';

      ctx.fillStyle = COL_IZQ;
      ctx.shadowColor = COL_IZQ;
      ctx.shadowBlur = 6;
      ctx.fillText('Gas A', -MEDIO / 2, lblY);

      ctx.fillStyle = COL_DER;
      ctx.shadowColor = COL_DER;
      ctx.shadowBlur = 6;
      ctx.fillText('Gas B', MEDIO / 2, lblY);

      ctx.restore();

      // --- Barra de progreso de mezcla ---
      const bw = MEDIO * 1.4;
      const bh = 8;
      const bx = -bw / 2;
      const by = ALTO + 28;
      ctx.save();
      // fondo
      ctx.fillStyle = '#313244';
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 4);
      ctx.fill();
      // relleno
      const fill = SW.clamp(mezcla / 100, 0, 1) * bw;
      if (fill > 0) {
        ctx.fillStyle = '#cba6f7';
        ctx.shadowColor = '#cba6f7';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.roundRect(bx, by, fill, bh, 4);
        ctx.fill();
      }
      ctx.restore();
    },
  };
});
