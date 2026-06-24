SW.register('Game of Life', function () {
  // Configuracion de la rejilla
  var COLS = 44;
  var ROWS = 44;

  // Acumulador de tiempo y parametros de velocidad
  var tiempoAcumulado = 0;
  var INTERVALO_BASE = 0.12; // segundos entre pasos

  // Estado de la rejilla: dos buffers para evitar modificar mientras se lee
  var grid = [];
  var siguiente = [];
  // Edad de cada celula (pasos viva consecutivamente)
  var edad = [];

  // Deteccion de estancamiento
  var contadorEstancado = 0;
  var poblacionAnterior = -1;
  var PASOS_ESTANCADO_MAX = 40;

  // Inicializa los arrays
  function crearArrays() {
    grid = new Array(COLS * ROWS).fill(0);
    siguiente = new Array(COLS * ROWS).fill(0);
    edad = new Array(COLS * ROWS).fill(0);
  }

  // Rellena con patron aleatorio a ~25% de densidad
  function inicializarAleatorio() {
    for (var i = 0; i < COLS * ROWS; i++) {
      grid[i] = SW.rand(0, 1) < 0.25 ? 1 : 0;
      edad[i] = grid[i] ? 1 : 0;
    }
    contadorEstancado = 0;
    poblacionAnterior = -1;
  }

  // Indice lineal a partir de columna y fila (con toroide)
  function idx(c, r) {
    c = (c + COLS) % COLS;
    r = (r + ROWS) % ROWS;
    return r * COLS + c;
  }

  // Cuenta vecinos vivos de la celda (c, r)
  function vecinos(c, r) {
    var n = 0;
    for (var dc = -1; dc <= 1; dc++) {
      for (var dr = -1; dr <= 1; dr++) {
        if (dc === 0 && dr === 0) continue;
        if (grid[idx(c + dc, r + dr)]) n++;
      }
    }
    return n;
  }

  // Aplica las reglas de Conway: B3 / S23
  function paso() {
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var i = r * COLS + c;
        var v = vecinos(c, r);
        var viva = grid[i] === 1;
        if (viva) {
          // Sobrevive con 2 o 3 vecinos
          siguiente[i] = (v === 2 || v === 3) ? 1 : 0;
        } else {
          // Nace con exactamente 3 vecinos
          siguiente[i] = (v === 3) ? 1 : 0;
        }
        // Actualizar edad
        if (siguiente[i]) {
          edad[i] = viva ? edad[i] + 1 : 1;
        } else {
          edad[i] = 0;
        }
      }
    }
    // Intercambiar buffers
    var tmp = grid;
    grid = siguiente;
    siguiente = tmp;
  }

  // Cuenta celulas vivas totales
  function contarPoblacion() {
    var n = 0;
    for (var i = 0; i < grid.length; i++) {
      if (grid[i]) n++;
    }
    return n;
  }

  // Configura la escena al inicio
  crearArrays();
  inicializarAleatorio();

  // Tamano del area cuadrada en coordenadas de mundo
  var LADO = SW.WORLD * 2 * 0.9;
  var MITAD = LADO / 2;
  // Tamano de cada celda en unidades de mundo
  var CELDA = LADO / COLS;
  // Radio de redondeo de las celdas (fraccion del tamano)
  var RADIO = CELDA * 0.22;

  return {
    update: function (dt, speed) {
      // Escalar el intervalo segun speed (mayor speed = avanza mas rapido)
      var intervalo = INTERVALO_BASE / Math.max(speed, 0.1);

      tiempoAcumulado += dt;
      if (tiempoAcumulado >= intervalo) {
        tiempoAcumulado -= intervalo;

        paso();

        // Detectar estancamiento
        var pob = contarPoblacion();
        if (pob === poblacionAnterior) {
          contadorEstancado++;
        } else {
          contadorEstancado = 0;
        }
        poblacionAnterior = pob;

        // Reiniciar si lleva muchos pasos igual o poblacion nula
        if (pob === 0 || contadorEstancado >= PASOS_ESTANCADO_MAX) {
          inicializarAleatorio();
        }
      }
    },

    draw: function (ctx) {
      // Origen de la rejilla: esquina superior izquierda en coordenadas de mundo
      var ox = -MITAD;
      var oy = -MITAD;

      // Fondo del area de juego
      ctx.fillStyle = 'rgba(17, 17, 27, 0.55)';
      ctx.beginPath();
      ctx.rect(ox, oy, LADO, LADO);
      ctx.fill();

      // Dibujar celulas vivas
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var i = r * COLS + c;
          if (!grid[i]) continue;

          var x = ox + c * CELDA;
          var y = oy + r * CELDA;
          var cx = x + CELDA / 2;
          var cy = y + CELDA / 2;

          // Color segun edad: de cian (joven) a morado (antigua)
          var e = edad[i];
          var t = SW.clamp(1 - Math.exp(-e / 18), 0, 1);
          // cian #94e2d5 -> morado #cba6f7
          var rCh = Math.round(0x94 + t * (0xcb - 0x94));
          var gCh = Math.round(0xe2 + t * (0xa6 - 0xe2));
          var bCh = Math.round(0xd5 + t * (0xf7 - 0xd5));
          var colorCelula = 'rgb(' + rCh + ',' + gCh + ',' + bCh + ')';

          // Cuadrado redondeado con glow suave (shadowBlur)
          var margen = CELDA * 0.1;
          var s = CELDA - margen * 2;
          ctx.shadowColor = colorCelula;
          ctx.shadowBlur = CELDA * 0.5;
          ctx.fillStyle = colorCelula;
          ctx.beginPath();
          ctx.roundRect(x + margen, y + margen, s, s, RADIO);
          ctx.fill();
        }
      }

      // Limpiar glow
      ctx.shadowBlur = 0;

      // Texto informativo: poblacion en esquina inferior izquierda
      var pob = contarPoblacion();
      ctx.fillStyle = '#cdd6f4';
      ctx.font = (CELDA * 0.9) + 'px monospace';
      ctx.globalAlpha = 0.55;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('pop: ' + pob, ox + CELDA * 0.3, oy + LADO - CELDA * 0.3);
      ctx.globalAlpha = 1;
    }
  };
});
