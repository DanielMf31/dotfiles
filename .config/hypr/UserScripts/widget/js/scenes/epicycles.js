SW.register('Epiciclos Fourier', function () {

  // --- Definicion del simbolo pi (coordenadas de mundo, centrado en 0,0) ---
  // Barra horizontal arriba + dos patas curvas hacia abajo
  function generarPuntosPi(n) {
    var puntos = [];
    var escala = 200;

    // Barra horizontal superior: de (-0.6, 0.35) a (0.6, 0.35)
    var pasosBarra = Math.floor(n * 0.2);
    for (var i = 0; i <= pasosBarra; i++) {
      var t = i / pasosBarra;
      puntos.push({ x: (-0.6 + 1.2 * t) * escala, y: 0.35 * escala });
    }

    // Pata izquierda: desde (-0.35, 0.35) baja hasta (-0.42, -0.5) con leve curva
    var pasosPI = Math.floor(n * 0.3);
    for (var i = 1; i <= pasosPI; i++) {
      var t = i / pasosPI;
      var x = -0.35 - 0.07 * t;
      var y = 0.35 - 0.85 * t;
      puntos.push({ x: x * escala, y: y * escala });
    }

    // Arco de vuelta: subir al centro por la derecha de la pata izquierda
    var pasosVuelta = Math.floor(n * 0.05);
    for (var i = 1; i <= pasosVuelta; i++) {
      var t = i / pasosVuelta;
      puntos.push({ x: (-0.35 + 0.07 * t) * escala, y: (-0.5 + 0.85 * t) * escala });
    }

    // Pata derecha: baja desde (0.2, 0.35) describiendo un arco semicircular hacia abajo
    // Base en (0.2, 0.35), semiciclo: centro (0.2, -0.1), radio 0.45
    var pasosArco = Math.floor(n * 0.35);
    for (var i = 1; i <= pasosArco; i++) {
      var t = i / pasosArco;
      var angulo = Math.PI * t; // de 0 a PI (semicirculo hacia abajo)
      var cx = 0.2, cy = -0.1, r = 0.45;
      var x = cx + r * Math.sin(angulo);
      var y = cy - r * Math.cos(angulo);
      puntos.push({ x: x * escala, y: y * escala });
    }

    // Cerrar al inicio de la barra
    var pasosCierre = Math.floor(n * 0.1);
    for (var i = 1; i <= pasosCierre; i++) {
      var t = i / pasosCierre;
      // desde el final del arco (0.2, 0.35 aprox) de vuelta al inicio (-0.6, 0.35)
      var x = (0.65 - 1.25 * t) * escala;
      var y = 0.35 * escala;
      puntos.push({ x: x, y: y });
    }

    return puntos;
  }

  // --- DFT discreta ---
  function calcularDFT(puntos) {
    var N = puntos.length;
    var coefs = [];
    for (var k = 0; k < N; k++) {
      var re = 0, im = 0;
      for (var n = 0; n < N; n++) {
        var angulo = SW.TAU * k * n / N;
        re += puntos[n].x * Math.cos(angulo) + puntos[n].y * Math.sin(angulo);
        im += -puntos[n].x * Math.sin(angulo) + puntos[n].y * Math.cos(angulo);
      }
      re /= N;
      im /= N;
      var amp = Math.sqrt(re * re + im * im);
      var fase = Math.atan2(im, re);
      coefs.push({ freq: k, amp: amp, fase: fase, re: re, im: im });
    }
    // Ordenar por amplitud descendente
    coefs.sort(function (a, b) { return b.amp - a.amp; });
    return coefs;
  }

  var RESOLUCION_PUNTOS = 400;
  var puntosPi = generarPuntosPi(RESOLUCION_PUNTOS);
  var N = puntosPi.length;
  var coefsDFT = calcularDFT(puntosPi);

  var traza = [];
  var maxTraza = N + 10;
  var tiempoTotal = 0;
  var periodoCompleto = 1.0; // segundos para una vuelta completa (se escala por speed)

  var params = {
    armonicos: 40,
    velocidad: 1.0
  };

  // Cache de coeficientes activos para no recalcular orden cada frame
  var coefsActivos = coefsDFT.slice(0, params.armonicos);
  var armonicosAnterior = params.armonicos;

  function actualizarCoefsActivos() {
    var nArm = Math.max(1, Math.min(Math.floor(params.armonicos), N));
    if (nArm !== armonicosAnterior) {
      coefsActivos = coefsDFT.slice(0, nArm);
      armonicosAnterior = nArm;
      traza = [];
      tiempoTotal = 0;
    }
  }

  return {
    controls: [
      { id: 'armonicos', label: 'Armonicos', min: 1, max: 200, step: 1, value: 40 },
      { id: 'velocidad', label: 'Velocidad', min: 0.1, max: 5.0, step: 0.1, value: 1.0 }
    ],
    params: params,

    update: function (dt, speed) {
      actualizarCoefsActivos();

      var dtEfectivo = dt * speed * params.velocidad;
      dtEfectivo = SW.clamp(dtEfectivo, 0, 0.1); // limitar saltos grandes

      tiempoTotal += dtEfectivo;

      // Reiniciar al completar una vuelta
      if (tiempoTotal >= periodoCompleto) {
        tiempoTotal -= periodoCompleto;
        traza = [];
      }

      // Calcular punta del ultimo epiciclo
      var fase = (tiempoTotal / periodoCompleto) * SW.TAU;
      var x = 0, y = 0;
      var nArm = coefsActivos.length;
      for (var i = 0; i < nArm; i++) {
        var c = coefsActivos[i];
        var angulo = c.freq * fase + c.fase;
        x += c.amp * Math.cos(angulo);
        y += c.amp * Math.sin(angulo);
      }

      if (!isNaN(x) && !isNaN(y)) {
        traza.push({ x: x, y: y });
      }

      // Limitar longitud de traza por seguridad
      if (traza.length > maxTraza + 100) {
        traza = [];
      }
    },

    draw: function (ctx) {
      var nArm = coefsActivos.length;
      var fase = (tiempoTotal / periodoCompleto) * SW.TAU;

      // Dibujar epiciclos
      var x = 0, y = 0;
      for (var i = 0; i < nArm; i++) {
        var c = coefsActivos[i];
        var angulo = c.freq * fase + c.fase;
        var nx = x + c.amp * Math.cos(angulo);
        var ny = y + c.amp * Math.sin(angulo);

        // Circulo del epiciclo (solo si tiene amplitud visible)
        if (c.amp > 0.5) {
          ctx.beginPath();
          ctx.arc(x, y, c.amp, 0, SW.TAU);
          ctx.strokeStyle = 'rgba(108, 112, 134, 0.25)';
          ctx.lineWidth = 0.5;
          ctx.stroke();

          // Radio del epiciclo
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(nx, ny);
          ctx.strokeStyle = 'rgba(137, 180, 250, 0.5)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }

        x = nx;
        y = ny;
      }

      // Punto en la punta del ultimo epiciclo
      if (nArm > 0) {
        SW.glow(ctx, x, y, 4, '#f38ba8', 'rgba(243,139,168,0)');
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, SW.TAU);
        ctx.fillStyle = '#f38ba8';
        ctx.fill();
      }

      // Dibujar traza
      if (traza.length > 1) {
        ctx.beginPath();
        ctx.moveTo(traza[0].x, traza[0].y);
        for (var i = 1; i < traza.length; i++) {
          ctx.lineTo(traza[i].x, traza[i].y);
        }
        ctx.strokeStyle = '#cba6f7';
        ctx.lineWidth = 1.5;
        ctx.shadowBlur = 8;
        ctx.shadowColor = '#cba6f7';
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // Texto informativo
      ctx.font = '11px monospace';
      ctx.fillStyle = 'rgba(205, 214, 244, 0.5)';
      ctx.textAlign = 'left';
      ctx.fillText('armonicos: ' + nArm + ' / ' + N, -SW.WORLD + 8, SW.WORLD - 16);
    }
  };
});
