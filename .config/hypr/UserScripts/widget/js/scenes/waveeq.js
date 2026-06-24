SW.register('Ecuacion de Onda', function () {

  // Resolucion de la membrana (rejilla cuadrada)
  const N = 110;
  const W = SW.WORLD; // 320 unidades de mundo

  // Tamano de celda en coords de mundo
  const CELL = (W * 2) / N;

  // Buffers de desplazamiento: u (actual), u_prev (anterior)
  // Se usan arrays planos: indice = row * N + col
  let u      = new Float32Array(N * N);
  let u_prev = new Float32Array(N * N);
  let u_next = new Float32Array(N * N);

  // Imagen para dibujo rapido
  let imgData = null;
  let pixels  = null;

  // Temporizador para gotas automaticas
  let dropTimer = 0;
  const DROP_INTERVAL = 2.2; // segundos entre gotas auto

  // Flag de puntero activo dentro del canvas
  let lastMouseWorld = { x: null, y: null };

  // Parametros expuestos en controles
  const params = {
    velocidad:      180,  // c: velocidad de onda (unidades mundo / s)
    amortiguamiento: 0.012, // coef damping por paso de tiempo
  };

  // Convierte coordenadas mundo a indices de rejilla
  function worldToGrid(wx, wy) {
    const col = Math.round((wx + W) / CELL);
    const row = Math.round((wy + W) / CELL);
    return { col, row };
  }

  // Aplica una perturbacion tipo gota en la rejilla
  function addDrop(cx, cy, amplitude, radius) {
    const { col: gc, row: gr } = worldToGrid(cx, cy);
    const ri = Math.ceil(radius);
    for (let dr = -ri; dr <= ri; dr++) {
      for (let dc = -ri; dc <= ri; dc++) {
        const r = gc + dc;
        const c = gr + dr;
        if (r < 1 || r >= N - 1 || c < 1 || c >= N - 1) continue;
        const dist2 = dc * dc + dr * dr;
        if (dist2 > radius * radius) continue;
        const falloff = Math.exp(-dist2 / (radius * radius * 0.35));
        const idx = c * N + r;
        u[idx] = SW.clamp(u[idx] + amplitude * falloff, -3.0, 3.0);
      }
    }
  }

  // Inicializa la imagen offscreen al primer draw
  function ensureImage(ctx) {
    if (imgData) return;
    // Calculamos el tamano en pixeles del area de mundo visible
    // Usamos un tamano fijo para la imagen: N x N pixeles mapeados al mundo
    imgData = ctx.createImageData(N, N);
    pixels  = imgData.data;
  }

  // Mapea altura [-1,1] a color azul-cian-blanco
  function heightToColor(h) {
    const t = SW.clamp(h, -1, 1);
    let r, g, b;
    if (t >= 0) {
      if (t < 0.5) {
        // azul #89b4fa -> cian #94e2d5
        const s = t * 2;
        r = Math.round(0x89 + s * (0x94 - 0x89));
        g = Math.round(0xb4 + s * (0xe2 - 0xb4));
        b = Math.round(0xfa + s * (0xd5 - 0xfa));
      } else {
        // cian #94e2d5 -> blanco #cdd6f4
        const s = (t - 0.5) * 2;
        r = Math.round(0x94 + s * (0xcd - 0x94));
        g = Math.round(0xe2 + s * (0xd6 - 0xe2));
        b = Math.round(0xd5 + s * (0xf4 - 0xd5));
      }
    } else {
      // azul oscuro #1e2b50 -> azul #89b4fa
      const s = t + 1; // [0,1] siendo 1 = neutro
      r = Math.round(0x1e + s * (0x89 - 0x1e));
      g = Math.round(0x2b + s * (0xb4 - 0x2b));
      b = Math.round(0x50 + s * (0xfa - 0x50));
    }
    return [r, g, b];
  }

  return {
    controls: [
      { id: 'velocidad',       label: 'Velocidad onda c', min: 40,   max: 320, step: 10,   value: params.velocidad       },
      { id: 'amortiguamiento', label: 'Amortiguamiento',  min: 0.001, max: 0.08, step: 0.001, value: params.amortiguamiento },
    ],
    params,

    update(dt, speed) {
      const dtEff = Math.min(dt * speed, 0.05); // cap para estabilidad

      // c en celdas/s: convertir velocidad mundo a velocidad rejilla
      const c_world = SW.clamp(params.velocidad, 40, 320);
      const c_grid  = c_world / CELL; // celdas por segundo
      const damp    = SW.clamp(params.amortiguamiento, 0.0001, 0.1);

      // Numero de sub-pasos para estabilidad CFL: c*dt/dx <= 1/sqrt(2)
      // dx=1 celda, condicion: c_grid * dt_sub <= 0.70
      const dt_sub_max = 0.70 / Math.max(c_grid, 1);
      const steps = Math.ceil(dtEff / dt_sub_max);
      const dt_sub = dtEff / steps;

      const r2 = c_grid * c_grid * dt_sub * dt_sub; // (c*dt)^2

      for (let s = 0; s < steps; s++) {
        // Paso de diferencias finitas: esquema explicito leapfrog
        for (let row = 1; row < N - 1; row++) {
          for (let col = 1; col < N - 1; col++) {
            const idx  = row * N + col;
            const laplacian =
              u[idx - N] + u[idx + N] +
              u[idx - 1] + u[idx + 1] -
              4 * u[idx];
            // Nuevo valor: 2*u - u_prev + r2*laplacian - damp*(u - u_prev)
            let val = 2 * u[idx] - u_prev[idx]
                      + r2 * laplacian
                      - damp * (u[idx] - u_prev[idx]);
            // Clamp para evitar divergencia
            u_next[idx] = SW.clamp(val, -3.0, 3.0);
          }
        }

        // Condicion de frontera: bordes fijos en 0 (membrana sujeta)
        // (los bordes ya son 0 por defecto al no actualizarse)

        // Rotar buffers
        const tmp = u_prev;
        u_prev = u;
        u = u_next;
        u_next = tmp;
      }

      // Gota automatica
      dropTimer += dt * speed;
      if (dropTimer >= DROP_INTERVAL) {
        dropTimer = 0;
        const margin = W * 0.6;
        const gx = SW.rand(-margin, margin);
        const gy = SW.rand(-margin, margin);
        addDrop(gx, gy, SW.rand(0.8, 1.5), SW.rand(3, 7));
      }

      // Gota por raton si esta dentro del canvas y se mueve
      const mx = SW.worldMouse.x;
      const my = SW.worldMouse.y;
      if (SW.mouse.x >= 0) {
        const moved = lastMouseWorld.x !== mx || lastMouseWorld.y !== my;
        if (moved) {
          addDrop(mx, my, 1.2, 5);
          lastMouseWorld.x = mx;
          lastMouseWorld.y = my;
        }
      } else {
        lastMouseWorld.x = null;
        lastMouseWorld.y = null;
      }
    },

    draw(ctx) {
      ensureImage(ctx);

      // Rellenar pixeles de la imagen con los colores de la membrana
      for (let row = 0; row < N; row++) {
        for (let col = 0; col < N; col++) {
          const idx = row * N + col;
          const h = u[idx];
          const [r, g, b] = heightToColor(h);
          // Alpha: mas opaco en crestas y valles
          const alpha = Math.round(180 + 75 * Math.abs(SW.clamp(h, -1, 1)));
          const pi = (row * N + col) * 4;
          pixels[pi]     = r;
          pixels[pi + 1] = g;
          pixels[pi + 2] = b;
          pixels[pi + 3] = alpha;
        }
      }

      // Dibujar imagen escalada al area de mundo
      // ctx esta en coordenadas mundo; creamos un canvas temporal o usamos drawImage con escala
      // Necesitamos un ImageBitmap o OffscreenCanvas; usamos putImageData en (0,0) del ctx
      // pero primero debemos resetear la transformacion
      ctx.save();

      // Resetear transformacion para dibujar en pixeles del canvas subyacente
      // Necesitamos saber el mapeo mundo->px. El harness usa ctx.setTransform antes de draw.
      // Estrategia: guardamos la transformacion actual, la invertimos para saber la escala,
      // luego dibujamos con drawImage a traves de un OffscreenCanvas.
      const transform = ctx.getTransform();
      const scaleX = transform.a; // px por unidad mundo
      const scaleY = transform.d;

      // Crear OffscreenCanvas con la imagen N x N y escalarla
      const oc = new OffscreenCanvas(N, N);
      const octx = oc.getContext('2d');
      octx.putImageData(imgData, 0, 0);

      // Dibujar en coords mundo: la membrana ocupa [-W, W] x [-W, W]
      ctx.drawImage(oc, -W, -W, W * 2, W * 2);

      ctx.restore();

      // Borde sutil de la membrana
      ctx.strokeStyle = 'rgba(137, 180, 250, 0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-W, -W, W * 2, W * 2);

      // Indicador del cursor si esta dentro
      if (SW.mouse.x >= 0) {
        const mx = SW.worldMouse.x;
        const my = SW.worldMouse.y;
        SW.glow(ctx, mx, my, 12, '#94e2d5', '#89b4fa');
        ctx.beginPath();
        ctx.arc(mx, my, 3, 0, SW.TAU);
        ctx.fillStyle = '#cdd6f4';
        ctx.fill();
      }
    },
  };
});
