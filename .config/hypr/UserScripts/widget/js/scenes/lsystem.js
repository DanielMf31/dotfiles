SW.register('L-System', function () {

  // --- Parametros del control ---
  var params = {
    iter:  3,    // iteraciones (2-5)
    angle: 25    // angulo de giro en grados
  };

  // --- Axioma y regla de produccion (arbol de planta) ---
  var AXIOMA = 'X';
  var REGLAS = {
    'X': 'F+[[X]-X]-F[-FX]+X',
    'F': 'FF'
  };

  // Estado de la cadena generada y del recorrido animado
  var cadena      = '';    // cadena actual expandida
  var segmentos   = [];    // lista de segmentos [{x0,y0,x1,y1,profundidad}]
  var progreso    = 0;     // cuantos segmentos se han "dibujado"
  var velProg     = 0;     // velocidad de animacion en segmentos/segundo
  var iterActual  = -1;    // para detectar cambio de params.iter
  var anguloActual = -1;   // para detectar cambio de params.angle

  // -----------------------------------------------
  // Expande el axioma N iteraciones aplicando reglas
  // -----------------------------------------------
  function expandir(n) {
    var s = AXIOMA;
    for (var i = 0; i < n; i++) {
      var siguiente = '';
      for (var j = 0; j < s.length; j++) {
        var c = s[j];
        siguiente += (REGLAS[c] !== undefined) ? REGLAS[c] : c;
      }
      s = siguiente;
    }
    return s;
  }

  // -----------------------------------------------
  // Tortuga: convierte la cadena en lista de segmentos
  // Devuelve {segs, minY, maxY, minX, maxX}
  // -----------------------------------------------
  function tortugar(str, anguloRad) {
    var x = 0, y = 0;
    var dir = -Math.PI / 2;  // apunta hacia arriba
    var pila = [];
    var segs = [];
    var prof = 0;  // profundidad de corchetes (rama)
    var minX = 0, maxX = 0, minY = 0, maxY = 0;

    var longitud = 6;  // longitud base de cada paso F

    for (var i = 0; i < str.length; i++) {
      var c = str[i];
      if (c === 'F') {
        var nx = x + Math.cos(dir) * longitud;
        var ny = y + Math.sin(dir) * longitud;
        segs.push({ x0: x, y0: y, x1: nx, y1: ny, prof: prof });
        x = nx; y = ny;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      } else if (c === '+') {
        dir += anguloRad;
      } else if (c === '-') {
        dir -= anguloRad;
      } else if (c === '[') {
        pila.push({ x: x, y: y, dir: dir });
        prof++;
      } else if (c === ']') {
        var estado = pila.pop();
        if (estado) { x = estado.x; y = estado.y; dir = estado.dir; }
        if (prof > 0) prof--;
      }
      // 'X' es solo marcador de posicion, no dibuja
    }
    return { segs: segs, minX: minX, maxX: maxX, minY: minY, maxY: maxY };
  }

  // -----------------------------------------------
  // Reconstruye el arbol cuando cambian los parametros
  // -----------------------------------------------
  function reconstruir() {
    var n    = Math.round(params.iter);
    var grad = params.angle;
    var rad  = (grad * Math.PI) / 180;

    cadena  = expandir(n);
    var res = tortugar(cadena, rad);
    var segsRaw = res.segs;

    // Centrar el arbol: desplazar para que quede centrado en X y la base al fondo
    var cx  = (res.minX + res.maxX) / 2;
    var top = res.minY;
    var bot = res.maxY;
    var alto = bot - top;

    // Escalar si el arbol excede el area
    var MARGEN = SW.WORLD * 0.85;
    var anchoArbol = res.maxX - res.minX;
    var escala = 1;
    if (alto > MARGEN * 2 || anchoArbol > MARGEN * 2) {
      escala = Math.min((MARGEN * 2) / (alto + 1), (MARGEN * 2) / (anchoArbol + 1));
    }

    // Desplazamiento: base del arbol en y=+MARGEN, centrado en x=0
    var offsetX = -cx * escala;
    var offsetY = (-top * escala) - MARGEN;  // top del arbol queda en -MARGEN

    segmentos = [];
    for (var i = 0; i < segsRaw.length; i++) {
      var s = segsRaw[i];
      segmentos.push({
        x0: s.x0 * escala + offsetX,
        y0: s.y0 * escala + offsetY,
        x1: s.x1 * escala + offsetX,
        y1: s.y1 * escala + offsetY,
        prof: s.prof
      });
    }

    // Velocidad de animacion: completa en ~3 segundos
    var totalSegs = segmentos.length;
    velProg  = totalSegs / 3.0;
    progreso = 0;

    iterActual  = n;
    anguloActual = grad;
  }

  // Construir al inicio
  reconstruir();

  // -----------------------------------------------
  // Color segun profundidad de rama
  // -----------------------------------------------
  function colorRama(prof) {
    // prof 0 = tronco (amarillo-naranja), prof alto = hoja (verde/cian)
    if (prof === 0) return '#fab387';   // naranja (tronco grueso)
    if (prof === 1) return '#f9e2af';   // amarillo
    if (prof === 2) return '#a6e3a1';   // verde
    return '#94e2d5';                   // cian (ramas finas)
  }

  function grosorRama(prof, maxProf) {
    var t = prof / (maxProf + 1);
    return Math.max(0.5, 2.5 - t * 2.0);
  }

  return {
    controls: [
      { id: 'iter',  label: 'Iteraciones', min: 2, max: 5, step: 1,  value: 3  },
      { id: 'angle', label: 'Angulo',      min: 15, max: 35, step: 1, value: 25 }
    ],
    params: params,

    update: function (dt, speed) {
      // Detectar cambio de parametros
      var n    = Math.round(params.iter);
      var grad = params.angle;
      if (n !== iterActual || grad !== anguloActual) {
        reconstruir();
        return;
      }

      // Avanzar la animacion progresiva
      if (progreso < segmentos.length) {
        var avance = velProg * dt * speed;
        progreso += avance;
        if (progreso > segmentos.length) progreso = segmentos.length;
      }
    },

    draw: function (ctx) {
      // Estrellas de fondo tenues
      if (SW.makeStars && SW.drawStars) {
        if (!this._stars) this._stars = SW.makeStars(50, SW.WORLD);
        SW.drawStars(ctx, this._stars, 0.25);
      }

      if (segmentos.length === 0) return;

      // Calcular profundidad maxima para escalar grosor
      var maxProf = 0;
      for (var i = 0; i < segmentos.length; i++) {
        if (segmentos[i].prof > maxProf) maxProf = segmentos[i].prof;
      }

      // Dibujar segmentos hasta progreso actual
      var visible = Math.floor(progreso);
      visible = SW.clamp(visible, 0, segmentos.length);

      // Agrupar por profundidad para reducir cambios de estado (optimizacion)
      // Con pocos cientos de segmentos dibujamos directamente en orden
      ctx.lineCap = 'round';
      for (var j = 0; j < visible; j++) {
        var seg = segmentos[j];
        var col = colorRama(seg.prof);
        var grosor = grosorRama(seg.prof, maxProf);

        ctx.beginPath();
        ctx.strokeStyle = col;
        ctx.lineWidth   = grosor;
        ctx.shadowColor = col;
        ctx.shadowBlur  = seg.prof >= 2 ? 4 : 2;
        ctx.moveTo(seg.x0, seg.y0);
        ctx.lineTo(seg.x1, seg.y1);
        ctx.stroke();
      }

      // Ultimo segmento parcialmente dibujado (transicion suave)
      var fraccion = progreso - Math.floor(progreso);
      if (visible < segmentos.length && fraccion > 0) {
        var sp = segmentos[visible];
        var col2 = colorRama(sp.prof);
        var px = sp.x0 + (sp.x1 - sp.x0) * fraccion;
        var py = sp.y0 + (sp.y1 - sp.y0) * fraccion;
        ctx.beginPath();
        ctx.strokeStyle = col2;
        ctx.lineWidth   = grosorRama(sp.prof, maxProf);
        ctx.shadowColor = col2;
        ctx.shadowBlur  = 4;
        ctx.moveTo(sp.x0, sp.y0);
        ctx.lineTo(px, py);
        ctx.stroke();
      }

      // Etiqueta
      ctx.save();
      ctx.shadowBlur  = 0;
      ctx.font        = '11px monospace';
      ctx.fillStyle   = 'rgba(205,214,244,0.45)';
      ctx.textAlign   = 'center';
      ctx.fillText('L-SYSTEM', 0, SW.WORLD - 10);
      ctx.restore();
    }
  };
});
