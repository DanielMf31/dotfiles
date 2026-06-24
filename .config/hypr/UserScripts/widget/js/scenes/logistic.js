SW.register('Mapa Logistico', function () {

  // --- Parametros del diagrama de bifurcacion ---
  var params = {
    detalle:  300,   // iteraciones que se guardan por cada r (puntos visibles)
    velocidad: 4,    // columnas de r procesadas por frame
  };

  // Rango de r que se visualiza
  var R_MIN = 2.5;
  var R_MAX = 4.0;

  // Iteraciones de calentamiento (se descartan para dejar solo el atractor)
  var WARMUP = 300;

  // Resolucion horizontal: numero de valores de r en el barrido
  var R_STEPS = 800;

  // Indice del barrido actual (se avanza frame a frame)
  var rIndex = 0;

  // Buffer de puntos: cada elemento es { rx, ry } en coordenadas de mundo
  // rx, ry ya precalculados en [-WORLD, WORLD]
  var puntos = [];

  // Dimensiones del area de dibujo en coordenadas de mundo
  var W  = SW.WORLD;          // 320
  var PAD_L = 40;             // margen izquierdo para eje Y
  var PAD_B = 30;             // margen inferior para eje X
  var PAD_T = 18;             // margen superior
  var PAD_R = 12;             // margen derecho

  // Area interior del grafico en coords de mundo (de -W a W)
  // eje X: r en [R_MIN, R_MAX]  ->  px en [-W + PAD_L,  W - PAD_R]
  // eje Y: x en [0, 1]          ->  py en [-W + PAD_B,  W - PAD_T]
  var GX0 = -W + PAD_L;
  var GX1 =  W - PAD_R;
  var GY0 = -W + PAD_B;   // x=0 queda abajo
  var GY1 =  W - PAD_T;   // x=1 queda arriba

  // Convierte r en px horizontal de mundo
  function rToX(r) {
    return GX0 + (r - R_MIN) / (R_MAX - R_MIN) * (GX1 - GX0);
  }

  // Convierte valor x en py vertical de mundo
  function xToY(xv) {
    return GY0 + xv * (GY1 - GY0);
  }

  // Computa e inserta los puntos para UN valor de r
  function computeR(r) {
    var px = rToX(r);
    // calentamiento
    var xv = 0.5;
    for (var i = 0; i < WARMUP; i++) {
      xv = r * xv * (1.0 - xv);
      if (!isFinite(xv) || xv <= 0 || xv >= 1) { xv = 0.5; break; }
    }
    // puntos visibles
    var det = params.detalle | 0;
    for (var j = 0; j < det; j++) {
      xv = r * xv * (1.0 - xv);
      if (!isFinite(xv) || xv < 0 || xv > 1) { xv = 0.5; break; }
      puntos.push({ px: px, py: xToY(xv) });
    }
  }

  // Reinicia el diagrama
  function reset() {
    rIndex = 0;
    puntos = [];
  }

  reset();

  // --- Controles ---
  var controls = [
    { id: 'detalle',   label: 'Detalle (pts/r)',   min: 50,  max: 600, step: 50,  value: 300 },
    { id: 'velocidad', label: 'Velocidad dibujo',  min: 1,   max: 20,  step: 1,   value: 4   },
  ];

  // Guardamos los valores anteriores para detectar cambio de parametros
  var prevDetalle   = params.detalle;

  // --- Logica de actualizacion ---
  function update(dt, speed) {
    // Si cambia el detalle, reiniciar para que sea coherente
    if ((params.detalle | 0) !== (prevDetalle | 0)) {
      prevDetalle = params.detalle | 0;
      reset();
    }

    // Avanzar el barrido varios pasos por frame segun velocidad
    var pasos = Math.max(1, (params.velocidad | 0)) * Math.max(0.1, speed) | 0;
    pasos = SW.clamp(pasos, 1, 40);

    for (var k = 0; k < pasos; k++) {
      if (rIndex >= R_STEPS) break;
      var r = R_MIN + (rIndex / (R_STEPS - 1)) * (R_MAX - R_MIN);
      computeR(r);
      rIndex++;
    }
  }

  // --- Dibujo ---
  function draw(ctx) {
    // Fondo del area interior (muy sutil)
    ctx.save();
    ctx.fillStyle = 'rgba(17,17,27,0.55)';
    ctx.fillRect(GX0, GY0, GX1 - GX0, GY1 - GY0);

    // --- Puntos del diagrama ---
    // Coloreamos segun la posicion vertical (valor x) para dar profundidad visual
    // Usamos un unico path de puntos pequeños para eficiencia
    var len = puntos.length;
    if (len > 0) {
      // Agrupamos por "banda de color" en 4 franjas de x para evitar miles de fillStyle changes
      // Colores Catppuccin
      var colores = ['#cba6f7', '#89b4fa', '#94e2d5', '#a6e3a1'];
      var bandas  = [[], [], [], []];
      var rango   = GY1 - GY0;

      for (var i = 0; i < len; i++) {
        var p   = puntos[i];
        var frac = rango > 0 ? (p.py - GY0) / rango : 0;
        var bi  = SW.clamp(Math.floor(frac * 4), 0, 3);
        bandas[bi].push(p);
      }

      for (var b = 0; b < 4; b++) {
        var pts = bandas[b];
        if (pts.length === 0) continue;
        ctx.fillStyle = colores[b];
        ctx.globalAlpha = 0.72;
        for (var pi = 0; pi < pts.length; pi++) {
          ctx.fillRect(pts[pi].px - 0.6, pts[pi].py - 0.6, 1.2, 1.2);
        }
      }
      ctx.globalAlpha = 1.0;
    }

    // --- Ejes ---
    ctx.strokeStyle = '#6c7086';
    ctx.lineWidth   = 1;
    ctx.globalAlpha = 0.9;

    // Eje X (horizontal, abajo)
    ctx.beginPath();
    ctx.moveTo(GX0, GY0);
    ctx.lineTo(GX1, GY0);
    ctx.stroke();

    // Eje Y (vertical, izquierda)
    ctx.beginPath();
    ctx.moveTo(GX0, GY0);
    ctx.lineTo(GX0, GY1);
    ctx.stroke();

    ctx.globalAlpha = 1.0;

    // --- Etiquetas de los ejes ---
    ctx.font      = 'bold 11px monospace';
    ctx.textAlign = 'center';

    // Etiqueta eje X: titulo y valores
    ctx.fillStyle = '#cdd6f4';
    ctx.fillText('r', 0, GY0 - 14);

    // Marcas de r: 2.5, 3.0, 3.5, 4.0
    var marcasR = [2.5, 3.0, 3.5, 4.0];
    ctx.font = '9px monospace';
    ctx.fillStyle = '#6c7086';
    for (var mi = 0; mi < marcasR.length; mi++) {
      var mx = rToX(marcasR[mi]);
      ctx.beginPath();
      ctx.moveTo(mx, GY0);
      ctx.lineTo(mx, GY0 - 4);
      ctx.strokeStyle = '#6c7086';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillText(marcasR[mi].toFixed(1), mx, GY0 - 7);
    }

    // Marcas de x (eje Y): 0.0, 0.25, 0.5, 0.75, 1.0
    var marcasX = [0.0, 0.25, 0.5, 0.75, 1.0];
    ctx.textAlign = 'right';
    for (var xi = 0; xi < marcasX.length; xi++) {
      var my = xToY(marcasX[xi]);
      ctx.beginPath();
      ctx.moveTo(GX0, my);
      ctx.lineTo(GX0 + 4, my);
      ctx.strokeStyle = '#6c7086';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillText(marcasX[xi].toFixed(2), GX0 - 3, my + 3);
    }

    // Titulo
    ctx.font      = 'bold 12px monospace';
    ctx.fillStyle = '#cba6f7';
    ctx.textAlign = 'center';
    ctx.shadowColor = '#cba6f7';
    ctx.shadowBlur  = 8;
    ctx.fillText('Diagrama de Bifurcacion', 0, GY1 + 14);
    ctx.shadowBlur = 0;

    // Etiqueta eje Y
    ctx.save();
    ctx.font      = 'bold 10px monospace';
    ctx.fillStyle = '#89b4fa';
    ctx.translate(GX0 - 28, (GY0 + GY1) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText('x (atractor)', 0, 0);
    ctx.restore();

    // Barra de progreso del barrido
    if (rIndex < R_STEPS) {
      var progX = rToX(R_MIN + (rIndex / R_STEPS) * (R_MAX - R_MIN));
      ctx.strokeStyle = '#f9e2af';
      ctx.globalAlpha = 0.5;
      ctx.lineWidth   = 1;
      ctx.beginPath();
      ctx.moveTo(progX, GY0);
      ctx.lineTo(progX, GY1);
      ctx.stroke();
      ctx.globalAlpha = 1.0;
    }

    ctx.restore();
  }

  return {
    controls: controls,
    params:   params,
    update:   update,
    draw:     draw,
  };
});
