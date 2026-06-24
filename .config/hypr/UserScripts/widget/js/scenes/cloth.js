SW.register('Tela', function () {

  // --- Parametros de la simulacion ---
  var ROWS          = 18;       // filas de puntos
  var GRAVITY       = 280;      // aceleracion gravedad (px/s^2)
  var DAMPING       = 0.985;    // amortiguacion Verlet (perdida de energia)
  var CONSTRAINT_IT = 5;        // iteraciones de restriccion por frame
  var GRAB_RADIUS   = 18;       // radio en coords mundo para agarrar punto
  var TIME_SCALE    = 60;       // normalizacion: dt*60 = factor "a 60fps"

  // Paleta Catppuccin
  var COL_LINE      = '#89b4fa'; // azul
  var COL_GRAB      = '#f38ba8'; // rosa
  var COL_PIN       = '#cba6f7'; // morado
  var COL_LABEL     = 'rgba(205,214,244,0.45)';

  // --- Params controlables ---
  var params = {
    viento:   40,   // 0-100
    columnas: 14    // 8-24
  };

  // --- Estado de la simulacion ---
  var puntos   = [];  // { x, y, px, py, pinned }
  var muelles  = [];  // { a, b, restLen }
  var grabIdx  = -1;  // indice del punto agarrado (-1 = ninguno)
  var tiempoT  = 0;   // tiempo acumulado para el viento sinusoidal
  var cols     = 0;   // columnas actuales (para detectar cambio)

  // --- Inicializa la malla de tela ---
  function init() {
    cols = params.columnas;
    puntos  = [];
    muelles = [];
    grabIdx = -1;

    var C = cols;
    var R = ROWS;

    // Ancho/alto de la malla en coords mundo
    var totalW = SW.WORLD * 1.5;
    var totalH = SW.WORLD * 1.1;
    var stepX  = totalW / (C - 1);
    var stepY  = totalH / (R - 1);
    var startX = -totalW / 2;
    var startY = -SW.WORLD * 0.85;

    // Crear puntos
    for (var r = 0; r < R; r++) {
      for (var c = 0; c < C; c++) {
        var px = startX + c * stepX;
        var py = startY + r * stepY;
        puntos.push({
          x:      px,
          y:      py,
          px:     px,   // posicion anterior (Verlet)
          py:     py,
          pinned: (r === 0) // fila superior fija
        });
      }
    }

    // Crear muelles horizontales y verticales
    for (var r = 0; r < R; r++) {
      for (var c = 0; c < C; c++) {
        var i = r * C + c;

        // Muelle horizontal
        if (c < C - 1) {
          var j = r * C + (c + 1);
          muelles.push({ a: i, b: j, restLen: stepX });
        }

        // Muelle vertical
        if (r < R - 1) {
          var j2 = (r + 1) * C + c;
          muelles.push({ a: i, b: j2, restLen: stepY });
        }
      }
    }
  }

  init();

  // --- Intenta agarrar el punto mas cercano al cursor ---
  function tryGrab(wx, wy) {
    var mejor   = -1;
    var mejorD2 = GRAB_RADIUS * GRAB_RADIUS;
    for (var i = 0; i < puntos.length; i++) {
      if (puntos[i].pinned) continue;
      var dx = puntos[i].x - wx;
      var dy = puntos[i].y - wy;
      var d2 = dx * dx + dy * dy;
      if (d2 < mejorD2) { mejorD2 = d2; mejor = i; }
    }
    grabIdx = mejor;
    return grabIdx !== -1;
  }

  // --- Suelta el punto agarrado ---
  function release() {
    grabIdx = -1;
  }

  // --- Aplica una iteracion de restriccion de distancia ---
  function satisfyConstraints() {
    for (var k = 0; k < muelles.length; k++) {
      var m  = muelles[k];
      var pa = puntos[m.a];
      var pb = puntos[m.b];

      var dx   = pb.x - pa.x;
      var dy   = pb.y - pa.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.0001) continue;

      var diff = (dist - m.restLen) / dist * 0.5;
      var ox   = dx * diff;
      var oy   = dy * diff;

      if (!pa.pinned) { pa.x += ox; pa.y += oy; }
      if (!pb.pinned) { pb.x -= ox; pb.y -= oy; }
    }
  }

  // --- Limite del mundo: clampea puntos que escapen demasiado ---
  var WORLD_LIMIT = SW.WORLD * 1.8;

  return {
    controls: [
      { id: 'viento',   label: 'Viento',   min: 0, max: 100, step: 1,  value: 40 },
      { id: 'columnas', label: 'Columnas', min: 8, max: 24,  step: 2,  value: 14 }
    ],
    params: params,

    update: function (dt, speed) {
      // Reiniciar la malla si cambiaron las columnas
      if (params.columnas !== cols) { init(); }

      // Clampear dt para evitar explosiones en frames lentos
      var dtClamped = Math.min(dt, 0.05);
      var eff       = dtClamped * speed;

      // Avanzar tiempo del viento
      tiempoT += eff;

      // Fuerza de viento: seno con variacion lenta
      var fuerzaViento = (params.viento / 100) * 160;
      var windX = fuerzaViento * Math.sin(tiempoT * 0.9)
                + fuerzaViento * 0.3 * Math.sin(tiempoT * 2.1 + 1.0);
      var windY = fuerzaViento * 0.15 * Math.sin(tiempoT * 1.3 + 0.5);

      // Mover punto agarrado al raton en coords de mundo
      if (grabIdx !== -1) {
        var gp = puntos[grabIdx];
        gp.x  = SW.worldMouse.x;
        gp.y  = SW.worldMouse.y;
        gp.px = gp.x;  // congelar posicion anterior para que no salga disparado
        gp.py = gp.y;
      }

      // Integracion de Verlet para cada punto no fijado
      for (var i = 0; i < puntos.length; i++) {
        var p = puntos[i];
        if (p.pinned) continue;
        if (i === grabIdx) continue;

        // Velocidad implicita Verlet
        var vx = (p.x - p.px) * DAMPING;
        var vy = (p.y - p.py) * DAMPING;

        // Fuerza total = gravedad + viento por punto
        var ax = windX;
        var ay = GRAVITY + windY;

        var nx = p.x + vx + ax * eff * eff;
        var ny = p.y + vy + ay * eff * eff;

        // Sanidad: si el punto explota, reiniciarlo a su ultima posicion valida
        if (!isFinite(nx) || !isFinite(ny) ||
            Math.abs(nx) > WORLD_LIMIT || Math.abs(ny) > WORLD_LIMIT) {
          nx = p.x; ny = p.y;
        }

        p.px = p.x;
        p.py = p.y;
        p.x  = nx;
        p.y  = ny;
      }

      // Resolver restricciones de distancia varias veces por frame
      for (var it = 0; it < CONSTRAINT_IT; it++) {
        satisfyConstraints();
      }
    },

    draw: function (ctx) {
      var C = params.columnas;

      // Dibujar muelles como lineas
      ctx.lineWidth   = 1.2;

      for (var k = 0; k < muelles.length; k++) {
        var m  = muelles[k];
        var pa = puntos[m.a];
        var pb = puntos[m.b];

        // Tension relativa para colorear el muelle
        var dx   = pb.x - pa.x;
        var dy   = pb.y - pa.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        var tension = Math.abs(dist - m.restLen) / (m.restLen + 0.001);
        var t = SW.clamp(tension * 3, 0, 1);

        // Interpolar azul (#89b4fa) -> rosa (#f38ba8) segun tension
        var r2 = Math.round(137 + (243 - 137) * t);
        var g2 = Math.round(180 + (139 - 180) * t);
        var b2 = Math.round(250 + (168 - 250) * t);
        ctx.strokeStyle = 'rgba(' + r2 + ',' + g2 + ',' + b2 + ',0.75)';

        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }

      // Marcar puntos fijados (fila superior)
      ctx.fillStyle = COL_PIN;
      for (var c = 0; c < C; c++) {
        var p = puntos[c];
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, SW.TAU);
        ctx.fill();

        // Brillito en el pin
        ctx.save();
        ctx.shadowColor = COL_PIN;
        ctx.shadowBlur  = 6;
        ctx.fill();
        ctx.restore();
      }

      // Resaltar punto agarrado
      if (grabIdx !== -1) {
        var gp = puntos[grabIdx];
        SW.glow(ctx, gp.x, gp.y, 14, COL_GRAB, 'rgba(243,139,168,0)');
        ctx.fillStyle = COL_GRAB;
        ctx.beginPath();
        ctx.arc(gp.x, gp.y, 4, 0, SW.TAU);
        ctx.fill();
      }

      // Etiqueta
      ctx.save();
      ctx.font      = '11px monospace';
      ctx.fillStyle = COL_LABEL;
      ctx.textAlign = 'center';
      ctx.fillText('TELA', 0, SW.WORLD - 10);
      ctx.restore();
    },

    // Metodos de agarre expuestos al motor (si main.js los soporta)
    tryGrab:  tryGrab,
    release:  release,

    // Soporte de raton: el motor puede llamar a onMouseDown/onMouseUp
    onMouseDown: function () {
      tryGrab(SW.worldMouse.x, SW.worldMouse.y);
    },
    onMouseUp: function () {
      release();
    }
  };
});
