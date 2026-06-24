SW.register('Fluido', function () {
  // --- Parametros del fluido ---
  var NUM_PARTICULAS = 380;
  var RADIO_MUNDO    = SW.WORLD - 20;

  var params = {
    remolino:  0.55,  // fuerza del campo rotacional (0..1)
    difusion:  0.35   // tasa de difusion / desvanecimiento (0..1)
  };

  // --- Estado de las particulas ---
  var parts = [];

  // Tiempo global acumulado para animar el campo de velocidades
  var tiempoTotal = 0;

  // Inicializa o reinicia todas las particulas
  function init() {
    parts = [];
    for (var i = 0; i < NUM_PARTICULAS; i++) {
      parts.push(crearParticula());
    }
  }

  // Crea una particula en posicion aleatoria con color y vida aleatorios
  function crearParticula() {
    var angle = SW.rand(0, SW.TAU);
    var r     = SW.rand(0, RADIO_MUNDO * 0.85);
    // Elegir color entre paleta Catppuccin
    var colores = ['#cba6f7', '#89b4fa', '#94e2d5', '#a6e3a1', '#f38ba8', '#fab387'];
    var col = colores[Math.floor(SW.rand(0, colores.length))];
    return {
      x:     Math.cos(angle) * r,
      y:     Math.sin(angle) * r,
      vx:    SW.rand(-0.5, 0.5),
      vy:    SW.rand(-0.5, 0.5),
      vida:  SW.rand(0.2, 1.0),  // opacidad actual (se va reduciendo)
      color: col,
      radio: SW.rand(1.5, 3.5)
    };
  }

  // Campo de velocidad basado en curl-noise (gradiente rotado de simplex aproximado)
  // Usa combinacion de senos/cosenos para simular vortices sin librerias externas
  function campoVelocidad(x, y, t, fuerza) {
    var escala = 0.0045;
    var ex = x * escala;
    var ey = y * escala;
    var et = t * 0.18;

    // Potencial escalar psi - el curl de este da el campo de velocidades divergencia-cero
    // psi(x,y) = A*sin(ex + et) + B*cos(ey - et*0.7) + C*sin(ex+ey + et*0.5)
    // dvx/dy = dpsi/dy,  dvy/dx = -dpsi/dx  (por definicion de curl 2D)
    var f1 = fuerza * 80;
    var dpsi_dx = f1 * (escala * Math.cos(ex + et) + escala * Math.cos(ex + ey + et * 0.5));
    var dpsi_dy = f1 * (-escala * Math.sin(ey - et * 0.7) + escala * Math.cos(ex + ey + et * 0.5));

    // curl 2D: vx = dpsi/dy, vy = -dpsi/dx
    return { vx: dpsi_dy, vy: -dpsi_dx };
  }

  // Convierte un color hex a componentes r,g,b (cache minimo)
  var cacheHex = {};
  function hexARGB(hex) {
    if (cacheHex[hex]) return cacheHex[hex];
    var v = parseInt(hex.slice(1), 16);
    var res = { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
    cacheHex[hex] = res;
    return res;
  }

  init();

  return {
    controls: [
      { id: 'remolino', label: 'Remolino', min: 0.05, max: 1.0, step: 0.05, value: 0.55 },
      { id: 'difusion', label: 'Difusion',  min: 0.05, max: 1.0, step: 0.05, value: 0.35 }
    ],
    params: params,

    update: function (dt, speed) {
      // Limitar dt para evitar saltos grandes si la pagina queda en segundo plano
      var eff = Math.min(dt, 0.05) * speed;
      tiempoTotal += eff;

      var fuerza   = SW.clamp(params.remolino, 0.05, 1.0);
      // tasa de muerte: mayor difusion = vida se consume mas rapido
      var tasaMuerte = SW.clamp(params.difusion, 0.05, 1.0) * 0.55 * eff;

      // Coordenadas del raton en el mundo (si esta dentro del area)
      var mx = SW.worldMouse.x;
      var my = SW.worldMouse.y;
      var ratonActivo = (Math.abs(mx) < RADIO_MUNDO && Math.abs(my) < RADIO_MUNDO);

      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];

        // Campo de velocidad en la posicion de la particula
        var campo = campoVelocidad(p.x, p.y, tiempoTotal, fuerza);

        // Fuerza del raton: inyecta tinta y fuerza si esta cerca
        if (ratonActivo) {
          var dxm = mx - p.x;
          var dym = my - p.y;
          var dm2 = dxm * dxm + dym * dym;
          if (dm2 < 3600) { // radio de influencia ~60 unidades
            var dm  = Math.sqrt(dm2) + 0.001;
            var inf = (1 - dm / 60) * fuerza * 2.5;
            // Empuja las particulas cercanas radialmente hacia afuera del cursor
            campo.vx += (p.x - mx) / dm * inf;
            campo.vy += (p.y - my) / dm * inf;
            // Aumenta la vida de las particulas en el radio del raton
            p.vida = Math.min(1.0, p.vida + eff * 1.2);
          }
        }

        // Aplicar velocidad del campo (adveccion)
        p.vx = p.vx * 0.85 + campo.vx;
        p.vy = p.vy * 0.85 + campo.vy;

        // Limitar velocidad maxima para evitar desbordamiento
        var spd2 = p.vx * p.vx + p.vy * p.vy;
        if (spd2 > 900) { // max ~30 unidades/seg
          var spdInv = 30 / Math.sqrt(spd2);
          p.vx *= spdInv;
          p.vy *= spdInv;
        }

        p.x += p.vx * eff * 18;
        p.y += p.vy * eff * 18;

        // Reducir vida (difusion/desvanecimiento)
        p.vida -= tasaMuerte;

        // Si sale del mundo o muere, reciclar con nueva posicion cerca del raton o aleatoria
        var fuera = (p.x * p.x + p.y * p.y) > RADIO_MUNDO * RADIO_MUNDO;
        if (p.vida <= 0 || fuera || isNaN(p.x) || isNaN(p.y)) {
          var np = crearParticula();
          // Con raton activo, 40% de particulas nuevas nacen cerca del cursor
          if (ratonActivo && Math.random() < 0.4) {
            np.x = mx + SW.rand(-15, 15);
            np.y = my + SW.rand(-15, 15);
            np.vida = SW.rand(0.6, 1.0);
          }
          parts[i] = np;
        }
      }
    },

    draw: function (ctx) {
      // Estrellas de fondo muy tenues
      if (SW.makeStars && SW.drawStars) {
        if (!this._stars) {
          this._stars = SW.makeStars(50);
        }
        SW.drawStars(ctx, this._stars, 0.2);
      }

      // Dibujar cada particula como un halo difuso
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (p.vida <= 0) continue;

        var alpha = SW.clamp(p.vida, 0, 1);
        var c     = hexARGB(p.color);

        ctx.save();
        // Brillo suave con radialGradient para simular difusion de tinta
        var grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radio * 2.2);
        grad.addColorStop(0, 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + (alpha * 0.85) + ')');
        grad.addColorStop(1, 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',0)');

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radio * 2.2, 0, SW.TAU);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();
      }

      // Etiqueta discreta
      ctx.save();
      ctx.font      = '11px monospace';
      ctx.fillStyle = 'rgba(205,214,244,0.35)';
      ctx.textAlign = 'center';
      ctx.fillText('FLUIDO', 0, SW.WORLD - 10);
      ctx.restore();
    }
  };
});
