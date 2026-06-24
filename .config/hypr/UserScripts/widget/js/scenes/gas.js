SW.register('Gas', function () {

  // --- Parametros configurables ---
  var params = {
    num:   80,   // numero de particulas
    temp:  1.0   // temperatura (escala de velocidad base)
  };

  // Radio del recinto cuadrado (semi-lado)
  var BOX  = SW.WORLD - 20;
  // Radio de cada particula
  var R    = 5;
  // Velocidad base de referencia (px/s a temp=1)
  var V0   = 90;
  // Masa uniforme (solo importa para colisiones elasticas; es 1)

  // --- Estado ---
  var particles = [];

  // Colores segun velocidad: frio=cian, medio=azul/morado, caliente=rosa/naranja
  // Catppuccin: cian #94e2d5, azul #89b4fa, morado #cba6f7, rosa #f38ba8, naranja #fab387
  var COLD_R = 0x94, COLD_G = 0xe2, COLD_B = 0xd5;
  var MED_R  = 0xcb, MED_G  = 0xa6, MED_B  = 0xf7;
  var HOT_R  = 0xfa, HOT_G  = 0xb3, HOT_B  = 0x87;

  function velColor(speed, vMax) {
    var t = SW.clamp(speed / (vMax + 0.001), 0, 1);
    var r, g, b;
    if (t < 0.5) {
      var s = t * 2;
      r = Math.round(COLD_R + (MED_R - COLD_R) * s);
      g = Math.round(COLD_G + (MED_G - COLD_G) * s);
      b = Math.round(COLD_B + (MED_B - COLD_B) * s);
    } else {
      var s = (t - 0.5) * 2;
      r = Math.round(MED_R + (HOT_R - MED_R) * s);
      g = Math.round(MED_G + (HOT_G - MED_G) * s);
      b = Math.round(MED_B + (HOT_B - MED_B) * s);
    }
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function initParticles(n, temp) {
    particles = [];
    for (var i = 0; i < n; i++) {
      // Posicion aleatoria dentro del recinto (sin solaparse demasiado)
      var x = SW.rand(-BOX + R, BOX - R);
      var y = SW.rand(-BOX + R, BOX - R);
      // Velocidad aleatoria con modulo ~V0*temp y angulo aleatorio
      var angle = SW.rand(0, SW.TAU);
      var speed = V0 * temp * (0.5 + SW.rand(0, 1.0));
      particles.push({
        x:  x,
        y:  y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed
      });
    }
  }

  initParticles(params.num, params.temp);

  // Cache para detectar cambio de num/temp entre frames
  var _lastNum  = params.num;
  var _lastTemp = params.temp;

  // --- Division espacial en celda (grid grueso para reducir O(N^2)) ---
  // Tamanio de celda = 2*R (diametro) para detectar candidatos a colision
  var CELL  = R * 3;
  var GCOLS = Math.ceil((BOX * 2) / CELL) + 2;
  var grid  = [];

  function buildGrid() {
    // Limpiar
    for (var c = 0; c < grid.length; c++) grid[c].length = 0;
    while (grid.length < GCOLS * GCOLS) grid.push([]);
    for (var c = 0; c < GCOLS * GCOLS; c++) grid[c].length = 0;

    for (var i = 0; i < particles.length; i++) {
      var p  = particles[i];
      var ci = Math.floor((p.x + BOX) / CELL);
      var cj = Math.floor((p.y + BOX) / CELL);
      ci = SW.clamp(ci, 0, GCOLS - 1);
      cj = SW.clamp(cj, 0, GCOLS - 1);
      grid[cj * GCOLS + ci].push(i);
    }
  }

  function resolveParticleCollisions() {
    buildGrid();

    for (var i = 0; i < particles.length; i++) {
      var a  = particles[i];
      var ci = Math.floor((a.x + BOX) / CELL);
      var cj = Math.floor((a.y + BOX) / CELL);
      ci = SW.clamp(ci, 0, GCOLS - 1);
      cj = SW.clamp(cj, 0, GCOLS - 1);

      // Revisar celda propia y 8 vecinas
      for (var di = -1; di <= 1; di++) {
        for (var dj = -1; dj <= 1; dj++) {
          var ni = ci + di;
          var nj = cj + dj;
          if (ni < 0 || ni >= GCOLS || nj < 0 || nj >= GCOLS) continue;
          var cell = grid[nj * GCOLS + ni];
          for (var k = 0; k < cell.length; k++) {
            var j = cell[k];
            if (j <= i) continue; // cada par una sola vez

            var b  = particles[j];
            var dx = b.x - a.x;
            var dy = b.y - a.y;
            var d2 = dx * dx + dy * dy;
            var minD = R * 2;

            if (d2 < minD * minD && d2 > 0.0001) {
              var dist = Math.sqrt(d2);
              // Separar para evitar solapamiento
              var overlap = (minD - dist) * 0.5;
              var nx = dx / dist;
              var ny = dy / dist;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;

              // Colision elastica de masas iguales: intercambio de componentes normales
              var dvx = b.vx - a.vx;
              var dvy = b.vy - a.vy;
              var dot = dvx * nx + dvy * ny;
              if (dot < 0) continue; // ya se separan
              a.vx += dot * nx;
              a.vy += dot * ny;
              b.vx -= dot * nx;
              b.vy -= dot * ny;
            }
          }
        }
      }
    }
  }

  // Limitar velocidad maxima para evitar tunneling y NaN
  var V_MAX = V0 * 4;

  function clampVelocity(p) {
    var s2 = p.vx * p.vx + p.vy * p.vy;
    if (s2 > V_MAX * V_MAX) {
      var s = Math.sqrt(s2);
      p.vx = (p.vx / s) * V_MAX;
      p.vy = (p.vy / s) * V_MAX;
    }
  }

  // Variable para velocidad maxima observada (para colorear)
  var _vMax = V0;

  return {
    controls: [
      { id: 'num',  label: 'Particulas', min: 20, max: 200, step: 5,   value: 80  },
      { id: 'temp', label: 'Temperatura', min: 0.2, max: 3.0, step: 0.1, value: 1.0 }
    ],
    params: params,

    update: function (dt, speed) {
      // Reiniciar si cambian los controles
      var needReinit = false;
      if (params.num !== _lastNum) {
        _lastNum = params.num;
        needReinit = true;
      }
      if (Math.abs(params.temp - _lastTemp) > 0.001) {
        _lastTemp = params.temp;
        needReinit = true;
      }
      if (needReinit) {
        initParticles(params.num, params.temp);
        return;
      }

      // Sub-pasos para mayor estabilidad a velocidades altas
      var eff   = speed * dt;
      var STEPS = 2;
      var subDt = eff / STEPS;

      for (var s = 0; s < STEPS; s++) {
        // Mover
        for (var i = 0; i < particles.length; i++) {
          var p = particles[i];
          p.x += p.vx * subDt;
          p.y += p.vy * subDt;

          // Rebote con las paredes del recinto
          if (p.x < -BOX + R) { p.x = -BOX + R; if (p.vx < 0) p.vx = -p.vx; }
          if (p.x >  BOX - R) { p.x =  BOX - R; if (p.vx > 0) p.vx = -p.vx; }
          if (p.y < -BOX + R) { p.y = -BOX + R; if (p.vy < 0) p.vy = -p.vy; }
          if (p.y >  BOX - R) { p.y =  BOX - R; if (p.vy > 0) p.vy = -p.vy; }

          clampVelocity(p);
        }

        // Colisiones entre particulas
        resolveParticleCollisions();
      }

      // Actualizar velocidad maxima observada para colorado
      var vSum = 0;
      var vM   = 0;
      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        var sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        if (sp > vM) vM = sp;
        vSum += sp;
      }
      // Suavizar para que el color no salte
      _vMax += (vM - _vMax) * 0.05;
      if (_vMax < 1) _vMax = 1;
    },

    draw: function (ctx) {
      // Recinto: borde cuadrado tenue
      ctx.save();
      ctx.strokeStyle = 'rgba(108,112,134,0.5)';
      ctx.lineWidth   = 1.5;
      ctx.strokeRect(-BOX, -BOX, BOX * 2, BOX * 2);
      ctx.restore();

      // Dibujar particulas
      for (var i = 0; i < particles.length; i++) {
        var p     = particles[i];
        var speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        var col   = velColor(speed, _vMax);

        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, R, 0, SW.TAU);
        ctx.fillStyle   = col;
        ctx.shadowColor = col;
        ctx.shadowBlur  = 6;
        ctx.fill();
        ctx.restore();
      }

      // Etiqueta
      ctx.save();
      ctx.font      = '11px monospace';
      ctx.fillStyle = 'rgba(205,214,244,0.4)';
      ctx.textAlign = 'center';
      ctx.fillText('GAS', 0, BOX - 8);
      ctx.restore();
    }
  };
});
