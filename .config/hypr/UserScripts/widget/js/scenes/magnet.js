SW.register('Campo Magnetico', function () {

  // --- Parametros del dipolo ---
  var DIPOLO_SEP = 60;   // distancia del polo + al - respecto al centro
  var ROT_SPEED  = 0.18; // radianes por segundo de rotacion del dipolo

  // Angulo actual del eje del dipolo (rad)
  var angle = 0;

  // Numero de lineas de campo a trazar
  var NUM_LINEAS = 20;

  // --- Parametros controlables ---
  var params = {
    intensidad: 50,   // 1-100 escala el campo
    densidad:   30    // 5-60 numero de limaduras en la rejilla
  };

  // --- Precalculo de la rejilla de limaduras ---
  // Se regenera si cambia densidad
  var gridCache = { densidad: -1, puntos: [] };

  function recalcGrid(den) {
    var pts = [];
    var lado = Math.round(Math.sqrt(den * den));
    var paso = (SW.WORLD * 1.8) / (lado - 1);
    var ini  = -SW.WORLD * 0.9;
    for (var r = 0; r < lado; r++) {
      for (var c = 0; c < lado; c++) {
        var px = ini + c * paso;
        var py = ini + r * paso;
        // solo dentro del area circular del mundo
        if (px * px + py * py < SW.WORLD * SW.WORLD * 0.92) {
          pts.push({ x: px, y: py });
        }
      }
    }
    gridCache.densidad = den;
    gridCache.puntos   = pts;
  }

  // Campo magnetico de un dipolo: suma de dos monopolos +/-
  // pPos/pNeg: {x,y} posicion de polo positivo/negativo
  // Devuelve {bx, by} campo en el punto (px,py)
  function campoDipolo(px, py, pPos, pNeg, intensidad) {
    var escala = intensidad * 200 + 1000; // rango util

    // Contribucion polo + (sale del polo)
    var dxP = px - pPos.x;
    var dyP = py - pPos.y;
    var r2P = dxP * dxP + dyP * dyP;
    if (r2P < 1) r2P = 1;
    var r3P = r2P * Math.sqrt(r2P);
    var bxP =  escala * dxP / r3P;
    var byP =  escala * dyP / r3P;

    // Contribucion polo - (entra al polo)
    var dxN = px - pNeg.x;
    var dyN = py - pNeg.y;
    var r2N = dxN * dxN + dyN * dyN;
    if (r2N < 1) r2N = 1;
    var r3N = r2N * Math.sqrt(r2N);
    var bxN = -escala * dxN / r3N;
    var byN = -escala * dyN / r3N;

    return { bx: bxP + bxN, by: byP + byN };
  }

  // Posiciones actuales de los polos segun el angulo del dipolo
  function getPoles() {
    var cos = Math.cos(angle);
    var sin = Math.sin(angle);
    return {
      pPos: { x:  cos * DIPOLO_SEP, y:  sin * DIPOLO_SEP },
      pNeg: { x: -cos * DIPOLO_SEP, y: -sin * DIPOLO_SEP }
    };
  }

  // Traza una linea de campo comenzando en (x0,y0) con paso h durante maxSteps
  // Devuelve array de puntos {x,y}
  function trazarLinea(x0, y0, pPos, pNeg, intensidad, h, maxSteps) {
    var pts = [{ x: x0, y: y0 }];
    var cx = x0, cy = y0;
    var lim = SW.WORLD * 1.05;
    for (var i = 0; i < maxSteps; i++) {
      var b  = campoDipolo(cx, cy, pPos, pNeg, intensidad);
      var mag = Math.sqrt(b.bx * b.bx + b.by * b.by);
      if (mag < 1e-6) break;
      var nx = cx + h * b.bx / mag;
      var ny = cy + h * b.by / mag;
      // Si nos acercamos demasiado a un polo, parar
      var d1 = Math.hypot(nx - pPos.x, ny - pPos.y);
      var d2 = Math.hypot(nx - pNeg.x, ny - pNeg.y);
      if (d1 < 5 || d2 < 5) break;
      if (Math.abs(nx) > lim || Math.abs(ny) > lim) break;
      cx = nx; cy = ny;
      pts.push({ x: cx, y: cy });
    }
    return pts;
  }

  return {
    controls: [
      { id: 'intensidad', label: 'Intensidad', min: 1,  max: 100, step: 1,  value: 50 },
      { id: 'densidad',   label: 'Limaduras',  min: 5,  max: 60,  step: 1,  value: 30 }
    ],
    params: params,

    update: function (dt, speed) {
      // Rotar el dipolo con velocidad escalada por speed
      var delta = SW.clamp(dt, 0, 0.1) * speed;
      angle = (angle + ROT_SPEED * delta) % SW.TAU;

      // Regenerar rejilla si cambio la densidad
      var den = Math.round(params.densidad);
      if (den !== gridCache.densidad) {
        recalcGrid(den);
      }
    },

    draw: function (ctx) {
      // Estrellas de fondo
      if (SW.makeStars && SW.drawStars) {
        if (!this._stars) this._stars = SW.makeStars(50, SW.WORLD);
        SW.drawStars(ctx, this._stars, 0.3);
      }

      var poles = getPoles();
      var pPos  = poles.pPos;
      var pNeg  = poles.pNeg;
      var intens = params.intensidad;

      // --- Dibujar lineas de campo ---
      // Los angulos de salida se reparten uniformemente alrededor del polo +
      var radioSalida = 12;
      var paso = SW.TAU / NUM_LINEAS;
      ctx.save();
      ctx.lineWidth   = 1.1;
      ctx.strokeStyle = 'rgba(203,166,247,0.55)'; // morado tenue
      ctx.shadowColor = '#cba6f7';
      ctx.shadowBlur  = 5;

      for (var k = 0; k < NUM_LINEAS; k++) {
        var a   = paso * k;
        var sx  = pPos.x + Math.cos(a) * radioSalida;
        var sy  = pPos.y + Math.sin(a) * radioSalida;
        var pts = trazarLinea(sx, sy, pPos, pNeg, intens, 6, 260);

        if (pts.length < 2) continue;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (var n = 1; n < pts.length; n++) {
          ctx.lineTo(pts[n].x, pts[n].y);
        }
        ctx.stroke();

        // Flecha indicadora a mitad del recorrido
        var mid = Math.floor(pts.length * 0.45);
        if (mid > 0 && mid < pts.length - 1) {
          var dx = pts[mid + 1].x - pts[mid - 1].x;
          var dy = pts[mid + 1].y - pts[mid - 1].y;
          var ang = Math.atan2(dy, dx);
          ctx.save();
          ctx.translate(pts[mid].x, pts[mid].y);
          ctx.rotate(ang);
          ctx.fillStyle   = '#cba6f7';
          ctx.shadowColor = '#cba6f7';
          ctx.shadowBlur  = 6;
          ctx.beginPath();
          ctx.moveTo( 5, 0);
          ctx.lineTo(-3,  3);
          ctx.lineTo(-3, -3);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();

      // --- Dibujar limaduras (segmentos orientados por el campo) ---
      var puntos = gridCache.puntos;
      var HALF_LEN = 7; // semilongitud de cada limadura en px

      ctx.save();
      ctx.lineWidth = 1.3;

      for (var i = 0; i < puntos.length; i++) {
        var px = puntos[i].x;
        var py = puntos[i].y;
        var b  = campoDipolo(px, py, pPos, pNeg, intens);
        var mag = Math.sqrt(b.bx * b.bx + b.by * b.by);
        if (mag < 1e-9) continue;

        var nx2 = b.bx / mag;
        var ny2 = b.by / mag;

        // Intensidad visual: mas brillo cerca de los polos (campo mas intenso)
        var logMag  = Math.log(1 + mag * 0.001);
        var bright  = SW.clamp(logMag / 6, 0, 1);
        // color: cian en campo debil, azul en campo fuerte
        var r2 = Math.round(148 + (137 - 148) * bright);
        var g2 = Math.round(226 + (180 - 226) * bright);
        var bl = Math.round(213 + (250 - 213) * bright);
        var alpha = 0.35 + bright * 0.55;

        ctx.strokeStyle = 'rgba(' + r2 + ',' + g2 + ',' + bl + ',' + alpha.toFixed(2) + ')';
        ctx.shadowColor = 'rgba(' + r2 + ',' + g2 + ',' + bl + ',0.4)';
        ctx.shadowBlur  = bright * 4;

        ctx.beginPath();
        ctx.moveTo(px - nx2 * HALF_LEN, py - ny2 * HALF_LEN);
        ctx.lineTo(px + nx2 * HALF_LEN, py + ny2 * HALF_LEN);
        ctx.stroke();
      }
      ctx.restore();

      // --- Dibujar polos ---
      // Polo positivo (norte): rojo/rosa con glow
      SW.glow(ctx, pPos.x, pPos.y, 14, '#f38ba8', 'rgba(243,139,168,0.0)');
      ctx.save();
      ctx.fillStyle   = '#f38ba8';
      ctx.shadowColor = '#f38ba8';
      ctx.shadowBlur  = 18;
      ctx.beginPath();
      ctx.arc(pPos.x, pPos.y, 7, 0, SW.TAU);
      ctx.fill();
      ctx.font        = 'bold 9px monospace';
      ctx.fillStyle   = '#1e1e2e';
      ctx.textAlign   = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowBlur  = 0;
      ctx.fillText('N', pPos.x, pPos.y);
      ctx.restore();

      // Polo negativo (sur): azul con glow
      SW.glow(ctx, pNeg.x, pNeg.y, 14, '#89b4fa', 'rgba(137,180,250,0.0)');
      ctx.save();
      ctx.fillStyle   = '#89b4fa';
      ctx.shadowColor = '#89b4fa';
      ctx.shadowBlur  = 18;
      ctx.beginPath();
      ctx.arc(pNeg.x, pNeg.y, 7, 0, SW.TAU);
      ctx.fill();
      ctx.font        = 'bold 9px monospace';
      ctx.fillStyle   = '#1e1e2e';
      ctx.textAlign   = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowBlur  = 0;
      ctx.fillText('S', pNeg.x, pNeg.y);
      ctx.restore();

      // Etiqueta de escena
      ctx.save();
      ctx.font      = '11px monospace';
      ctx.fillStyle = 'rgba(205,214,244,0.4)';
      ctx.textAlign = 'center';
      ctx.fillText('CAMPO MAGNETICO', 0, SW.WORLD - 10);
      ctx.restore();
    }
  };
});
