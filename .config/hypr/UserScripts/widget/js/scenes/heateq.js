SW.register('Ecuacion del Calor', function () {
  // Rejilla de diferencias finitas para u_t = alpha*(u_xx + u_yy)
  const N = 90; // celdas por lado (90x90)
  const params = {
    alpha: 40,      // difusividad termica (1-100, escala interna)
    intensidad: 70, // intensidad del foco de raton y focos fijos (1-100)
  };

  // Grilla activa y buffer de trabajo
  let u    = new Float32Array(N * N);
  let uNew = new Float32Array(N * N);

  // Mapa de color: frio (azul) -> calido (cian/verde) -> caliente (amarillo/rojo)
  // Temperatura normalizada [0..1]
  // Pre-computamos la paleta como tabla de 256 colores RGB
  const PALETA_N = 256;
  const paletaR  = new Uint8Array(PALETA_N);
  const paletaG  = new Uint8Array(PALETA_N);
  const paletaB  = new Uint8Array(PALETA_N);

  function lerp(a, b, t) { return a + (b - a) * t; }

  // Puntos de la rampa: [0] azul frio -> [0.25] cian -> [0.5] verde -> [0.75] amarillo -> [1] rojo/naranja
  const rampas = [
    { t: 0.00, r:  30, g:  60, b: 160 }, // azul frio
    { t: 0.20, r:  50, g: 150, b: 220 }, // azul claro
    { t: 0.40, r: 100, g: 210, b: 180 }, // cian
    { t: 0.60, r: 166, g: 227, b: 100 }, // verde
    { t: 0.75, r: 249, g: 226, b: 100 }, // amarillo
    { t: 0.90, r: 250, g: 150, b:  60 }, // naranja
    { t: 1.00, r: 220, g:  50, b:  50 }, // rojo caliente
  ];

  for (let i = 0; i < PALETA_N; i++) {
    const t = i / (PALETA_N - 1);
    // Buscar segmento
    let seg = rampas.length - 2;
    for (let k = 0; k < rampas.length - 1; k++) {
      if (t <= rampas[k + 1].t) { seg = k; break; }
    }
    const a = rampas[seg];
    const b = rampas[seg + 1];
    const tf = (t - a.t) / (b.t - a.t + 1e-9);
    paletaR[i] = Math.round(lerp(a.r, b.r, tf));
    paletaG[i] = Math.round(lerp(a.g, b.g, tf));
    paletaB[i] = Math.round(lerp(a.b, b.b, tf));
  }

  // Focos fijos: bordes/esquinas
  // formato: { i, j, valor } donde valor en [-1..1]; positivo=calor, negativo=frio
  const focosEstaticos = [
    { i: 5,      j: 5,      v: 1.0  }, // esquina superior-izquierda: foco caliente
    { i: N - 6,  j: N - 6,  v: 1.0  }, // esquina inferior-derecha: foco caliente
    { i: 5,      j: N - 6,  v: -0.8 }, // esquina inferior-izquierda: foco frio
    { i: N - 6,  j: 5,      v: -0.8 }, // esquina superior-derecha: foco frio
    { i: N >> 1, j: 5,      v: 0.6  }, // borde superior centro: semi-caliente
    { i: N >> 1, j: N - 6,  v: -0.6 }, // borde inferior centro: semi-frio
  ];

  function inicializar() {
    u.fill(0);
    uNew.fill(0);
    // Semilla inicial suave con los focos estaticos
    for (const f of focosEstaticos) {
      const radio = 8;
      for (let dj = -radio; dj <= radio; dj++) {
        for (let di = -radio; di <= radio; di++) {
          const r2 = di * di + dj * dj;
          if (r2 > radio * radio) continue;
          const ii = SW.clamp(f.i + di, 0, N - 1);
          const jj = SW.clamp(f.j + dj, 0, N - 1);
          u[jj * N + ii] += f.v * Math.exp(-r2 / (radio * 0.6));
        }
      }
    }
    // Clamp inicial
    for (let k = 0; k < u.length; k++) {
      u[k] = SW.clamp(u[k], -1, 1);
    }
  }

  inicializar();

  // ImageData para dibujado eficiente
  let imgData = null; // se crea en el primer draw
  let imgW = 0;
  let imgH = 0;

  // Conversion celda -> coordenada mundo
  // El area de dibujo es [-LADO, LADO] x [-LADO, LADO]
  const LADO = 290;
  const CELDA = (LADO * 2) / N; // tamano de celda en px mundo

  function celdaAMundo(i, j) {
    return {
      x: -LADO + (i + 0.5) * CELDA,
      y: -LADO + (j + 0.5) * CELDA,
    };
  }

  function mundoACelda(wx, wy) {
    return {
      i: Math.floor((wx + LADO) / CELDA),
      j: Math.floor((wy + LADO) / CELDA),
    };
  }

  // Control de estabilidad: dt_max = h^2 / (4*alpha_real)
  // h=1 (normalizado), alpha_real variable
  // Usamos sub-pasos para garantizar estabilidad

  return {
    controls: [
      {
        id: 'alpha',
        label: 'Difusividad',
        min: 1,
        max: 100,
        step: 1,
        value: 40,
      },
      {
        id: 'intensidad',
        label: 'Intensidad focos',
        min: 1,
        max: 100,
        step: 1,
        value: 70,
      },
    ],
    params,

    update(dt, speed) {
      // alpha normalizado: 0.01 .. 0.24 (limite de estabilidad < 0.25 con h=1)
      const alphaReal = SW.clamp(params.alpha / 100, 0.01, 1.0) * 0.22;
      const intensF   = SW.clamp(params.intensidad / 100, 0.01, 1.0);

      // dt simulado total
      const dtSim = Math.min(dt * speed, 0.05);

      // Paso temporal estable: dt_max = 0.5 * h^2 / (4 * alpha) = 1 / (8*alpha) con h=1
      const dtMax  = 0.24 / (4 * alphaReal * N * N / (LADO * 2) * (LADO * 2) / (N * N));
      // Simplificado: usamos h = 1/N normalizado
      // dt_max = h^2 / (4*alpha) = (1/N)^2 / (4*alpha)
      const h      = 1.0 / N;
      const dtStep = SW.clamp((h * h) / (4 * alphaReal) * 0.9, 1e-6, 0.02);
      const pasos  = Math.max(1, Math.ceil(dtSim / dtStep));
      const dtEfec = dtSim / pasos;

      for (let paso = 0; paso < pasos; paso++) {
        // Difusion: laplaciano con diferencias finitas centradas, bordes con Neumann (derivada=0)
        for (let j = 0; j < N; j++) {
          for (let i = 0; i < N; i++) {
            const c = j * N + i;
            const uC = u[c];

            // Vecinos con reflejo de Neumann en borde
            const uE = i < N - 1 ? u[c + 1]     : uC;
            const uW = i > 0     ? u[c - 1]     : uC;
            const uS = j < N - 1 ? u[c + N]     : uC;
            const uN = j > 0     ? u[c - N]     : uC;

            const lap = (uE + uW + uS + uN - 4 * uC) * (N * N); // h=1/N => 1/h^2 = N^2
            uNew[c] = uC + alphaReal * lap * dtEfec;
          }
        }

        // Aplicar focos estaticos (condiciones de contorno tipo Dirichlet suave)
        for (const f of focosEstaticos) {
          const radio = 5;
          for (let dj = -radio; dj <= radio; dj++) {
            for (let di = -radio; di <= radio; di++) {
              const r2 = di * di + dj * dj;
              if (r2 > radio * radio) continue;
              const ii = SW.clamp(f.i + di, 0, N - 1);
              const jj = SW.clamp(f.j + dj, 0, N - 1);
              const idx = jj * N + ii;
              const w   = Math.exp(-r2 / 8);
              // Empujar suavemente hacia el valor objetivo
              uNew[idx] += (f.v * intensF - uNew[idx]) * w * 0.3;
            }
          }
        }

        // Foco de raton: anadir calor donde esta el cursor
        const mx = SW.worldMouse.x;
        const my = SW.worldMouse.y;
        if (mx !== -1 && Math.abs(mx) <= LADO && Math.abs(my) <= LADO) {
          const cm = mundoACelda(mx, my);
          const radio = 6;
          for (let dj = -radio; dj <= radio; dj++) {
            for (let di = -radio; di <= radio; di++) {
              const r2 = di * di + dj * dj;
              if (r2 > radio * radio) continue;
              const ii = SW.clamp(cm.i + di, 0, N - 1);
              const jj = SW.clamp(cm.j + dj, 0, N - 1);
              const idx = jj * N + ii;
              const w   = Math.exp(-r2 / (radio * 0.5));
              uNew[idx] += intensF * 0.8 * w * dtEfec * 15;
            }
          }
        }

        // Clamp y NaN guard
        for (let k = 0; k < uNew.length; k++) {
          if (!isFinite(uNew[k])) uNew[k] = 0;
          uNew[k] = SW.clamp(uNew[k], -1, 1);
        }

        // Intercambiar buffers
        const tmp = u;
        u    = uNew;
        uNew = tmp;
      }
    },

    draw(ctx) {
      // Crear ImageData si es la primera vez o cambio de tamano
      // Usamos una imagen de N x N y la escalamos al canvas
      if (!imgData || imgW !== N || imgH !== N) {
        imgData = ctx.createImageData(N, N);
        imgW    = N;
        imgH    = N;
      }

      const d = imgData.data;
      for (let k = 0; k < N * N; k++) {
        // Normalizar [-1..1] -> [0..1]
        const t   = SW.clamp((u[k] + 1) * 0.5, 0, 1);
        const idx = Math.floor(t * (PALETA_N - 1));
        const p4  = k * 4;
        d[p4]     = paletaR[idx];
        d[p4 + 1] = paletaG[idx];
        d[p4 + 2] = paletaB[idx];
        d[p4 + 3] = 255;
      }

      // Guardar transform, resetear a pixeles para putImageData, luego restaurar
      ctx.save();
      // Obtener la transformacion actual para escalar la imagen al area mundo
      // putImageData no respeta transform, asi que usamos drawImage via OffscreenCanvas o
      // un canvas auxiliar. Alternativa: salvar a canvas temporal y drawImage.

      // Creamos un canvas temporal de N x N la primera vez
      if (!this._tmpCanvas) {
        this._tmpCanvas = document.createElement('canvas');
        this._tmpCanvas.width  = N;
        this._tmpCanvas.height = N;
        this._tmpCtx = this._tmpCanvas.getContext('2d');
      }
      this._tmpCtx.putImageData(imgData, 0, 0);

      // Dibujar imagen escalada al area mundo [-LADO..LADO] x [-LADO..LADO]
      ctx.drawImage(this._tmpCanvas, -LADO, -LADO, LADO * 2, LADO * 2);

      // Borde de la placa
      ctx.strokeStyle = '#6c7086';
      ctx.lineWidth   = 2;
      ctx.strokeRect(-LADO, -LADO, LADO * 2, LADO * 2);

      // Indicadores de los focos fijos (circulos con glow)
      const coloresF = ['#f38ba8', '#f38ba8', '#89b4fa', '#89b4fa', '#fab387', '#94e2d5'];
      for (let fi = 0; fi < focosEstaticos.length; fi++) {
        const f  = focosEstaticos[fi];
        const wp = celdaAMundo(f.i, f.j);
        const col = coloresF[fi] || '#cdd6f4';
        SW.glow(ctx, wp.x, wp.y, 10, col, col);
        ctx.beginPath();
        ctx.arc(wp.x, wp.y, 5, 0, SW.TAU);
        ctx.fillStyle = col;
        ctx.fill();
      }

      // Indicador del cursor si esta dentro
      const mx = SW.worldMouse.x;
      const my = SW.worldMouse.y;
      if (mx !== -1 && Math.abs(mx) <= LADO && Math.abs(my) <= LADO) {
        SW.glow(ctx, mx, my, 18, '#f9e2af', '#fab38766');
        ctx.beginPath();
        ctx.arc(mx, my, 7, 0, SW.TAU);
        ctx.strokeStyle = '#f9e2af';
        ctx.lineWidth   = 1.5;
        ctx.stroke();
      }

      // Leyenda de temperatura
      const lx = LADO + 8;
      const ly = -LADO;
      const lh = LADO * 2;
      const lw = 12;
      if (lx + lw < SW.WORLD) {
        // Barra de color vertical
        const grad = ctx.createLinearGradient(0, ly, 0, ly + lh);
        grad.addColorStop(0,    '#dc3232'); // caliente arriba
        grad.addColorStop(0.25, '#fab387');
        grad.addColorStop(0.5,  '#a6e3a1');
        grad.addColorStop(0.75, '#94e2d5');
        grad.addColorStop(1,    '#1e3ca0'); // frio abajo
        ctx.fillStyle = grad;
        ctx.fillRect(lx, ly, lw, lh);
        ctx.strokeStyle = '#6c7086';
        ctx.lineWidth   = 1;
        ctx.strokeRect(lx, ly, lw, lh);

        ctx.font      = '10px monospace';
        ctx.fillStyle = '#cdd6f4';
        ctx.textAlign = 'left';
        ctx.fillText('hot', lx + lw + 3, ly + 10);
        ctx.fillText('cold', lx + lw + 3, ly + lh);
      }

      // Titulo
      ctx.font      = 'bold 13px monospace';
      ctx.fillStyle = '#cdd6f4';
      ctx.shadowColor  = '#cba6f7';
      ctx.shadowBlur   = 8;
      ctx.textAlign    = 'center';
      ctx.fillText('Ecuacion del Calor  u_t = α∇²u', 0, -LADO - 14);
      ctx.shadowBlur = 0;

      ctx.restore();
    },
  };
});
