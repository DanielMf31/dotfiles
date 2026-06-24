SW.register('Serie de Fourier', function () {
  const params = { armonicos: 8, tipo: 1 };

  // Historia de la onda resultante (coordenadas de mundo)
  const HISTORY = 420;
  const waveHistory = new Float32Array(HISTORY);
  let histLen = 0;
  let phase = 0; // fase acumulada (radianes)

  // Ancho de mundo reservado para cada mitad
  const LEFT_X  = -SW.WORLD * 0.45; // centro de la cadena de fasores
  const RIGHT_X  = SW.WORLD * 0.15;  // inicio del scroll de onda
  const WAVE_W   = SW.WORLD * 0.72;  // ancho del area de onda

  // --- Coeficientes de Fourier ---
  // Devuelve { amplitud, fase } del k-esimo armonico (k=1,2,3...)
  // Solo armonicos impares tienen energia en cuadrada y triangular;
  // sierra tiene todos.
  function coeficiente(k, tipo) {
    if (tipo === 1) {
      // Cuadrada: bn = 4/(pi*n) para n impar
      if (k % 2 === 0) return { amp: 0, ph: 0 };
      return { amp: (4 / (Math.PI * k)), ph: 0 };
    } else if (tipo === 2) {
      // Sierra: bn = 2*(-1)^(k+1)/(pi*k)
      const signo = (k % 2 === 0) ? -1 : 1;
      return { amp: (2 * signo) / (Math.PI * k), ph: 0 };
    } else {
      // Triangular: bn = 8/(pi^2*n^2) * (-1)^((n-1)/2) para n impar
      if (k % 2 === 0) return { amp: 0, ph: 0 };
      const m = (k - 1) / 2;
      const signo = (m % 2 === 0) ? 1 : -1;
      return { amp: signo * 8 / (Math.PI * Math.PI * k * k), ph: 0 };
    }
  }

  // Escala de mundo para la amplitud de la onda fundamental
  const AMP_SCALE = SW.WORLD * 0.38;

  // Colores Catppuccin para los armonicos
  const COLORES = [
    '#cba6f7', '#89b4fa', '#94e2d5', '#a6e3a1',
    '#f9e2af', '#fab387', '#f38ba8', '#cdd6f4',
  ];

  // Resetea la historia cuando cambia el tipo de onda
  let tipoAnterior = params.tipo;

  function resetearHistoria() {
    histLen = 0;
    phase = 0;
    waveHistory.fill(0);
  }

  return {
    controls: [
      { id: 'armonicos', label: 'Armonicos', min: 1, max: 40, step: 1,  value: 8 },
      { id: 'tipo',      label: 'Onda (1=cuad 2=sierra 3=tri)', min: 1, max: 3,  step: 1,  value: 1 },
    ],
    params,

    update(dt, speed) {
      const N    = Math.max(1, Math.round(params.armonicos));
      const tipo = Math.max(1, Math.min(3, Math.round(params.tipo)));

      // Detectar cambio de onda
      if (tipo !== tipoAnterior) {
        tipoAnterior = tipo;
        resetearHistoria();
      }

      // Frecuencia fundamental: una vuelta completa cada ~5s reales
      const omega = SW.TAU / 5.0;
      const avance = omega * dt * speed;
      phase += avance;
      // Evitar overflow en phases muy largas
      if (phase > SW.TAU * 1000) phase -= SW.TAU * 1000;

      // Calcular suma de fasores en Y
      let sumaY = 0;
      for (let k = 1; k <= N; k++) {
        const c = coeficiente(k, tipo);
        if (c.amp === 0) continue;
        sumaY += c.amp * AMP_SCALE * Math.sin(k * phase + c.ph);
      }

      // Guardar en historia (scroll: desplazar hacia la derecha)
      if (histLen < HISTORY) {
        // Rellenar al inicio
        for (let i = histLen; i > 0; i--) waveHistory[i] = waveHistory[i - 1];
        waveHistory[0] = sumaY;
        histLen++;
      } else {
        // Scroll: mover todo un indice hacia la derecha
        for (let i = HISTORY - 1; i > 0; i--) waveHistory[i] = waveHistory[i - 1];
        waveHistory[0] = sumaY;
      }
    },

    draw(ctx) {
      const N    = Math.max(1, Math.round(params.armonicos));
      const tipo = Math.max(1, Math.min(3, Math.round(params.tipo)));

      // --- Separador central ---
      ctx.strokeStyle = '#6c7086';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(-SW.WORLD * 0.02, -SW.WORLD);
      ctx.lineTo(-SW.WORLD * 0.02,  SW.WORLD);
      ctx.stroke();
      ctx.setLineDash([]);

      // ========================================================
      // LADO IZQUIERDO: cadena de fasores
      // ========================================================
      let cx = LEFT_X;
      let cy = 0;

      for (let k = 1; k <= N; k++) {
        const c = coeficiente(k, tipo);
        if (c.amp === 0) continue;

        const radio  = Math.abs(c.amp) * AMP_SCALE;
        const angulo = k * phase + c.ph + (c.amp < 0 ? Math.PI : 0);

        const color = COLORES[(k - 1) % COLORES.length];

        // Circulo guia (tenue)
        ctx.strokeStyle = color + '44';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(cx, cy, radio, 0, SW.TAU);
        ctx.stroke();

        // Fasor (radio del circulo)
        const nx = cx + radio * Math.cos(angulo);
        const ny = cy + radio * Math.sin(angulo);

        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.shadowColor = color;
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Punto en la punta
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(nx, ny, 2.5, 0, SW.TAU);
        ctx.fill();

        cx = nx;
        cy = ny;
      }

      // Punto final (punta de la cadena)
      SW.glow(ctx, cx, cy, 5, '#f38ba8', '#f38ba800');

      // Linea de conexion horizontal hacia la onda (cy es la suma Y actual)
      ctx.strokeStyle = '#f38ba888';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(RIGHT_X, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      // ========================================================
      // LADO DERECHO: onda resultante con scroll
      // ========================================================

      // Eje horizontal de la onda
      ctx.strokeStyle = '#6c7086';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(RIGHT_X, 0);
      ctx.lineTo(RIGHT_X + WAVE_W, 0);
      ctx.stroke();

      // Dibujar onda desde la historia
      const muestras = Math.min(histLen, HISTORY);
      const paso     = WAVE_W / (HISTORY - 1);

      if (muestras >= 2) {
        ctx.beginPath();
        ctx.strokeStyle = '#cba6f7';
        ctx.lineWidth = 2;
        ctx.shadowColor = '#cba6f7';
        ctx.shadowBlur = 8;

        for (let i = 0; i < muestras; i++) {
          const px = RIGHT_X + i * paso;
          const py = waveHistory[i];
          if (i === 0) ctx.moveTo(px, py);
          else         ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // Punto en la cabeza de la onda (x=RIGHT_X, y=waveHistory[0])
      if (histLen > 0) {
        const headY = waveHistory[0];
        SW.glow(ctx, RIGHT_X, headY, 6, '#f38ba8', '#f38ba800');
      }

      // ========================================================
      // Etiqueta del tipo de onda
      // ========================================================
      const nombres = ['', 'Cuadrada', 'Sierra', 'Triangular'];
      ctx.fillStyle = '#cdd6f4';
      ctx.font = '11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        nombres[tipo] + '  —  ' + N + ' armonico' + (N !== 1 ? 's' : ''),
        RIGHT_X + WAVE_W / 2,
        -SW.WORLD * 0.88
      );
    },
  };
});
