// Cuerda vibrante fija en ambos extremos.
// Modelo analitico: y(x,t) = suma_n A_n * sin(n*pi*x/L) * cos(w_n*t)
// Se superponen armonicos desde el fundamental hasta el modo seleccionado.
// Controles: modo maximo (1-6) y amplitud. La frecuencia base escala con speed.
SW.register('Cuerda', function () {
  const L = SW.WORLD * 0.88;        // longitud total de la cuerda (en coords de mundo)
  const HALF = L / 2;               // extremos en -HALF y +HALF sobre el eje X
  const NPTS = 180;                  // puntos de muestra (resolucion suficiente a 60fps)
  const BASE_FREQ = 0.9;            // frecuencia angular del fundamental (rad/s)
  const params = { modo: 3, amplitud: 70 };
  let t = 0;

  // Precalcula posiciones X normalizadas [0,1] para cada punto de muestra
  const xs = new Float32Array(NPTS);
  for (let i = 0; i < NPTS; i++) xs[i] = i / (NPTS - 1);  // 0..1 inclusive

  // Amplitud relativa del armonico n: espectro decae como 1/n para timbre realista
  function ampN(n) { return 1 / n; }

  // Frecuencia angular del armonico n (relacion lineal: w_n = n*w1)
  function omegaN(n) { return n * BASE_FREQ; }

  return {
    controls: [
      { id: 'modo',      label: 'Modo max',   min: 1, max: 6, step: 1, value: 3 },
      { id: 'amplitud',  label: 'Amplitud',   min: 5, max: 140, step: 1, value: 70 },
    ],
    params,

    update(dt, speed) {
      // Avanza el tiempo fisico; limita dt para evitar saltos grandes
      const sdt = Math.min(dt, 0.05) * speed;
      t += sdt;
      // Reinicia fase si se desborda para evitar perdida de precision flotante
      if (t > 1e6) t -= 1e6;
    },

    draw(ctx) {
      const modoMax = SW.clamp(Math.round(params.modo), 1, 6);
      const A = SW.clamp(params.amplitud, 1, 200);

      // Normaliza la suma de amplitudes para que la amplitud total sea siempre A
      let sumAmp = 0;
      for (let n = 1; n <= modoMax; n++) sumAmp += ampN(n);
      const scale = sumAmp > 0 ? A / sumAmp : 1;

      // Calcula Y para cada punto de muestra sumando armonicos activos
      const ys = new Float32Array(NPTS);
      for (let n = 1; n <= modoMax; n++) {
        const an = ampN(n) * scale;
        const wn = omegaN(n);
        const cosT = Math.cos(wn * t);
        const piN = n * Math.PI;
        for (let i = 0; i < NPTS; i++) {
          ys[i] += an * Math.sin(piN * xs[i]) * cosT;
        }
      }

      // Convierte coordenadas normalizadas a coords de mundo (eje X horizontal)
      // x_mundo = -HALF + xs[i]*L,  y_mundo = ys[i] (hacia arriba negativo en canvas = arriba visual)
      // El motor ya invierte Y si hace falta; aqui simplemente usamos Y creciente hacia arriba.

      // Gradiente de color a lo largo de la cuerda (morado -> cian)
      // Dibuja segmentos individuales coloreados segun velocidad local aproximada
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Traza la cuerda completa con un degradado de color basado en la fase del armonico
      // Para eficiencia: un solo path pero con strokeStyle por bloque de ~10 puntos
      const BLOCK = 9;  // puntos por bloque de color
      for (let i = 0; i < NPTS - 1; i++) {
        const xw = -HALF + xs[i] * L;
        const yw = -ys[i];  // canvas Y invertido respecto al eje fisico
        const xw2 = -HALF + xs[i + 1] * L;
        const yw2 = -ys[i + 1];

        // Color: mezcla morado <-> cian segun posicion normalizada
        const frac = xs[i];
        // hsla interpolado: 270 (morado) -> 180 (cian)
        const hue = 270 - frac * 90;
        // Brillo segun desplazamiento: mas desplazado = mas brillante
        const absy = Math.abs(yw) / (A + 1);
        const lum = 55 + absy * 30;
        ctx.strokeStyle = 'hsl(' + hue.toFixed(0) + ',85%,' + lum.toFixed(0) + '%)';

        ctx.beginPath();
        ctx.moveTo(xw, yw);
        ctx.lineTo(xw2, yw2);
        ctx.stroke();
      }

      // Halo de brillo sobre la curva usando glow en los puntos de mayor amplitud
      // Solo dibuja halos cada ~15 puntos para no saturar
      for (let i = 0; i < NPTS; i += 15) {
        const xw = -HALF + xs[i] * L;
        const yw = -ys[i];
        const mag = Math.abs(yw) / (A + 1);
        if (mag < 0.15) continue;  // no dibujar halo en nodos
        const frac = xs[i];
        const hue = 270 - frac * 90;
        const r = 3 + mag * 8;
        SW.glow(ctx, xw, yw, r * 2.5,
          'hsla(' + hue.toFixed(0) + ',90%,75%,' + (mag * 0.55).toFixed(3) + ')',
          'hsla(' + hue.toFixed(0) + ',90%,65%,0)');
      }

      // Puntos de anclaje en los extremos
      const anchorR = 4.5;
      ctx.fillStyle = '#cdd6f4';
      ctx.shadowColor = '#cdd6f4';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(-HALF, 0, anchorR, 0, SW.TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(HALF, 0, anchorR, 0, SW.TAU);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Etiqueta del modo actual en la parte inferior
      const modoLabel = 'n = 1' + (modoMax > 1 ? ' ... ' + modoMax : '');
      ctx.font = '13px monospace';
      ctx.fillStyle = '#6c7086';
      ctx.textAlign = 'center';
      ctx.fillText(modoLabel, 0, SW.WORLD * 0.82);
    },
  };
});
