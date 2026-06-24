SW.register('Hormiga de Langton', function () {

  // Parametros por defecto
  var params = {
    pasos:    80,   // pasos de hormiga por frame
    tamano:   80,   // dimension de la rejilla (N x N)
  };

  // Estado de la rejilla y la hormiga
  var COLS, ROWS;
  var grid;       // Uint8Array: 0 = blanco, 1 = negro
  var hormigaC, hormigaR, hormigaDir;
  // Direcciones: 0=arriba, 1=derecha, 2=abajo, 3=izquierda
  var DC = [ 0,  1, 0, -1];
  var DR = [-1,  0, 1,  0];

  // Contador de pasos totales (para info)
  var totalPasos = 0;
  // Cuantas celdas estan en negro (para detectar rejilla llena ~60%)
  var celdasNegras = 0;

  // Acumulador de tiempo (no usado directamente, se escalan pasos)
  var acumulador = 0;
  var INTERVALO_BASE = 1 / 60; // un tick por frame a 60fps

  function inicializar() {
    COLS = Math.round(SW.clamp(params.tamano, 20, 120));
    ROWS = COLS;
    grid = new Uint8Array(COLS * ROWS);
    // Hormiga empieza en el centro mirando hacia arriba
    hormigaC   = Math.floor(COLS / 2);
    hormigaR   = Math.floor(ROWS / 2);
    hormigaDir = 0;
    totalPasos = 0;
    celdasNegras = 0;
  }

  // Avanza un solo paso de la hormiga
  function pasoPuro() {
    var i = hormigaR * COLS + hormigaC;
    var celda = grid[i];
    if (celda === 0) {
      // Blanco: gira a la derecha
      hormigaDir = (hormigaDir + 1) & 3;
      grid[i] = 1;
      celdasNegras++;
    } else {
      // Negro: gira a la izquierda
      hormigaDir = (hormigaDir + 3) & 3;
      grid[i] = 0;
      celdasNegras--;
    }
    // Avanza
    hormigaC = (hormigaC + DC[hormigaDir] + COLS) % COLS;
    hormigaR = (hormigaR + DR[hormigaDir] + ROWS) % ROWS;
    totalPasos++;
  }

  // Inicializacion al cargar
  inicializar();

  // Tamanno de cada celda en coordenadas de mundo
  var LADO, CELDA, OX, OY;

  function recalcLayout() {
    LADO  = SW.WORLD * 2 * 0.92;
    CELDA = LADO / COLS;
    OX    = -LADO / 2;
    OY    = -LADO / 2;
  }

  recalcLayout();

  // Guarda el tamano de rejilla anterior para detectar cambio
  var tamanoAnterior = params.tamano;

  return {
    controls: [
      { id: 'pasos',  label: 'Pasos/frame', min: 1,  max: 500, step: 1,  value: 80  },
      { id: 'tamano', label: 'Tamano rejilla', min: 20, max: 120, step: 2, value: 80 },
    ],
    params,

    update: function (dt, speed) {
      // Detectar cambio de tamano de rejilla
      if (Math.round(params.tamano) !== tamanoAnterior) {
        tamanoAnterior = Math.round(params.tamano);
        inicializar();
        recalcLayout();
        return;
      }

      // Numero de pasos este frame, escalado por speed
      var n = Math.round(SW.clamp(params.pasos * speed, 1, 2000));

      for (var k = 0; k < n; k++) {
        pasoPuro();
      }

      // Reiniciar si la rejilla supera el 70% de celdas negras
      // (la autopista a veces llena la rejilla en modo toroide)
      var umbral = COLS * ROWS * 0.70;
      if (celdasNegras > umbral || celdasNegras < 0) {
        inicializar();
        recalcLayout();
      }
    },

    draw: function (ctx) {
      // Fondo del area
      ctx.fillStyle = 'rgba(17, 17, 27, 0.60)';
      ctx.fillRect(OX, OY, LADO, LADO);

      // Dibujar celdas negras
      // Catppuccin: celdas jovenes en cian, viejas en morado
      // Como no guardamos edad, usamos color fijo con sutil variacion segun posicion
      var margen = CELDA > 4 ? CELDA * 0.08 : 0;
      var s      = CELDA - margen * 2;

      ctx.shadowBlur = 0;

      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          if (!grid[r * COLS + c]) continue;

          var wx = OX + c * CELDA + margen;
          var wy = OY + r * CELDA + margen;

          // Color basado en posicion para dar textura visual sin memoria extra
          // Variacion suave: diagonal normalizada [0..1]
          var t = ((c + r) % 16) / 16;
          // Interpolacion cian (#94e2d5) -> morado (#cba6f7)
          var rCh = Math.round(0x94 + t * (0xcb - 0x94));
          var gCh = Math.round(0xe2 + t * (0xa6 - 0xe2));
          var bCh = Math.round(0xd5 + t * (0xf7 - 0xd5));

          ctx.fillStyle = 'rgb(' + rCh + ',' + gCh + ',' + bCh + ')';
          ctx.fillRect(wx, wy, s, s);
        }
      }

      // Dibujar la hormiga encima con glow
      var hx = OX + (hormigaC + 0.5) * CELDA;
      var hy = OY + (hormigaR + 0.5) * CELDA;
      SW.glow(ctx, hx, hy, CELDA * 1.2, '#f38ba8', '#f38ba8');
      ctx.fillStyle = '#f38ba8';
      ctx.shadowColor = '#f38ba8';
      ctx.shadowBlur  = CELDA * 1.5;
      ctx.fillRect(OX + hormigaC * CELDA + margen, OY + hormigaR * CELDA + margen, s, s);
      ctx.shadowBlur = 0;

      // Texto informativo: pasos totales
      var fontSize = SW.clamp(CELDA * 0.9, 7, 13);
      ctx.fillStyle    = '#cdd6f4';
      ctx.globalAlpha  = 0.55;
      ctx.font         = fontSize + 'px monospace';
      ctx.textAlign    = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('pasos: ' + totalPasos, OX + 3, OY + LADO - 3);
      ctx.globalAlpha = 1;
    },
  };
});
