SW.register('Autoensamblaje', function () {

  // --- Parametros configurables ---
  var params = {
    num:    60,   // numero de particulas
    fuerza: 1.0,  // fuerza de enlace (rigidez del muelle)
    temp:   0.5   // temperatura: cuanto mas alta, mas rupturas y movimiento
  };

  // --- Constantes fisicas ---
  var BOX       = SW.WORLD - 24;  // semi-lado del recinto
  var R         = 9;              // radio visual de cada particula
  var R2        = R * 2;          // distancia de contacto
  var BOND_DIST = R2 * 1.15;      // distancia de equilibrio del enlace
  var BOND_BREAK= R2 * 2.8;       // distancia a la que se rompe el enlace
  var V0        = 70;             // velocidad base a temp=1
  var V_MAX     = 400;            // limite antibloqueo/NaN
  var MAX_BONDS = 2;              // maximo de enlaces por particula (1 o 2 sitios)
  var DAMP      = 0.985;          // amortiguacion suave por frame

  // Colores Catppuccin segun estado: libre=azul, enlazado=morado/cian, stress=rosa
  var COL_FREE   = '#89b4fa';
  var COL_BONDED = '#cba6f7';
  var COL_CHAIN  = '#94e2d5';
  var COL_BOND   = 'rgba(166,227,161,0.55)';  // linea de enlace verde tenue

  // --- Estado ---
  var particles = [];
  var bonds     = [];   // { a: idx, b: idx, len0: numero }

  // ---- Inicializacion ----
  function initSystem(n) {
    particles = [];
    bonds     = [];
    var margin = R + 4;
    var span   = BOX - margin;
    for (var i = 0; i < n; i++) {
      var ang = SW.rand(0, SW.TAU);
      var spd = V0 * params.temp * (0.4 + SW.rand(0, 0.8));
      particles.push({
        x:   SW.rand(-span, span),
        y:   SW.rand(-span, span),
        vx:  Math.cos(ang) * spd,
        vy:  Math.sin(ang) * spd,
        bonds: 0    // contador de enlaces activos
      });
    }
  }

  initSystem(params.num);

  // Cache para detectar cambios de controles
  var _lastNum    = params.num;
  var _lastTemp   = params.temp;
  var _lastFuerza = params.fuerza;

  // ---- Grid espacial (celda = R2*3) para busqueda eficiente ----
  var CELL  = R2 * 3;
  var GCOLS = Math.ceil((BOX * 2) / CELL) + 2;
  var grid  = [];

  function buildGrid() {
    var total = GCOLS * GCOLS;
    while (grid.length < total) grid.push([]);
    for (var c = 0; c < total; c++) grid[c].length = 0;
    for (var i = 0; i < particles.length; i++) {
      var p  = particles[i];
      var ci = Math.floor((p.x + BOX) / CELL);
      var cj = Math.floor((p.y + BOX) / CELL);
      ci = SW.clamp(ci, 0, GCOLS - 1);
      cj = SW.clamp(cj, 0, GCOLS - 1);
      grid[cj * GCOLS + ci].push(i);
    }
  }

  // ---- Comprueba si ya existe un enlace entre a y b ----
  function hasBond(ia, ib) {
    for (var k = 0; k < bonds.length; k++) {
      if ((bonds[k].a === ia && bonds[k].b === ib) ||
          (bonds[k].a === ib && bonds[k].b === ia)) return true;
    }
    return false;
  }

  // ---- Fuerzas de enlace (muelles) ----
  function applyBonds(kSpring) {
    for (var k = bonds.length - 1; k >= 0; k--) {
      var bond = bonds[k];
      var a = particles[bond.a];
      var b = particles[bond.b];
      var dx  = b.x - a.x;
      var dy  = b.y - a.y;
      var d2  = dx * dx + dy * dy;
      if (d2 < 0.0001) { d2 = 0.0001; }
      var dist = Math.sqrt(d2);

      // Ruptura si se estira demasiado
      if (dist > BOND_BREAK) {
        a.bonds--;
        b.bonds--;
        bonds.splice(k, 1);
        continue;
      }

      // Fuerza de muelle: F = k * (dist - len0)
      var stretch = dist - bond.len0;
      var f = kSpring * stretch / dist;  // dividir por dist para normalizar
      a.vx += dx * f;
      a.vy += dy * f;
      b.vx -= dx * f;
      b.vy -= dy * f;
    }
  }

  // ---- Colisiones rigidas + formacion de enlaces ----
  function resolveCollisionsAndBond(pTemp) {
    buildGrid();

    // Probabilidad de enlazar: inversa de temperatura
    // A alta temp los enlaces se rompen mas facilmente y es menos probable que se formen
    var pBond = SW.clamp(0.6 - pTemp * 0.35, 0.02, 0.7);

    for (var i = 0; i < particles.length; i++) {
      var a  = particles[i];
      var ci = Math.floor((a.x + BOX) / CELL);
      var cj = Math.floor((a.y + BOX) / CELL);
      ci = SW.clamp(ci, 0, GCOLS - 1);
      cj = SW.clamp(cj, 0, GCOLS - 1);

      for (var di = -1; di <= 1; di++) {
        for (var dj = -1; dj <= 1; dj++) {
          var ni = ci + di;
          var nj = cj + dj;
          if (ni < 0 || ni >= GCOLS || nj < 0 || nj >= GCOLS) continue;
          var cell = grid[nj * GCOLS + ni];

          for (var kk = 0; kk < cell.length; kk++) {
            var j = cell[kk];
            if (j <= i) continue;

            var b  = particles[j];
            var dx = b.x - a.x;
            var dy = b.y - a.y;
            var d2 = dx * dx + dy * dy;
            var minD = R2;

            if (d2 < minD * minD && d2 > 0.0001) {
              var dist    = Math.sqrt(d2);
              var overlap = (minD - dist) * 0.5;
              var nx = dx / dist;
              var ny = dy / dist;

              // Separar fisicamente
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;

              // Colision elastica (masas iguales)
              var dvx = b.vx - a.vx;
              var dvy = b.vy - a.vy;
              var dot = dvx * nx + dvy * ny;
              if (dot < 0) {
                a.vx += dot * nx;
                a.vy += dot * ny;
                b.vx -= dot * nx;
                b.vy -= dot * ny;
              }

              // Intentar formar enlace si ambas tienen sitios libres
              if (a.bonds < MAX_BONDS && b.bonds < MAX_BONDS && !hasBond(i, j)) {
                if (Math.random() < pBond) {
                  bonds.push({ a: i, b: j, len0: BOND_DIST });
                  a.bonds++;
                  b.bonds++;
                }
              }
            }
          }
        }
      }
    }
  }

  // ---- Ruptura termica espontanea ----
  function thermalBreak(pTemp, dt) {
    // Tasa de ruptura: mayor a mayor temperatura
    var rate = pTemp * pTemp * 0.8 * dt;
    for (var k = bonds.length - 1; k >= 0; k--) {
      if (Math.random() < rate) {
        var bond = bonds[k];
        particles[bond.a].bonds--;
        particles[bond.b].bonds--;
        bonds.splice(k, 1);
      }
    }
  }

  // ---- Limitar velocidad ----
  function clampVel(p) {
    var s2 = p.vx * p.vx + p.vy * p.vy;
    if (s2 > V_MAX * V_MAX) {
      var s = Math.sqrt(s2);
      p.vx = p.vx / s * V_MAX;
      p.vy = p.vy / s * V_MAX;
    }
  }

  // ====================================================
  return {
    controls: [
      { id: 'num',    label: 'Particulas',     min: 20,  max: 120,  step: 5,   value: 60  },
      { id: 'fuerza', label: 'Enlace',         min: 0.5, max: 5.0,  step: 0.1, value: 1.0 },
      { id: 'temp',   label: 'Temperatura',    min: 0.1, max: 2.0,  step: 0.1, value: 0.5 }
    ],
    params: params,

    update: function (dt, speed) {
      // Reiniciar si cambia el numero de particulas
      if (params.num !== _lastNum) {
        _lastNum = params.num;
        initSystem(params.num);
        return;
      }
      // Si temperatura sube mucho de golpe, agitar (sin reiniciar estructura)
      if (params.temp !== _lastTemp) {
        var dT = params.temp - _lastTemp;
        _lastTemp = params.temp;
        // Dar un kick de velocidad proporcional al incremento
        if (dT > 0) {
          for (var i = 0; i < particles.length; i++) {
            var p   = particles[i];
            var ang = SW.rand(0, SW.TAU);
            var kk  = V0 * dT * 0.5;
            p.vx += Math.cos(ang) * kk;
            p.vy += Math.sin(ang) * kk;
          }
        }
      }
      _lastFuerza = params.fuerza;

      var eff    = SW.clamp(dt * speed, 0, 0.05);
      var STEPS  = 3;
      var subDt  = eff / STEPS;
      var kSpring = params.fuerza * 180;  // rigidez escalada
      var pTemp   = params.temp;

      for (var s = 0; s < STEPS; s++) {
        // Fuerzas de enlace
        applyBonds(kSpring * subDt);

        // Mover
        for (var i = 0; i < particles.length; i++) {
          var p = particles[i];
          p.vx *= DAMP;
          p.vy *= DAMP;
          clampVel(p);
          p.x += p.vx * subDt;
          p.y += p.vy * subDt;

          // Rebote con paredes
          var margin = R;
          if (p.x < -BOX + margin) { p.x = -BOX + margin; if (p.vx < 0) p.vx = -p.vx * 0.85; }
          if (p.x >  BOX - margin) { p.x =  BOX - margin; if (p.vx > 0) p.vx = -p.vx * 0.85; }
          if (p.y < -BOX + margin) { p.y = -BOX + margin; if (p.vy < 0) p.vy = -p.vy * 0.85; }
          if (p.y >  BOX - margin) { p.y =  BOX - margin; if (p.vy > 0) p.vy = -p.vy * 0.85; }
        }

        // Colisiones y formacion de enlaces
        resolveCollisionsAndBond(pTemp);
      }

      // Ruptura termica espontanea (una vez por frame, no por sub-paso)
      thermalBreak(pTemp, eff);

      // Seguridad: si bonds.length > particulas*MAX_BONDS/2 hubo bug, limpiar
      if (bonds.length > particles.length * MAX_BONDS) {
        bonds.length = 0;
        for (var i = 0; i < particles.length; i++) particles[i].bonds = 0;
      }
    },

    draw: function (ctx) {
      // Recinto
      ctx.save();
      ctx.strokeStyle = 'rgba(108,112,134,0.4)';
      ctx.lineWidth   = 1.5;
      ctx.strokeRect(-BOX, -BOX, BOX * 2, BOX * 2);
      ctx.restore();

      // Dibujar enlaces como lineas con brillo suave
      ctx.save();
      ctx.strokeStyle = COL_BOND;
      ctx.lineWidth   = 2.5;
      ctx.shadowColor = '#a6e3a1';
      ctx.shadowBlur  = 5;
      ctx.beginPath();
      for (var k = 0; k < bonds.length; k++) {
        var bond = bonds[k];
        var pa   = particles[bond.a];
        var pb   = particles[bond.b];
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
      }
      ctx.stroke();
      ctx.restore();

      // Dibujar particulas
      for (var i = 0; i < particles.length; i++) {
        var p   = particles[i];
        // Color segun cuantos enlaces tiene
        var col;
        if (p.bonds === 0)           col = COL_FREE;
        else if (p.bonds === 1)      col = COL_BONDED;
        else                         col = COL_CHAIN;

        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, R, 0, SW.TAU);
        ctx.fillStyle   = col;
        ctx.shadowColor = col;
        ctx.shadowBlur  = p.bonds > 0 ? 12 : 5;
        ctx.fill();
        ctx.restore();
      }

      // Etiqueta con stats minimas
      var nBonds = bonds.length;
      ctx.save();
      ctx.font      = '10px monospace';
      ctx.fillStyle = 'rgba(205,214,244,0.35)';
      ctx.textAlign = 'center';
      ctx.fillText('enlaces: ' + nBonds, 0, BOX - 9);
      ctx.restore();
    }
  };
});
