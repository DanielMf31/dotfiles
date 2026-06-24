SW.register('Reaccion-Difusion', function () {

  // Resolucion de la rejilla (bajo para mantener 60fps)
  var COLS = 100;
  var ROWS = 100;
  var N = COLS * ROWS;

  // Coeficientes de difusion Gray-Scott estandar
  var DA = 1.0;
  var DB = 0.5;

  var params = {
    feed: 0.055,
    kill: 0.062
  };

  // Buffers dobles para A y B
  var A  = new Float32Array(N);
  var B  = new Float32Array(N);
  var nA = new Float32Array(N);
  var nB = new Float32Array(N);

  // Funcion auxiliar: indice con wrap toroidal
  function idx(x, y) {
    var cx = (x + COLS) % COLS;
    var cy = (y + ROWS) % ROWS;
    return cy * COLS + cx;
  }

  // Inicializa el sistema con A=1 y semilla de B en el centro
  function init() {
    for (var i = 0; i < N; i++) {
      A[i] = 1.0;
      B[i] = 0.0;
    }
    // Semilla cuadrada de B en el centro
    var cx = Math.floor(COLS / 2);
    var cy = Math.floor(ROWS / 2);
    var r  = 8;
    for (var dy = -r; dy <= r; dy++) {
      for (var dx = -r; dx <= r; dx++) {
        var j = idx(cx + dx, cy + dy);
        A[j] = 0.5 + (Math.random() - 0.5) * 0.1;
        B[j] = 0.25 + (Math.random() - 0.5) * 0.1;
      }
    }
  }

  init();

  // Acumulador de tiempo para pasos discretos
  var acum = 0;
  // dt fijo de simulacion en segundos (~9 pasos por frame a 60fps con speed=1)
  var DT_SIM = 1.0;

  // Cache del ImageData para no reasignarlo cada frame
  var imageData = null;

  // Colores base de la paleta Catppuccin interpolados segun concentracion B
  // De fondo oscuro (#1e1e2e) a morado (#cba6f7) pasando por azul (#89b4fa) y cian (#94e2d5)
  var COLOR_STOPS = [
    [30,  30,  46],   // base #1e1e2e
    [137, 180, 250],  // azul #89b4fa
    [148, 226, 213],  // cian #94e2d5
    [203, 166, 247]   // morado #cba6f7
  ];

  function colorFromB(b) {
    // b en [0,1], mapeamos a 3 segmentos entre 4 paradas
    var t = SW.clamp(b, 0, 1) * (COLOR_STOPS.length - 1);
    var i = Math.floor(t);
    var f = t - i;
    if (i >= COLOR_STOPS.length - 1) {
      i = COLOR_STOPS.length - 2;
      f = 1;
    }
    var c0 = COLOR_STOPS[i];
    var c1 = COLOR_STOPS[i + 1];
    var r = Math.round(c0[0] + f * (c1[0] - c0[0]));
    var g = Math.round(c0[1] + f * (c1[1] - c0[1]));
    var bl = Math.round(c0[2] + f * (c1[2] - c0[2]));
    return [r, g, bl];
  }

  // Calcula cuantos pasos dar segun dt real y speed
  function stepGS(steps) {
    var f = params.feed;
    var k = params.kill;
    for (var s = 0; s < steps; s++) {
      for (var cy = 0; cy < ROWS; cy++) {
        for (var cx = 0; cx < COLS; cx++) {
          var i = cy * COLS + cx;

          // Laplaciano con vecinos de Von Neumann ponderados
          var lapA =
            A[idx(cx - 1, cy)] + A[idx(cx + 1, cy)] +
            A[idx(cx, cy - 1)] + A[idx(cx, cy + 1)] -
            4 * A[i];
          var lapB =
            B[idx(cx - 1, cy)] + B[idx(cx + 1, cy)] +
            B[idx(cx, cy - 1)] + B[idx(cx, cy + 1)] -
            4 * B[i];

          var a = A[i];
          var b = B[i];
          var abb = a * b * b;

          // Ecuaciones Gray-Scott
          var na = a + (DA * lapA - abb + f * (1 - a)) * DT_SIM;
          var nb = b + (DB * lapB + abb - (k + f) * b)  * DT_SIM;

          nA[i] = SW.clamp(na, 0, 1);
          nB[i] = SW.clamp(nb, 0, 1);
        }
      }
      // Intercambio de buffers
      var tmp;
      tmp = A; A = nA; nA = tmp;
      tmp = B; B = nB; nB = tmp;
    }
  }

  // Canvas offscreen para la rejilla
  var offscreen = null;
  var offCtx    = null;

  return {
    controls: [
      {
        id: 'feed',
        label: 'Feed',
        min: 0.01,
        max: 0.09,
        step: 0.001,
        value: 0.055
      },
      {
        id: 'kill',
        label: 'Kill',
        min: 0.04,
        max: 0.07,
        step: 0.001,
        value: 0.062
      }
    ],

    params,

    update: function (dt, speed) {
      // Pasos por frame: entre 1 y 6 segun speed
      var pasos = SW.clamp(Math.round(speed * 3), 1, 10);
      stepGS(pasos);
    },

    draw: function (ctx) {
      var W = SW.WORLD * 2;
      var H = SW.WORLD * 2;

      // Crear offscreen solo una vez (o si cambia tamano)
      if (!offscreen || offscreen.width !== COLS || offscreen.height !== ROWS) {
        offscreen    = document.createElement('canvas');
        offscreen.width  = COLS;
        offscreen.height = ROWS;
        offCtx       = offscreen.getContext('2d');
        imageData    = offCtx.createImageData(COLS, ROWS);
      }

      // Rellenar pixeles con el color de B
      var data = imageData.data;
      for (var i = 0; i < N; i++) {
        var rgb = colorFromB(B[i] * 3.5); // amplificamos para saturar mas
        var p   = i * 4;
        data[p]     = rgb[0];
        data[p + 1] = rgb[1];
        data[p + 2] = rgb[2];
        data[p + 3] = 255;
      }
      offCtx.putImageData(imageData, 0, 0);

      // Escalar la rejilla al area del mundo centrada en (0,0)
      ctx.save();
      ctx.translate(-SW.WORLD, -SW.WORLD);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'medium';
      ctx.drawImage(offscreen, 0, 0, W, H);
      ctx.restore();

      // Titulo discreto en la esquina
      ctx.save();
      ctx.font = '11px monospace';
      ctx.fillStyle = 'rgba(205, 214, 244, 0.35)';
      ctx.textAlign = 'left';
      ctx.fillText('Gray-Scott  f=' + params.feed.toFixed(3) + '  k=' + params.kill.toFixed(3),
        -SW.WORLD + 8, SW.WORLD - 10);
      ctx.restore();
    }
  };
});
