SW.register('Boids', function () {
  // --- Parametros del flocking ---
  var NUM_BOIDS      = 100;
  var MAX_SPEED      = 2.8;
  var MIN_SPEED      = 1.0;
  var MAX_FORCE      = 0.08;

  // Radios de percepcion
  var R_SEP = 25;   // separacion: evitar amontonarse
  var R_ALI = 50;   // alineacion: igualar direccion con vecinos
  var R_COH = 70;   // cohesion: acercarse al centro del grupo

  // Pesos de cada regla
  var W_SEP = 1.8;
  var W_ALI = 1.0;
  var W_COH = 0.9;

  // Radio del mundo y zona de empuje hacia adentro
  var BORDER_RADIUS  = SW.WORLD - 20;
  var BORDER_FORCE   = 0.6;

  // Estela
  var TRAIL_LEN = 6;

  // --- Estado de los boids ---
  var boids = [];

  // Inicializa todos los boids en posiciones aleatorias dentro del mundo
  function init() {
    boids = [];
    for (var i = 0; i < NUM_BOIDS; i++) {
      var angle = SW.rand(0, SW.TAU);
      var r     = SW.rand(0, BORDER_RADIUS * 0.8);
      var spd   = SW.rand(MIN_SPEED, MAX_SPEED);
      var va    = SW.rand(0, SW.TAU);
      boids.push({
        x:     Math.cos(angle) * r,
        y:     Math.sin(angle) * r,
        vx:    Math.cos(va) * spd,
        vy:    Math.sin(va) * spd,
        trail: [] // posiciones anteriores para la estela
      });
    }
  }

  init();

  // Limitar la magnitud de un vector a maxLen
  function limitVec(vx, vy, maxLen) {
    var len = Math.sqrt(vx * vx + vy * vy);
    if (len > maxLen && len > 0) {
      vx = (vx / len) * maxLen;
      vy = (vy / len) * maxLen;
    }
    return { x: vx, y: vy };
  }

  // Normalizar un vector a magnitud deseada (si no es cero)
  function steerTo(vx, vy, desired) {
    var len = Math.sqrt(vx * vx + vy * vy);
    if (len < 0.0001) return { x: 0, y: 0 };
    var scale = desired / len;
    return limitVec(vx * scale, vy * scale, MAX_FORCE);
  }

  // Interpola entre dos colores hex segun t en [0,1]
  function lerpColor(t) {
    // cian #94e2d5 (148,226,213)  ->  azul #89b4fa (137,180,250)
    var r = Math.round(148 + (137 - 148) * t);
    var g = Math.round(226 + (180 - 226) * t);
    var b = Math.round(213 + (250 - 213) * t);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // Dibuja un triangulo/flecha orientado en la direccion del vector (vx,vy)
  function drawBoid(ctx, b) {
    var speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    var t     = SW.clamp((speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED), 0, 1);
    var color = lerpColor(t);

    var angle = Math.atan2(b.vy, b.vx);
    var size  = 5;

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(angle);

    // Estela: linea de posiciones anteriores
    if (b.trail.length > 1) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(137,180,250,0.18)';
      ctx.lineWidth   = 1;
      ctx.moveTo(0, 0);
      for (var t2 = 0; t2 < b.trail.length; t2++) {
        var dx = b.trail[t2].x - b.x;
        var dy = b.trail[t2].y - b.y;
        // rotar al sistema local del boid
        var lx = dx * Math.cos(-angle) - dy * Math.sin(-angle);
        var ly = dx * Math.sin(-angle) + dy * Math.cos(-angle);
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
    }

    // Triangulo apuntando hacia +x en coordenadas locales
    ctx.beginPath();
    ctx.moveTo( size,     0);
    ctx.lineTo(-size * 0.6,  size * 0.45);
    ctx.lineTo(-size * 0.6, -size * 0.45);
    ctx.closePath();

    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur  = 4;
    ctx.fill();

    ctx.restore();
  }

  return {
    update: function (dt, speed) {
      // dt en segundos; speed escala toda la simulacion
      var eff = speed * 60 * dt; // factor de escala temporal

      for (var i = 0; i < boids.length; i++) {
        var b = boids[i];

        // Acumuladores de fuerzas
        var sepX = 0, sepY = 0, sepCount = 0;
        var aliX = 0, aliY = 0, aliCount = 0;
        var cohX = 0, cohY = 0, cohCount = 0;

        for (var j = 0; j < boids.length; j++) {
          if (i === j) continue;
          var other = boids[j];
          var dx = b.x - other.x;
          var dy = b.y - other.y;
          var dist = Math.sqrt(dx * dx + dy * dy);

          // Separacion: alejarse de boids muy proximos
          if (dist > 0 && dist < R_SEP) {
            // Fuerza inversamente proporcional a la distancia
            sepX += (dx / dist) / dist;
            sepY += (dy / dist) / dist;
            sepCount++;
          }

          // Alineacion: igualar velocidad con vecinos
          if (dist > 0 && dist < R_ALI) {
            aliX += other.vx;
            aliY += other.vy;
            aliCount++;
          }

          // Cohesion: moverse hacia el centro del vecindario
          if (dist > 0 && dist < R_COH) {
            cohX += other.x;
            cohY += other.y;
            cohCount++;
          }
        }

        var fx = 0, fy = 0;

        if (sepCount > 0) {
          var sv = steerTo(sepX, sepY, MAX_SPEED);
          fx += sv.x * W_SEP;
          fy += sv.y * W_SEP;
        }

        if (aliCount > 0) {
          aliX /= aliCount;
          aliY /= aliCount;
          var av = steerTo(aliX, aliY, MAX_SPEED);
          fx += av.x * W_ALI;
          fy += av.y * W_ALI;
        }

        if (cohCount > 0) {
          cohX = cohX / cohCount - b.x;
          cohY = cohY / cohCount - b.y;
          var cv = steerTo(cohX, cohY, MAX_SPEED);
          fx += cv.x * W_COH;
          fy += cv.y * W_COH;
        }

        // Contencion: empujar hacia el centro cuando se acerca al borde
        var distFromCenter = Math.sqrt(b.x * b.x + b.y * b.y);
        if (distFromCenter > BORDER_RADIUS) {
          var excess  = (distFromCenter - BORDER_RADIUS) / (SW.WORLD - BORDER_RADIUS);
          var pushStr = excess * BORDER_FORCE;
          fx += (-b.x / distFromCenter) * pushStr;
          fy += (-b.y / distFromCenter) * pushStr;
        }

        // Aplicar fuerzas escaladas por eff
        b.vx += fx * eff;
        b.vy += fy * eff;

        // Limitar velocidad: minimo y maximo
        var spd = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        if (spd > MAX_SPEED * speed) {
          b.vx = (b.vx / spd) * MAX_SPEED * speed;
          b.vy = (b.vy / spd) * MAX_SPEED * speed;
        } else if (spd < MIN_SPEED * 0.5 && spd > 0) {
          b.vx = (b.vx / spd) * MIN_SPEED * 0.5;
          b.vy = (b.vy / spd) * MIN_SPEED * 0.5;
        }

        // Guardar posicion para estela antes de mover
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > TRAIL_LEN) {
          b.trail.shift();
        }

        // Actualizar posicion
        b.x += b.vx * eff;
        b.y += b.vy * eff;
      }

      // Anti-circulos: si el centro de la bandada lleva ~12s en una zona pequena
      // (esto pasa cuando se quedan dando vueltas), reiniciar las posiciones.
      var cx = 0, cy = 0;
      for (var n = 0; n < boids.length; n++) { cx += boids[n].x; cy += boids[n].y; }
      cx /= boids.length; cy /= boids.length;
      if (this._wT === undefined) { this._wT = 0; this._mnx = cx; this._mxx = cx; this._mny = cy; this._mxy = cy; }
      if (cx < this._mnx) this._mnx = cx; if (cx > this._mxx) this._mxx = cx;
      if (cy < this._mny) this._mny = cy; if (cy > this._mxy) this._mxy = cy;
      this._wT += dt;
      if (this._wT > 12) {
        var diag = Math.hypot(this._mxx - this._mnx, this._mxy - this._mny);
        if (diag < SW.WORLD * 0.5) init();   // centro casi fijo = circulando -> reiniciar
        this._wT = 0; this._mnx = cx; this._mxx = cx; this._mny = cy; this._mxy = cy;
      }
    },

    draw: function (ctx) {
      // Fondo con estrellas tenues (usa helper del sistema si existe)
      if (SW.makeStars && SW.drawStars) {
        if (!this._stars) {
          this._stars = SW.makeStars(60, SW.WORLD);
        }
        SW.drawStars(ctx, this._stars, 0.35);
      }

      // Dibujar cada boid
      for (var i = 0; i < boids.length; i++) {
        drawBoid(ctx, boids[i]);
      }

      // Etiqueta de la escena
      ctx.save();
      ctx.font        = '11px monospace';
      ctx.fillStyle   = 'rgba(205,214,244,0.45)';
      ctx.textAlign   = 'center';
      ctx.fillText('BOIDS', 0, SW.WORLD - 10);
      ctx.restore();
    }
  };
});
