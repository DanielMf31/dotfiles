SW.register('Juego del Caos', function () {

  // --- Parametros controlables ---
  var params = {
    vertices: 3,   // numero de vertices del poligono base
    factor:   50,  // porcentaje de salto hacia el vertice (40-60 => 0.4-0.6)
  };

  // --- Estado interno ---
  var pts    = [];   // puntos acumulados (buffer circular)
  var MAX_PTS = 8000;
  var head   = 0;    // puntero para buffer circular
  var count  = 0;    // cuantos puntos validos hay

  var cx = 0, cy = 0; // posicion actual del "saltador"
  var verts  = [];    // vertices del poligono
  var prevK  = -1;    // guardamos K anterior para detectar cambio
  var prevF  = -1;    // guardamos factor anterior para detectar cambio

  // Radio del circulo en el que colocamos los vertices
  var R_VERTS = SW.WORLD * 0.75;

  // Paleta Catppuccin por indice de vertice (hasta 6 vertices)
  var PALETTE = [
    '#cba6f7', // morado
    '#89b4fa', // azul
    '#94e2d5', // cian
    '#a6e3a1', // verde
    '#f38ba8', // rosa
    '#fab387', // naranja
  ];

  // Inicializa vertices y reinicia la nube de puntos
  function init(k) {
    verts = [];
    var offset = -Math.PI / 2; // primer vertice arriba
    for (var i = 0; i < k; i++) {
      var a = offset + (SW.TAU / k) * i;
      verts.push({ x: Math.cos(a) * R_VERTS, y: Math.sin(a) * R_VERTS });
    }

    // Punto de partida: centro aproximado
    cx = SW.rand(-10, 10);
    cy = SW.rand(-10, 10);

    // Limpiar buffer
    pts   = new Array(MAX_PTS);
    head  = 0;
    count = 0;

    // Quemar los primeros 50 pasos (evitan el punto de partida visible)
    var f = params.factor / 100;
    for (var s = 0; s < 50; s++) {
      var vi = Math.floor(SW.rand(0, k - 0.0001));
      cx = cx + (verts[vi].x - cx) * f;
      cy = cy + (verts[vi].y - cy) * f;
    }
  }

  // Anado un punto al buffer circular con su color de vertice
  function addPoint(x, y, vi) {
    pts[head] = { x: x, y: y, vi: vi };
    head = (head + 1) % MAX_PTS;
    if (count < MAX_PTS) count++;
  }

  // --- Puntos nuevos por frame (controlado por dt y speed) ---
  var PTS_PER_SEC = 3000; // puntos acumulados por segundo a speed=1

  init(params.vertices);
  prevK = params.vertices;
  prevF = params.factor;

  return {
    controls: [
      { id: 'vertices', label: 'Vertices', min: 3, max: 6, step: 1, value: 3 },
      { id: 'factor',   label: 'Factor %',  min: 40, max: 60, step: 1, value: 50 },
    ],
    params: params,

    update: function (dt, speed) {
      var k = Math.round(params.vertices);
      var f = params.factor / 100;

      // Reiniciar si cambiaron los parametros relevantes
      if (k !== prevK || params.factor !== prevF) {
        init(k);
        prevK = k;
        prevF = params.factor;
        return;
      }

      // Cantidad de pasos este frame, escalada por speed
      var steps = Math.round(PTS_PER_SEC * dt * speed);
      steps = SW.clamp(steps, 1, 1200); // tope para no bloquear el hilo

      for (var s = 0; s < steps; s++) {
        var vi = Math.floor(SW.rand(0, k - 0.0001));
        // Evitar NaN: salto parcial
        var nx = cx + (verts[vi].x - cx) * f;
        var ny = cy + (verts[vi].y - cy) * f;

        // Guardia contra NaN / infinito
        if (!isFinite(nx) || !isFinite(ny)) {
          cx = SW.rand(-10, 10);
          cy = SW.rand(-10, 10);
          continue;
        }
        cx = nx;
        cy = ny;
        addPoint(cx, cy, vi);
      }
    },

    draw: function (ctx) {
      // Estrellas de fondo muy tenues
      if (SW.makeStars && SW.drawStars) {
        if (!this._stars) this._stars = SW.makeStars(50, SW.WORLD);
        SW.drawStars(ctx, this._stars, 0.20);
      }

      // Dibujar puntos acumulados
      var limit = count;
      // Recorremos el buffer en orden de insercion
      var start = count < MAX_PTS ? 0 : head; // el mas antiguo
      for (var i = 0; i < limit; i++) {
        var idx = (start + i) % MAX_PTS;
        var p   = pts[idx];
        if (!p) continue;
        var col = PALETTE[p.vi % PALETTE.length];

        // Brillo suave solo en los ultimos puntos para no saturar
        var age = i / limit; // 0=antiguo, 1=reciente
        if (age > 0.98) {
          ctx.shadowColor = col;
          ctx.shadowBlur  = 4;
        } else {
          ctx.shadowBlur = 0;
        }

        ctx.fillStyle = col;
        ctx.fillRect(p.x - 0.5, p.y - 0.5, 1, 1);
      }
      ctx.shadowBlur = 0;

      // Dibujar vertices del poligono (circulos pequenos)
      var k = verts.length;
      for (var v = 0; v < k; v++) {
        var vx = verts[v].x;
        var vy = verts[v].y;
        var vc = PALETTE[v % PALETTE.length];

        ctx.beginPath();
        ctx.arc(vx, vy, 5, 0, SW.TAU);
        ctx.fillStyle = vc;
        ctx.shadowColor = vc;
        ctx.shadowBlur  = 10;
        ctx.fill();
        ctx.shadowBlur = 0;

        // Numero del vertice
        ctx.save();
        ctx.font      = '10px monospace';
        ctx.fillStyle = '#cdd6f4';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        // Desplazar la etiqueta radialmente hacia fuera
        var lx = vx * 1.12;
        var ly = vy * 1.12;
        ctx.fillText(v + 1, lx, ly);
        ctx.restore();
      }

      // Contador de puntos y etiqueta
      ctx.save();
      ctx.font        = '10px monospace';
      ctx.fillStyle   = 'rgba(205,214,244,0.4)';
      ctx.textAlign   = 'center';
      ctx.fillText('CAOS  ' + count + ' pts', 0, SW.WORLD - 10);
      ctx.restore();
    },
  };
});
