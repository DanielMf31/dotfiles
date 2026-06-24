SW.register('Physarum', function () {
  // --- Campo de rastro de baja resolucion ---
  // Usamos una rejilla de GRID x GRID que cubre el area del mundo
  var GRID       = 128;                  // resolucion del campo (128x128 celdas)
  var HALF_W     = SW.WORLD;             // radio del mundo en px mundo
  var CELL_SZ    = (HALF_W * 2) / GRID; // tamano de celda en unidades de mundo

  // Buffers del campo: doble buffer para difusion
  var field      = new Float32Array(GRID * GRID);
  var fieldNext  = new Float32Array(GRID * GRID);

  // Parametros de la simulacion
  var params = {
    agentes:       800,   // numero de agentes activos
    angulo_sensor: 45,    // angulo del sensor (grados)
    velocidad:     1.2    // velocidad base de los agentes
  };

  // Estado de los agentes: x, y, angulo (radianes), todos en coords de mundo
  var agents = [];

  // ImageData para renderizar el campo como pixels
  var imgData = null;

  // Constantes de la simulacion
  var SENSOR_DIST  = 12;   // distancia del sensor al agente (coords mundo)
  var DEPOSIT      = 5.0;  // cantidad de rastro depositada por tick
  var EVAPORATION  = 0.95; // factor de evaporacion por tick
  var DIFFUSION    = 0.25; // peso del promedio de vecinos en la difusion
  var TURN_SPEED   = 0.35; // velocidad maxima de giro (rad por tick)

  // --- Conversor de coords de mundo a indices de rejilla ---
  function worldToGrid(wx, wy) {
    var gx = Math.floor((wx + HALF_W) / CELL_SZ);
    var gy = Math.floor((wy + HALF_W) / CELL_SZ);
    return {
      gx: SW.clamp(gx, 0, GRID - 1),
      gy: SW.clamp(gy, 0, GRID - 1)
    };
  }

  function gridIdx(gx, gy) {
    return gy * GRID + gx;
  }

  // Leer campo con clamping de bordes
  function fieldAt(gx, gy) {
    gx = SW.clamp(gx, 0, GRID - 1);
    gy = SW.clamp(gy, 0, GRID - 1);
    return field[gridIdx(gx, gy)];
  }

  // Muestrea el campo en la posicion del sensor (coords de mundo)
  function sense(ax, ay, angle) {
    var sx = ax + Math.cos(angle) * SENSOR_DIST;
    var sy = ay + Math.sin(angle) * SENSOR_DIST;
    var g  = worldToGrid(sx, sy);
    return fieldAt(g.gx, g.gy);
  }

  // Inicializa agentes en posicion aleatoria dentro del mundo
  function initAgents(n) {
    agents = [];
    for (var i = 0; i < n; i++) {
      var r   = SW.rand(0, HALF_W * 0.85);
      var phi = SW.rand(0, SW.TAU);
      agents.push({
        x:   Math.cos(phi) * r,
        y:   Math.sin(phi) * r,
        ang: SW.rand(0, SW.TAU)
      });
    }
  }

  initAgents(params.agentes);

  // Crea o redimensiona el ImageData si hace falta
  function ensureImgData(ctx) {
    if (!imgData || imgData.width !== GRID || imgData.height !== GRID) {
      imgData = ctx.createImageData(GRID, GRID);
    }
  }

  // Ultimo valor de agentes usado para detectar cambio de parametro
  var lastAgentCount = params.agentes;

  return {
    controls: [
      { id: 'agentes',       label: 'Agentes',        min: 200, max: 1500, step: 50,  value: 800  },
      { id: 'angulo_sensor', label: 'Angulo sensor',  min: 10,  max: 90,   step: 1,   value: 45   },
      { id: 'velocidad',     label: 'Velocidad',      min: 0.4, max: 3.0,  step: 0.1, value: 1.2  }
    ],
    params,

    update: function (dt, speed) {
      // Reiniciar agentes si cambio el recuento
      if (params.agentes !== lastAgentCount) {
        initAgents(params.agentes);
        lastAgentCount = params.agentes;
      }

      // Numero de sub-pasos para mantener estabilidad con speed alto
      var steps    = Math.max(1, Math.round(speed * 60 * dt));
      steps        = Math.min(steps, 6); // maximo 6 sub-pasos por frame
      var sensorRad = (params.angulo_sensor * SW.TAU) / 360;
      var vel       = params.velocidad;

      for (var s = 0; s < steps; s++) {
        // --- Mover y orientar agentes ---
        for (var i = 0; i < agents.length; i++) {
          var a = agents[i];

          // Muestro los tres sensores: izquierda, centro, derecha
          var fwd  = sense(a.x, a.y, a.ang);
          var left = sense(a.x, a.y, a.ang + sensorRad);
          var rgt  = sense(a.x, a.y, a.ang - sensorRad);

          // Regla de giro de Physarum
          if (fwd >= left && fwd >= rgt) {
            // Sigue recto; no gira
          } else if (fwd < left && fwd < rgt) {
            // Ambos flancos iguales; gira aleatoriamente
            a.ang += (Math.random() < 0.5 ? 1 : -1) * TURN_SPEED;
          } else if (left > rgt) {
            a.ang += TURN_SPEED;
          } else {
            a.ang -= TURN_SPEED;
          }

          // Avanzar
          var nx = a.x + Math.cos(a.ang) * vel;
          var ny = a.y + Math.sin(a.ang) * vel;

          // Rebotar en el borde circular del mundo
          var dist = Math.sqrt(nx * nx + ny * ny);
          if (dist > HALF_W * 0.97) {
            // Reflejar: apuntar hacia el centro con variacion
            a.ang = Math.atan2(-a.y, -a.x) + SW.rand(-0.5, 0.5);
            nx    = SW.clamp(nx, -HALF_W * 0.96, HALF_W * 0.96);
            ny    = SW.clamp(ny, -HALF_W * 0.96, HALF_W * 0.96);
          }

          a.x = nx;
          a.y = ny;

          // Depositar rastro en la celda actual
          var g = worldToGrid(a.x, a.y);
          field[gridIdx(g.gx, g.gy)] += DEPOSIT;
        }

        // --- Difusion y evaporacion del campo ---
        for (var gy = 0; gy < GRID; gy++) {
          for (var gx = 0; gx < GRID; gx++) {
            var v = field[gridIdx(gx, gy)];
            // Promedio de Moore (3x3) para difusion
            var nb =
              fieldAt(gx - 1, gy - 1) + fieldAt(gx, gy - 1) + fieldAt(gx + 1, gy - 1) +
              fieldAt(gx - 1, gy)     + v                    + fieldAt(gx + 1, gy)     +
              fieldAt(gx - 1, gy + 1) + fieldAt(gx, gy + 1) + fieldAt(gx + 1, gy + 1);
            var diffused = v * (1 - DIFFUSION) + (nb / 9) * DIFFUSION;
            // Evaporar y limitar para evitar overflow
            fieldNext[gridIdx(gx, gy)] = Math.min(diffused * EVAPORATION, 255);
          }
        }

        // Intercambiar buffers
        var tmp  = field;
        field    = fieldNext;
        fieldNext = tmp;
      }
    },

    draw: function (ctx) {
      ensureImgData(ctx);

      // Renderizar el campo como imagen de color
      // Mapea intensidad a colores Catppuccin: negro -> morado -> cian
      var data = imgData.data;
      for (var i = 0; i < GRID * GRID; i++) {
        var v  = SW.clamp(field[i] / 80, 0, 1); // normalizar
        var i4 = i * 4;

        if (v < 0.5) {
          // negro a morado: #cba6f7 = 203,166,247
          var t = v * 2;
          data[i4]     = Math.round(203 * t);
          data[i4 + 1] = Math.round(166 * t);
          data[i4 + 2] = Math.round(247 * t);
        } else {
          // morado a cian claro: #94e2d5 = 148,226,213
          var t2 = (v - 0.5) * 2;
          data[i4]     = Math.round(203 + (148 - 203) * t2);
          data[i4 + 1] = Math.round(166 + (226 - 166) * t2);
          data[i4 + 2] = Math.round(247 + (213 - 247) * t2);
        }
        data[i4 + 3] = 255; // opaco
      }

      ctx.putImageData(imgData, 0, 0); // temporal en (0,0) del canvas

      // Para que coincida con las coords de mundo hay que escalar y trasladar.
      // El motor aplica su propia camara ANTES de llamar a draw,
      // por lo que (0,0) del ctx es el centro del mundo.
      // Necesitamos redibujar la imagen centrada en el origen a escala correcta.
      // Usamos drawImage sobre un OffscreenCanvas o directamente con transformacion.
      // Dado que putImageData ignora la transformacion actual, creamos un canvas auxiliar.
      if (!this._offscreen) {
        this._offscreen = document.createElement('canvas');
        this._offscreen.width  = GRID;
        this._offscreen.height = GRID;
        this._offCtx = this._offscreen.getContext('2d');
      }
      this._offCtx.putImageData(imgData, 0, 0);

      // Dibujar la imagen centrada en el origen del mundo
      var side = HALF_W * 2;
      ctx.drawImage(this._offscreen, -HALF_W, -HALF_W, side, side);

      // Etiqueta
      ctx.save();
      ctx.font      = '11px monospace';
      ctx.fillStyle = 'rgba(205,214,244,0.45)';
      ctx.textAlign = 'center';
      ctx.fillText('PHYSARUM', 0, SW.WORLD - 10);
      ctx.restore();
    }
  };
});
