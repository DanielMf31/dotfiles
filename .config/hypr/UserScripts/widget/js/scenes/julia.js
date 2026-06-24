SW.register('Julia', function () {
  // Parametros del conjunto de Julia
  const params = {
    iteraciones: 80,
    zoom: 1.0,
  };

  // Resolucion del buffer offscreen (baja para rendimiento)
  var BUF = 160;
  var offCanvas = null;
  var offCtx = null;
  var imgData = null;
  var pixelBuf = null;

  // c animado en circulo: c = cx + i*cy
  var angC = 0.0;
  var radioC = 0.7885;

  // Acumulador para recalcular el fractal solo cuando cambia algo
  var lastC_x = null;
  var lastC_y = null;
  var lastIter = null;
  var lastZoom = null;

  // Paleta de colores (gradiente de escape -> RGB)
  // Catppuccin: morado, azul, cian, verde, amarillo, naranja, rosa
  var PALETA = [
    [203, 166, 247], // morado
    [137, 180, 250], // azul
    [148, 226, 213], // cian
    [166, 227, 161], // verde
    [249, 226, 175], // amarillo
    [250, 179, 135], // naranja
    [243, 139, 168], // rosa
  ];
  var PAL_LEN = PALETA.length;

  function initBuffer() {
    offCanvas = document.createElement('canvas');
    offCanvas.width = BUF;
    offCanvas.height = BUF;
    offCtx = offCanvas.getContext('2d');
    imgData = offCtx.createImageData(BUF, BUF);
    pixelBuf = imgData.data;
  }

  // Interpola color de la paleta segun t en [0,1]
  function paletaColor(t) {
    var pos = t * (PAL_LEN - 1);
    var i0 = Math.floor(pos);
    var i1 = Math.min(i0 + 1, PAL_LEN - 1);
    var f = pos - i0;
    var c0 = PALETA[i0];
    var c1 = PALETA[i1];
    return [
      (c0[0] + (c1[0] - c0[0]) * f) | 0,
      (c0[1] + (c1[1] - c0[1]) * f) | 0,
      (c0[2] + (c1[2] - c0[2]) * f) | 0,
    ];
  }

  function calcularJulia(cx, cy, maxIter, zoom) {
    var escala = 1.0 / (zoom * BUF * 0.25); // mapeo de pixel a plano complejo
    var off = BUF * 0.5;

    for (var py = 0; py < BUF; py++) {
      for (var px = 0; px < BUF; px++) {
        var zx = (px - off) * escala;
        var zy = (py - off) * escala;

        var iter = 0;
        var mag2 = zx * zx + zy * zy;

        while (mag2 < 4.0 && iter < maxIter) {
          // z = z^2 + c
          var nx = zx * zx - zy * zy + cx;
          var ny = 2.0 * zx * zy + cy;
          zx = nx;
          zy = ny;
          mag2 = zx * zx + zy * zy;
          iter++;
        }

        var idx = (py * BUF + px) * 4;

        if (iter >= maxIter) {
          // Interior: negro
          pixelBuf[idx]     = 10;
          pixelBuf[idx + 1] = 10;
          pixelBuf[idx + 2] = 18;
          pixelBuf[idx + 3] = 255;
        } else {
          // Suavizado de bandas con log
          var mu = iter + 1.0 - Math.log(Math.log(Math.max(mag2, 1.0001))) / Math.log(2.0);
          var t = SW.clamp(mu / maxIter, 0, 1);
          // Ciclar la paleta varias veces para mas detalle
          t = (t * 4.0) % 1.0;
          var col = paletaColor(t);
          pixelBuf[idx]     = col[0];
          pixelBuf[idx + 1] = col[1];
          pixelBuf[idx + 2] = col[2];
          pixelBuf[idx + 3] = 255;
        }
      }
    }

    offCtx.putImageData(imgData, 0, 0);
  }

  return {
    controls: [
      { id: 'iteraciones', label: 'Iteraciones', min: 30, max: 120, step: 5, value: 80 },
      { id: 'zoom',        label: 'Zoom',        min: 0.5, max: 4.0, step: 0.1, value: 1.0 },
    ],
    params,

    update(dt, speed) {
      // Avanzar c por el circulo lentamente
      var dtSafe = SW.clamp(dt, 0, 0.1) * speed;
      angC += dtSafe * 0.25; // vuelta completa ~25 seg a velocidad normal

      var cx = radioC * Math.cos(angC);
      var cy = radioC * Math.sin(angC);

      var maxIter = params.iteraciones | 0;
      var zoom    = SW.clamp(params.zoom, 0.1, 10.0);

      // Recalcular solo si algo cambio (c o controles)
      var cx_r = Math.round(cx * 1000) / 1000;
      var cy_r = Math.round(cy * 1000) / 1000;

      if (
        cx_r !== lastC_x ||
        cy_r !== lastC_y ||
        maxIter !== lastIter ||
        zoom !== lastZoom
      ) {
        if (!offCanvas) initBuffer();
        calcularJulia(cx, cy, maxIter, zoom);
        lastC_x  = cx_r;
        lastC_y  = cy_r;
        lastIter = maxIter;
        lastZoom = zoom;
      }
    },

    draw(ctx) {
      if (!offCanvas) return;

      var W = SW.WORLD; // ~320
      var size = W * 2; // lado del cuadrado que abarca todo el mundo

      // Escalar el buffer al area de mundo
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(offCanvas, -W, -W, size, size);

      // Borde con glow sutil
      ctx.save();
      ctx.strokeStyle = '#cba6f7';
      ctx.lineWidth = 1.5;
      ctx.shadowColor = '#cba6f7';
      ctx.shadowBlur = 8;
      ctx.strokeRect(-W, -W, size, size);
      ctx.restore();

      // Etiqueta de c en la esquina
      var cx = radioC * Math.cos(angC);
      var cy = radioC * Math.sin(angC);
      ctx.save();
      ctx.font = '11px monospace';
      ctx.fillStyle = '#cdd6f4';
      ctx.globalAlpha = 0.7;
      var label = 'c = ' +
        (cx >= 0 ? ' ' : '') + cx.toFixed(3) +
        (cy >= 0 ? ' + ' : ' - ') +
        Math.abs(cy).toFixed(3) + 'i';
      ctx.fillText(label, -W + 6, W - 8);
      ctx.restore();
    },
  };
});
