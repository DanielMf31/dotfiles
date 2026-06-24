SW.register('Ondas', function () {

  // Resolucion de la rejilla (filas x columnas)
  const COLS = 80;
  const ROWS = 80;
  const W = SW.WORLD; // 320

  // Tamano de cada celda en coordenadas de mundo
  const cellW = (W * 2) / COLS;
  const cellH = (W * 2) / ROWS;

  const params = {
    separacion: 120, // distancia entre los dos focos (la mitad a cada lado del centro)
    longitud:    60, // longitud de onda en unidades de mundo
  };

  let fase = 0; // fase temporal que avanza con el tiempo

  return {
    controls: [
      { id: 'separacion', label: 'Separacion focos', min: 20, max: 280, step: 5,  value: params.separacion },
      { id: 'longitud',   label: 'Longitud de onda',  min: 20, max: 160, step: 5,  value: params.longitud   },
    ],
    params,

    update(dt, speed) {
      // Avance de fase: velocidad de propagacion de ~120 unidades/s
      const vel = 120;
      const lambda = Math.max(params.longitud, 1);
      const omega  = (SW.TAU * vel) / lambda; // velocidad angular
      fase += omega * dt * speed;
      // Limitar para no acumular infinito
      if (fase > 1e6) fase -= 1e6;
    },

    draw(ctx) {
      const lambda = Math.max(params.longitud, 1);
      const sep    = SW.clamp(params.separacion, 20, 280);
      const half   = sep * 0.5;

      // Posicion de los dos focos
      const f1x = -half, f1y = 0;
      const f2x =  half, f2y = 0;

      // Precalcular k (numero de onda)
      const k = SW.TAU / lambda;

      // Dibujar celda a celda
      for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {

          // Centro de la celda en coords de mundo
          const wx = -W + (col + 0.5) * cellW;
          const wy = -W + (row + 0.5) * cellH;

          // Distancias a cada foco
          const d1 = Math.sqrt((wx - f1x) * (wx - f1x) + (wy - f1y) * (wy - f1y));
          const d2 = Math.sqrt((wx - f2x) * (wx - f2x) + (wy - f2y) * (wy - f2y));

          // Amplitud de cada onda (atenuacion 1/sqrt(r) para parecer realista, minimo 0.05)
          const amp1 = 1 / Math.max(Math.sqrt(d1 * 0.05), 0.15);
          const amp2 = 1 / Math.max(Math.sqrt(d2 * 0.05), 0.15);

          // Superposicion de dos ondas seno viajeras
          const h1 = amp1 * Math.sin(k * d1 - fase);
          const h2 = amp2 * Math.sin(k * d2 - fase);
          const h  = SW.clamp((h1 + h2) * 0.5, -1, 1);

          // Mapear altura [-1,1] a color azul-cian
          // h > 0: mezcla hacia cian #94e2d5
          // h < 0: mezcla hacia azul oscuro
          // h ~ 0: azul medio #89b4fa
          let r, g, b, alpha;
          if (h >= 0) {
            // interpolacion entre azul #89b4fa y cian #94e2d5
            r = Math.round(0x89 + h * (0x94 - 0x89));
            g = Math.round(0xb4 + h * (0xe2 - 0xb4));
            b = Math.round(0xfa + h * (0xd5 - 0xfa));
          } else {
            // interpolacion entre azul #89b4fa y azul muy oscuro #1a2550
            const t = -h; // [0,1]
            r = Math.round(0x89 + t * (0x1a - 0x89));
            g = Math.round(0xb4 + t * (0x25 - 0xb4));
            b = Math.round(0xfa + t * (0x50 - 0xfa));
          }
          // Alpha segun intensidad para mayor contraste
          alpha = 0.55 + 0.45 * Math.abs(h);

          ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
          ctx.fillRect(
            -W + col * cellW,
            -W + row * cellH,
            cellW + 0.5, // +0.5 evita huecos entre celdas por antialiasing
            cellH + 0.5
          );
        }
      }

      // Marcar los dos focos con un punto brillante
      const focusColor = '#f9e2af'; // amarillo catppuccin
      const focusGlow  = '#fab387'; // naranja catppuccin
      SW.glow(ctx, f1x, f1y, 10, focusColor, focusGlow);
      SW.glow(ctx, f2x, f2y, 10, focusColor, focusGlow);

      // Punto central pequeno en cada foco
      ctx.beginPath();
      ctx.arc(f1x, f1y, 3, 0, SW.TAU);
      ctx.fillStyle = focusColor;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(f2x, f2y, 3, 0, SW.TAU);
      ctx.fillStyle = focusColor;
      ctx.fill();
    },
  };
});
