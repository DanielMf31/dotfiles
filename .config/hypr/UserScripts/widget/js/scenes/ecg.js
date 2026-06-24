SW.register('ECG', function () {
  // --- Parametros globales ---
  var BPM_BASE       = 72;        // latidos por minuto a speed=1
  var BUFFER_SIZE    = 600;       // puntos en el buffer de traza
  var SWEEP_SPEED    = 0.4;       // fraccion del ancho que avanza por segundo a speed=1

  // Paleta Catppuccin
  var COLOR_GRID     = 'rgba(108, 112, 134, 0.18)';
  var COLOR_TRACE    = '#a6e3a1';
  var COLOR_HEAD     = '#94e2d5';
  var COLOR_TEXT     = '#cdd6f4';
  var COLOR_HEART    = '#f38ba8';

  // --- Estado ---
  var buffer   = [];   // cada elemento: { x, y } en coordenadas de mundo
  var headX    = -SW.WORLD;   // posicion horizontal de la cabeza de barrido
  var beatPhase = 0;           // fase dentro del ciclo de un latido [0, 1)
  var heartScale = 1.0;        // escala del corazon que late
  var heartPulse = 0;          // timer del pulso del corazon
  var bpmDisplay = BPM_BASE;   // BPM mostrado en pantalla

  // Pre-llenamos el buffer con la linea base
  for (var i = 0; i < BUFFER_SIZE; i++) {
    buffer.push({ x: -SW.WORLD + (i / BUFFER_SIZE) * 2 * SW.WORLD, y: 0 });
  }

  // --- Forma de onda PQRST normalizada ---
  // phase: [0, 1) dentro de un latido completo
  // Retorna desplazamiento vertical en unidades de mundo (positivo = arriba)
  function pqrst(phase) {
    var amp = SW.WORLD * 0.38;   // amplitud maxima (pico R)

    // Onda P: campana suave en phase ~0.12
    var p = 0.08 * Math.exp(-Math.pow((phase - 0.12) / 0.035, 2));

    // Complejo QRS
    // Q: pequeño dip en phase ~0.22
    var q = -0.06 * Math.exp(-Math.pow((phase - 0.22) / 0.012, 2));
    // R: pico alto y estrecho en phase ~0.25
    var r = 1.0  * Math.exp(-Math.pow((phase - 0.25) / 0.018, 2));
    // S: dip negativo en phase ~0.28
    var s = -0.15 * Math.exp(-Math.pow((phase - 0.285) / 0.014, 2));

    // Onda T: campana mas ancha en phase ~0.42
    var t = 0.28 * Math.exp(-Math.pow((phase - 0.42) / 0.055, 2));

    return amp * (p + q + r + s + t);
  }

  // --- Deteccion del pico R para disparar pulso del corazon ---
  var prevPhase = 0;
  var rPeakTriggered = false;

  return {
    update: function (dt, speed) {
      var effectiveSpeed = speed * 1.0;

      // BPM efectivo
      var bpm       = BPM_BASE * effectiveSpeed;
      bpmDisplay    = Math.round(bpm);
      var beatPeriod = 60.0 / bpm;   // segundos por latido

      // Avance de la fase del latido
      prevPhase = beatPhase;
      beatPhase = (beatPhase + dt / beatPeriod) % 1.0;

      // Detectar pico R (cruzamos phase ~0.25)
      if (prevPhase < 0.25 && beatPhase >= 0.25) {
        heartPulse = 1.0;  // dispara pulso
      }

      // Decaer pulso del corazon
      heartPulse    = Math.max(0, heartPulse - dt * 4.0);
      heartScale    = 1.0 + 0.45 * heartPulse;

      // Avance del cabezal de barrido
      var sweepPx = SWEEP_SPEED * 2 * SW.WORLD * effectiveSpeed * dt;
      headX += sweepPx;
      if (headX > SW.WORLD) {
        headX = -SW.WORLD;
      }

      // Valor Y de la onda en la fase actual
      var yVal = pqrst(beatPhase);

      // Borrar puntos del buffer que esten cerca del cabezal (efecto limpiado)
      var eraseHalf = SW.WORLD * 0.06;
      for (var i = 0; i < buffer.length; i++) {
        var dx = buffer[i].x - headX;
        if (dx > 0 && dx < eraseHalf) {
          buffer[i].y = 0;
        }
      }

      // Empujar nuevo punto en el cabezal
      buffer.push({ x: headX, y: yVal });
      if (buffer.length > BUFFER_SIZE) {
        buffer.shift();
      }
    },

    draw: function (ctx) {
      var W = SW.WORLD;

      // ------------------------------------------------
      // 1. Rejilla de fondo
      // ------------------------------------------------
      ctx.strokeStyle = COLOR_GRID;
      ctx.lineWidth   = 0.8;

      // Lineas verticales
      var gridStep = W * 0.2;  // 5 divisiones grandes
      for (var gx = -W; gx <= W; gx += gridStep) {
        ctx.beginPath();
        ctx.moveTo(gx, -W);
        ctx.lineTo(gx, W);
        ctx.stroke();
      }
      // Lineas horizontales
      for (var gy = -W; gy <= W; gy += gridStep) {
        ctx.beginPath();
        ctx.moveTo(-W, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }

      // ------------------------------------------------
      // 2. Traza ECG
      // ------------------------------------------------
      if (buffer.length < 2) return;

      // Ordenar por X para dibujar correctamente en ambos lados del barrido
      // El buffer ya esta en orden de insercion que coincide con orden de X
      // excepto cuando el cabezal ha dado la vuelta. Lo dibujamos tal cual
      // con polyline; se ve natural como monitor de barrido.

      ctx.beginPath();
      ctx.lineWidth   = 2.2;
      ctx.strokeStyle = COLOR_TRACE;
      ctx.lineJoin    = 'round';

      // Dibujamos el buffer como una polyline continua
      // Cortamos en discontinuidades de X para evitar lineas horizontales de retorno
      var moved = false;
      for (var i = 0; i < buffer.length; i++) {
        var pt = buffer[i];
        var ptY = -pt.y;   // Y invertido (arriba positivo en canvas world)
        if (i === 0) {
          ctx.moveTo(pt.x, ptY);
          moved = true;
        } else {
          // Si hay un salto grande en X, levantamos el lapiz
          var prevPt = buffer[i - 1];
          if (Math.abs(pt.x - prevPt.x) > W * 0.15) {
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(pt.x, ptY);
          } else {
            ctx.lineTo(pt.x, ptY);
          }
        }
      }
      ctx.stroke();

      // ------------------------------------------------
      // 3. Cabezal brillante (punto de avance)
      // ------------------------------------------------
      if (buffer.length > 0) {
        var last = buffer[buffer.length - 1];
        var lastY = -last.y;

        // Glow en el punto cabeza
        SW.glow(ctx, last.x, lastY, 12, COLOR_HEAD, 'rgba(148, 226, 213, 0)');

        ctx.beginPath();
        ctx.arc(last.x, lastY, 3, 0, SW.TAU);
        ctx.fillStyle = COLOR_HEAD;
        ctx.fill();
      }

      // ------------------------------------------------
      // 4. Texto BPM en esquina superior derecha
      // ------------------------------------------------
      ctx.save();
      ctx.font        = 'bold 22px monospace';
      ctx.fillStyle   = COLOR_TEXT;
      ctx.textAlign   = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(bpmDisplay + ' BPM', W - 10, -W + 10);
      ctx.restore();

      // ------------------------------------------------
      // 5. Corazon que late (esquina superior izquierda)
      // ------------------------------------------------
      ctx.save();
      var hx = -W + 28;
      var hy = -W + 28;
      ctx.translate(hx, hy);
      ctx.scale(heartScale, heartScale);

      // Dibujo vectorial simple de corazon con bezier
      var hs = 14;   // tamano base
      ctx.fillStyle   = COLOR_HEART;
      ctx.shadowColor = COLOR_HEART;
      ctx.shadowBlur  = heartPulse * 18;

      ctx.beginPath();
      // Corazon: dos curvas de bezier clasicas
      ctx.moveTo(0, hs * 0.4);
      ctx.bezierCurveTo(-hs * 1.1, -hs * 0.5, -hs * 2.0, hs * 0.3, 0, hs * 1.4);
      ctx.bezierCurveTo(hs * 2.0, hs * 0.3, hs * 1.1, -hs * 0.5, 0, hs * 0.4);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.restore();
    },
  };
});
