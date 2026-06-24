SW.register('Banco de Peces', function () {

  // --- Constantes de boids ---
  var MAX_SPEED      = 3.2;
  var MIN_SPEED      = 1.2;
  var MAX_FORCE      = 0.12;

  // Radios de percepcion del banco
  var R_SEP = 22;
  var R_ALI = 48;
  var R_COH = 68;

  // Pesos reglas flocking
  var W_SEP = 2.0;
  var W_ALI = 1.1;
  var W_COH = 0.9;

  // Contencion al borde del mundo
  var BORDER_RADIUS = SW.WORLD - 28;
  var BORDER_FORCE  = 0.8;

  // Depredador
  var PRED_SPEED     = 2.6;
  var PRED_MAX_FORCE = 0.07;
  var PRED_SIZE      = 14;
  var PRED_TURN_LAG  = 0.04; // suavidad del giro del depredador

  // --- Parametros controlables ---
  var params = {
    numPeces: 120,
    miedo:    80
  };

  // --- Estado ---
  var fish = [];
  var pred = { x: 0, y: -60, vx: 0, vy: PRED_SPEED };

  // ---- Utilidades vectoriales ----
  function limitVec(vx, vy, maxLen) {
    var len = Math.sqrt(vx * vx + vy * vy);
    if (len > maxLen && len > 0) {
      vx = (vx / len) * maxLen;
      vy = (vy / len) * maxLen;
    }
    return { x: vx, y: vy };
  }

  function steerTo(vx, vy, targetSpeed, maxForce) {
    var len = Math.sqrt(vx * vx + vy * vy);
    if (len < 0.0001) return { x: 0, y: 0 };
    var scale = targetSpeed / len;
    return limitVec(vx * scale - 0, vy * scale - 0, maxForce);
    // nota: el "-0" es inofensivo, solo aclara que se resta la velocidad actual fuera
  }

  // Steer propiamente: desired_velocity - current_velocity, luego limitar
  function steerFull(desVx, desVy, curVx, curVy, targetSpeed, maxForce) {
    var len = Math.sqrt(desVx * desVx + desVy * desVy);
    if (len < 0.0001) return { x: 0, y: 0 };
    var scale = targetSpeed / len;
    var stx   = desVx * scale - curVx;
    var sty   = desVy * scale - curVy;
    return limitVec(stx, sty, maxForce);
  }

  // --- Inicializacion de peces ---
  function initFish(n) {
    fish = [];
    for (var i = 0; i < n; i++) {
      var angle = SW.rand(0, SW.TAU);
      var r     = SW.rand(0, BORDER_RADIUS * 0.7);
      var va    = SW.rand(0, SW.TAU);
      var spd   = SW.rand(MIN_SPEED, MAX_SPEED);
      fish.push({
        x:  Math.cos(angle) * r,
        y:  Math.sin(angle) * r,
        vx: Math.cos(va) * spd,
        vy: Math.sin(va) * spd
      });
    }
  }

  // Situar el depredador lejos del centro al reiniciar
  function initPred() {
    var a = SW.rand(0, SW.TAU);
    pred.x  = Math.cos(a) * BORDER_RADIUS * 0.6;
    pred.y  = Math.sin(a) * BORDER_RADIUS * 0.6;
    pred.vx = 0;
    pred.vy = PRED_SPEED;
  }

  initFish(params.numPeces);
  initPred();

  // Cache del numero de peces para detectar cambios del slider
  var _lastNum = params.numPeces;

  // --- Color por velocidad ---
  // cian #94e2d5 (148,226,213) -> azul #89b4fa (137,180,250)
  function fishColor(t) {
    var r = Math.round(148 + (137 - 148) * t) | 0;
    var g = Math.round(226 + (180 - 226) * t) | 0;
    var b = Math.round(213 + (250 - 213) * t) | 0;
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // --- Dibujo de un pez (triangulo apuntando en la direccion de movimiento) ---
  function drawFish(ctx, f, sz, color) {
    var angle = Math.atan2(f.vy, f.vx);
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo( sz,       0);
    ctx.lineTo(-sz * 0.7,  sz * 0.42);
    ctx.lineTo(-sz * 0.4,  0);
    ctx.lineTo(-sz * 0.7, -sz * 0.42);
    ctx.closePath();
    ctx.fillStyle   = color;
    ctx.shadowColor = color;
    ctx.shadowBlur  = 5;
    ctx.fill();
    ctx.restore();
  }

  // --- Dibujo del depredador (tiburon simplificado: triangulo mas grande) ---
  function drawPredator(ctx, p) {
    var angle = Math.atan2(p.vy, p.vx);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);

    // Cuerpo
    ctx.beginPath();
    ctx.moveTo( PRED_SIZE,       0);
    ctx.lineTo(-PRED_SIZE * 0.8,  PRED_SIZE * 0.5);
    ctx.lineTo(-PRED_SIZE * 0.4,  0);
    ctx.lineTo(-PRED_SIZE * 0.8, -PRED_SIZE * 0.5);
    ctx.closePath();
    ctx.fillStyle   = '#f38ba8'; // rosa Catppuccin
    ctx.shadowColor = '#f38ba8';
    ctx.shadowBlur  = 14;
    ctx.fill();

    // Aleta dorsal
    ctx.beginPath();
    ctx.moveTo(0,  0);
    ctx.lineTo(PRED_SIZE * 0.1, -PRED_SIZE * 0.8);
    ctx.lineTo(-PRED_SIZE * 0.45, -PRED_SIZE * 0.15);
    ctx.closePath();
    ctx.fillStyle = '#f38ba8';
    ctx.fill();

    ctx.restore();
  }

  return {
    controls: [
      { id: 'numPeces', label: 'Peces',   min: 30, max: 220, step: 5,  value: 120 },
      { id: 'miedo',    label: 'Miedo',   min: 10, max: 160, step: 5,  value: 80  }
    ],
    params: params,

    update: function (dt, speed) {
      var eff = speed * 60 * dt;
      if (!isFinite(eff) || eff <= 0) return;
      eff = SW.clamp(eff, 0.01, 6);

      // Ajustar numero de peces si cambio el slider
      var wantedN = params.numPeces | 0;
      if (wantedN !== _lastNum) {
        _lastNum = wantedN;
        if (wantedN > fish.length) {
          // Anadir peces nuevos
          for (var a2 = fish.length; a2 < wantedN; a2++) {
            var ang2 = SW.rand(0, SW.TAU);
            var r2   = SW.rand(0, BORDER_RADIUS * 0.7);
            var va2  = SW.rand(0, SW.TAU);
            fish.push({
              x:  Math.cos(ang2) * r2,
              y:  Math.sin(ang2) * r2,
              vx: Math.cos(va2) * MIN_SPEED,
              vy: Math.sin(va2) * MIN_SPEED
            });
          }
        } else {
          fish.length = wantedN;
        }
      }

      var n       = fish.length;
      var R_FEAR  = SW.clamp(params.miedo, 10, 200);
      var W_FEAR  = 5.5; // peso fijo de evasion; el radio lo regula el slider

      // --- Calcular centro del banco para el depredador IA ---
      var cx = 0, cy = 0;
      for (var i = 0; i < n; i++) { cx += fish[i].x; cy += fish[i].y; }
      if (n > 0) { cx /= n; cy /= n; } else { cx = 0; cy = 0; }

      // --- Actualizar depredador ---
      // El raton en coords de mundo controla al depredador si esta dentro del mundo
      var mx = SW.worldMouse ? SW.worldMouse.x : -9999;
      var my = SW.worldMouse ? SW.worldMouse.y : -9999;
      var mouseActive = (mx !== -9999 && Math.sqrt(mx * mx + my * my) < SW.WORLD);

      var targetX, targetY;
      if (mouseActive) {
        targetX = mx;
        targetY = my;
      } else {
        targetX = cx;
        targetY = cy;
      }

      var dtpx = targetX - pred.x;
      var dtpy = targetY - pred.y;
      var distTgt = Math.sqrt(dtpx * dtpx + dtpy * dtpy);
      if (distTgt > 0.001) {
        // Fuerza de busqueda hacia el objetivo
        var desVx = (dtpx / distTgt) * PRED_SPEED;
        var desVy = (dtpy / distTgt) * PRED_SPEED;
        var sf    = steerFull(desVx, desVy, pred.vx, pred.vy, PRED_SPEED, PRED_MAX_FORCE);
        pred.vx += sf.x * eff;
        pred.vy += sf.y * eff;
      }

      // Limitar velocidad del depredador
      var predSpd = Math.sqrt(pred.vx * pred.vx + pred.vy * pred.vy);
      var predMax = PRED_SPEED * speed;
      if (predSpd > predMax && predSpd > 0) {
        pred.vx = (pred.vx / predSpd) * predMax;
        pred.vy = (pred.vy / predSpd) * predMax;
      } else if (predSpd < 0.3 && !mouseActive) {
        // Si se detiene sin motivo, darle un empujon
        var ra = SW.rand(0, SW.TAU);
        pred.vx = Math.cos(ra) * PRED_SPEED;
        pred.vy = Math.sin(ra) * PRED_SPEED;
      }

      pred.x += pred.vx * eff;
      pred.y += pred.vy * eff;

      // Contencion del depredador al borde
      var predDist = Math.sqrt(pred.x * pred.x + pred.y * pred.y);
      if (predDist > BORDER_RADIUS && predDist > 0) {
        var excess = (predDist - BORDER_RADIUS) / (SW.WORLD - BORDER_RADIUS + 1);
        var pf     = SW.clamp(excess * BORDER_FORCE, 0, 1.5);
        pred.x += (-pred.x / predDist) * pf * eff;
        pred.y += (-pred.y / predDist) * pf * eff;
      }

      // --- Actualizar cada pez ---
      for (var i = 0; i < n; i++) {
        var b = fish[i];

        // Acumuladores de flocking
        var sepX = 0, sepY = 0, sepC = 0;
        var aliX = 0, aliY = 0, aliC = 0;
        var cohX = 0, cohY = 0, cohC = 0;

        for (var j = 0; j < n; j++) {
          if (i === j) continue;
          var o  = fish[j];
          var dx = b.x - o.x;
          var dy = b.y - o.y;
          var d2 = dx * dx + dy * dy;
          var d  = Math.sqrt(d2);

          if (d > 0 && d < R_SEP) {
            sepX += (dx / d) / (d + 0.01);
            sepY += (dy / d) / (d + 0.01);
            sepC++;
          }
          if (d > 0 && d < R_ALI) {
            aliX += o.vx; aliY += o.vy; aliC++;
          }
          if (d > 0 && d < R_COH) {
            cohX += o.x; cohY += o.y; cohC++;
          }
        }

        var fx = 0, fy = 0;

        if (sepC > 0) {
          var sv = steerFull(sepX, sepY, 0, 0, MAX_SPEED, MAX_FORCE);
          fx += sv.x * W_SEP;
          fy += sv.y * W_SEP;
        }
        if (aliC > 0) {
          aliX /= aliC; aliY /= aliC;
          var av = steerFull(aliX, aliY, b.vx, b.vy, MAX_SPEED, MAX_FORCE);
          fx += av.x * W_ALI;
          fy += av.y * W_ALI;
        }
        if (cohC > 0) {
          cohX = cohX / cohC - b.x;
          cohY = cohY / cohC - b.y;
          var cv = steerFull(cohX, cohY, b.vx, b.vy, MAX_SPEED, MAX_FORCE);
          fx += cv.x * W_COH;
          fy += cv.y * W_COH;
        }

        // Evasion del depredador
        var edx  = b.x - pred.x;
        var edy  = b.y - pred.y;
        var edist = Math.sqrt(edx * edx + edy * edy);
        if (edist > 0 && edist < R_FEAR) {
          // Fuerza inversamente proporcional a la distancia al cuadrado (mas urgente de cerca)
          var fearStrength = (1 - edist / R_FEAR);
          fearStrength = fearStrength * fearStrength * W_FEAR;
          var ev = steerFull(edx / edist, edy / edist, b.vx, b.vy, MAX_SPEED * 1.6, MAX_FORCE * 3);
          fx += ev.x * fearStrength;
          fy += ev.y * fearStrength;
        }

        // Contencion al borde circular
        var bd = Math.sqrt(b.x * b.x + b.y * b.y);
        if (bd > BORDER_RADIUS && bd > 0) {
          var bex = (bd - BORDER_RADIUS) / (SW.WORLD - BORDER_RADIUS + 1);
          var bpf = SW.clamp(bex * BORDER_FORCE, 0, 1.2);
          fx += (-b.x / bd) * bpf;
          fy += (-b.y / bd) * bpf;
        }

        // Aplicar fuerzas
        b.vx += fx * eff;
        b.vy += fy * eff;

        // Limitar velocidad (maximo aumenta si hay miedo activo)
        var spd    = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        var capSpd = MAX_SPEED * speed;
        if (spd > capSpd && spd > 0) {
          b.vx = (b.vx / spd) * capSpd;
          b.vy = (b.vy / spd) * capSpd;
        } else if (spd < MIN_SPEED * 0.4 && spd > 0) {
          b.vx = (b.vx / spd) * MIN_SPEED * 0.4;
          b.vy = (b.vy / spd) * MIN_SPEED * 0.4;
        } else if (spd < 0.001) {
          // Rescatar pez parado
          var ra3 = SW.rand(0, SW.TAU);
          b.vx = Math.cos(ra3) * MIN_SPEED;
          b.vy = Math.sin(ra3) * MIN_SPEED;
        }

        // Mover pez
        b.x += b.vx * eff;
        b.y += b.vy * eff;

        // Guardia NaN
        if (!isFinite(b.x) || !isFinite(b.y)) {
          b.x = SW.rand(-60, 60);
          b.y = SW.rand(-60, 60);
          b.vx = Math.cos(SW.rand(0, SW.TAU)) * MIN_SPEED;
          b.vy = Math.sin(SW.rand(0, SW.TAU)) * MIN_SPEED;
        }
      }
    },

    draw: function (ctx) {
      var n = fish.length;

      // Burbuja de tension: circulo tenue alrededor del depredador
      var R_FEAR_VIS = SW.clamp(params.miedo, 10, 200);
      ctx.beginPath();
      ctx.arc(pred.x, pred.y, R_FEAR_VIS, 0, SW.TAU);
      ctx.strokeStyle = 'rgba(243,139,168,0.12)';
      ctx.lineWidth   = 1;
      ctx.stroke();

      // Dibujar peces
      for (var i = 0; i < n; i++) {
        var b   = fish[i];
        var spd = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        var t   = SW.clamp((spd - MIN_SPEED) / (MAX_SPEED - MIN_SPEED + 0.001), 0, 1);

        // Los peces cerca del depredador se tornan amarillo-naranja de estres
        var edx   = b.x - pred.x;
        var edy   = b.y - pred.y;
        var edist = Math.sqrt(edx * edx + edy * edy);
        var fearT = SW.clamp(1 - edist / (R_FEAR_VIS + 1), 0, 1);

        var color;
        if (fearT > 0.05) {
          // Mezcla de cian/azul hacia amarillo #f9e2af (249,226,175)
          var base = fishColor(t);
          // Interpolar sobre amarillo segun nivel de miedo
          var rr = Math.round(148 + (137 - 148) * t + (249 - 148) * fearT) | 0;
          var gg = Math.round(226 + (180 - 226) * t + (226 - 226) * fearT) | 0;
          var bb = Math.round(213 + (250 - 213) * t + (175 - 213) * fearT) | 0;
          color  = 'rgb(' + SW.clamp(rr,0,255) + ',' + SW.clamp(gg,0,255) + ',' + SW.clamp(bb,0,255) + ')';
        } else {
          color = fishColor(t);
        }

        drawFish(ctx, b, 5, color);
      }

      // Dibujar depredador
      drawPredator(ctx, pred);

      // Etiqueta discreta
      ctx.save();
      ctx.font      = '11px monospace';
      ctx.fillStyle = 'rgba(205,214,244,0.35)';
      ctx.textAlign = 'center';
      ctx.fillText('BANCO DE PECES', 0, SW.WORLD - 10);
      ctx.restore();
    }
  };
});
