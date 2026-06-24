SW.register('Lissajous', function () {
  const params = {
    a: 3,
    b: 2,
  };

  // Fase acumulada que avanza con el tiempo
  let fase = 0;

  // Colores de la paleta Catppuccin para el degradado
  const COLORS = [
    '#cba6f7', // morado
    '#89b4fa', // azul
    '#94e2d5', // cian
    '#a6e3a1', // verde
    '#f9e2af', // amarillo
    '#fab387', // naranja
    '#f38ba8', // rosa
  ];

  // Numero de puntos para dibujar la curva
  const N_PUNTOS = 800;
  // Radio de la curva en coordenadas de mundo
  const R = 290;

  // Interpola entre dos colores hex segun t en [0,1]
  function lerpColor(hex1, hex2, t) {
    const r1 = parseInt(hex1.slice(1, 3), 16);
    const g1 = parseInt(hex1.slice(3, 5), 16);
    const b1 = parseInt(hex1.slice(5, 7), 16);
    const r2 = parseInt(hex2.slice(1, 3), 16);
    const g2 = parseInt(hex2.slice(3, 5), 16);
    const b2 = parseInt(hex2.slice(5, 7), 16);
    const r = Math.round(r1 + (r2 - r1) * t);
    const g = Math.round(g1 + (g2 - g1) * t);
    const b = Math.round(b1 + (b2 - b1) * t);
    return `rgb(${r},${g},${b})`;
  }

  // Obtiene el color del degradado en posicion t en [0,1]
  function gradientColor(t) {
    const scaled = t * (COLORS.length - 1);
    const idx = Math.min(Math.floor(scaled), COLORS.length - 2);
    const frac = scaled - idx;
    return lerpColor(COLORS[idx], COLORS[idx + 1], frac);
  }

  return {
    controls: [
      { id: 'a', label: 'Frecuencia A', min: 1, max: 9, step: 1, value: 3 },
      { id: 'b', label: 'Frecuencia B', min: 1, max: 9, step: 1, value: 2 },
    ],
    params,

    update(dt, speed) {
      // Avanza la fase de forma suave; velocidad angular moderada
      const dtLimitado = Math.min(dt, 0.1);
      fase += dtLimitado * speed * 0.6;
      // Mantiene la fase acotada para evitar deriva de flotante
      fase = fase % SW.TAU;
    },

    draw(ctx) {
      const a = Math.round(SW.clamp(params.a, 1, 9));
      const b = Math.round(SW.clamp(params.b, 1, 9));

      // Numero de segmentos: para que la curva cierre bien usamos lcm(a,b)*TAU
      // pero simplificamos dibujando siempre 2*PI (la curva se repite en ese ciclo
      // cuando mcd(a,b) permiten cerrarse; el parametro va de 0 a 2*PI)
      const paso = SW.TAU / N_PUNTOS;

      // Dibujamos la curva como una serie de segmentos coloreados
      for (let i = 0; i < N_PUNTOS; i++) {
        const t0 = i * paso;
        const t1 = t0 + paso;

        const x0 = R * Math.sin(a * t0 + fase);
        const y0 = R * Math.sin(b * t0);
        const x1 = R * Math.sin(a * t1 + fase);
        const y1 = R * Math.sin(b * t1);

        // Color segun posicion en la curva
        const color = gradientColor(i / N_PUNTOS);

        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8;
        ctx.shadowColor = color;
        ctx.shadowBlur = 6;
        ctx.stroke();
      }

      // Punto luminoso que recorre la curva en el instante actual
      // usa la fase como parametro para que "camine" por la curva
      const tActual = fase;
      const px = R * Math.sin(a * tActual + fase);
      const py = R * Math.sin(b * tActual);
      ctx.shadowBlur = 0;
      SW.glow(ctx, px, py, 7, '#ffffff', '#cba6f7');
    },
  };
});
