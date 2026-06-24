// Pendulo magnetico caotico: una masa oscila sobre 3 imanes dispuestos en triangulo.
// Fisica: fuerza restauradora al centro (tipo resorte), fuerza magnetica 1/r^3 hacia
// cada iman, rozamiento viscoso. Integracion de Verlet. Traza la trayectoria caotica
// con estela coloreada segun el iman mas cercano. Al asentarse, relanza desde nuevo punto.
SW.register('Pendulo Magnetico', function () {

  // --- geometria de los imanes (triangulo equilatero, radio fijo) ---
  const IMANES_R = 110;   // distancia al centro de cada iman
  var imanes = [];
  (function buildImanes() {
    // colores Catppuccin para cada iman
    var cols = ['#f38ba8', '#89b4fa', '#a6e3a1'];
    for (var i = 0; i < 3; i++) {
      var ang = (SW.TAU / 3) * i - SW.TAU / 12;
      imanes.push({
        x: Math.cos(ang) * IMANES_R,
        y: Math.sin(ang) * IMANES_R,
        color: cols[i],
      });
    }
  })();

  // params controlados por sliders
  var params = { rozamiento: 0.35, magnetismo: 1.0 };

  // estado de la masa
  var px, py, vx, vy;
  // estela: array de {x,y,mag} (mag = indice del iman mas cercano al grabar)
  var trail = [];
  var TRAIL_MAX = 600;

  // tiempo quieto para detectar asentamiento
  var calmTime = 0;

  function randomLaunch() {
    // posicion aleatoria en zona central, alejada de los imanes
    var ang = SW.rand(0, SW.TAU);
    var r   = SW.rand(40, 160);
    px = Math.cos(ang) * r;
    py = Math.sin(ang) * r;
    // velocidad inicial pequeña en direccion perpendicular
    vx = -Math.sin(ang) * SW.rand(10, 60);
    vy =  Math.cos(ang) * SW.rand(10, 60);
    trail = [];
    calmTime = 0;
  }

  randomLaunch();

  // constantes de la fisica
  var K_SPRING  = 5.0;    // fuerza restauradora al centro (u/s^2 por u de distancia)
  var MAG_BASE  = 4.5e6;  // escala de la fuerza magnetica (ajusta con slider)
  var MAG_EXP   = 3.0;    // exponente de la caida de la fuerza (1/r^n)
  var MAG_MIN_R = 12.0;   // distancia minima para no explotar la fuerza
  var WORLD_LIM = SW.WORLD * 1.05;  // si sale del area, relanzar

  return {
    controls: [
      { id: 'rozamiento', label: 'Rozamiento', min: 0.05, max: 1.0, step: 0.05, value: 0.35 },
      { id: 'magnetismo', label: 'Fuerza mag.',  min: 0.2,  max: 3.0, step: 0.1,  value: 1.0  },
    ],
    params: params,

    update: function (dt, speed) {
      var steps = 6;
      var sdt   = (dt * speed) / steps;
      // clamp para estabilidad
      if (sdt > 0.02) sdt = 0.02;

      var fric = params.rozamiento;
      var magK = MAG_BASE * params.magnetismo;

      for (var s = 0; s < steps; s++) {
        // --- acumulacion de fuerzas ---
        var fx = 0, fy = 0;

        // fuerza restauradora (resorte hacia el origen)
        fx -= K_SPRING * px;
        fy -= K_SPRING * py;

        // fuerzas magneticas de cada iman
        for (var m = 0; m < 3; m++) {
          var dx = imanes[m].x - px;
          var dy = imanes[m].y - py;
          var r2 = dx * dx + dy * dy;
          var r  = Math.sqrt(r2);
          if (r < MAG_MIN_R) r = MAG_MIN_R;  // evitar singularidad
          var rn = Math.pow(r, MAG_EXP + 1);  // r^(n+1) para normalizar direccion
          if (rn < 1e-9) rn = 1e-9;
          fx += magK * dx / rn;
          fy += magK * dy / rn;
        }

        // rozamiento viscoso
        fx -= fric * vx;
        fy -= fric * vy;

        // integracion de Verlet simplificada (Euler semi-implicito)
        vx += fx * sdt;
        vy += fy * sdt;

        // clamp de velocidad para robustez
        var spd = Math.sqrt(vx * vx + vy * vy);
        if (spd > 3000) { vx = vx / spd * 3000; vy = vy / spd * 3000; }

        px += vx * sdt;
        py += vy * sdt;

        // comprobar NaN o salida de area
        if (!isFinite(px) || !isFinite(py) || Math.abs(px) > WORLD_LIM || Math.abs(py) > WORLD_LIM) {
          randomLaunch();
          return;
        }
      }

      // indice del iman mas cercano (para colorear la estela)
      var nearIdx = 0, nearDist2 = Infinity;
      for (var i = 0; i < 3; i++) {
        var ddx = imanes[i].x - px, ddy = imanes[i].y - py;
        var d2  = ddx * ddx + ddy * ddy;
        if (d2 < nearDist2) { nearDist2 = d2; nearIdx = i; }
      }

      trail.push({ x: px, y: py, mag: nearIdx });
      if (trail.length > TRAIL_MAX) trail.shift();

      // deteccion de asentamiento: velocidad muy baja durante un tiempo
      var totalSpd = Math.sqrt(vx * vx + vy * vy);
      if (totalSpd < 3.0) {
        calmTime += dt;
      } else {
        calmTime = 0;
      }
      if (calmTime > 1.8) {
        randomLaunch();
      }
    },

    draw: function (ctx) {
      // --- estela ---
      var n = trail.length;
      for (var i = 1; i < n; i++) {
        var t  = i / n;                        // 0 viejo, 1 reciente
        var pt = trail[i];
        var pp = trail[i - 1];
        // color segun iman mas cercano, alpha crece hacia el presente
        var col = imanes[pt.mag].color;
        // extraer RGB del hex para hacer rgba
        var r8 = parseInt(col.slice(1, 3), 16);
        var g8 = parseInt(col.slice(3, 5), 16);
        var b8 = parseInt(col.slice(5, 7), 16);
        var alpha = t * 0.55;
        ctx.strokeStyle = 'rgba(' + r8 + ',' + g8 + ',' + b8 + ',' + alpha.toFixed(3) + ')';
        ctx.lineWidth   = 0.8 + t * 1.8;
        ctx.lineCap     = 'round';
        ctx.beginPath();
        ctx.moveTo(pp.x, pp.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      }

      // --- imanes ---
      for (var m = 0; m < 3; m++) {
        var im = imanes[m];
        // halo de brillo
        SW.glow(ctx, im.x, im.y, 28, im.color + 'aa', im.color + '00');
        // disco del iman
        ctx.fillStyle = im.color;
        ctx.shadowColor = im.color;
        ctx.shadowBlur  = 14;
        ctx.beginPath();
        ctx.arc(im.x, im.y, 9, 0, SW.TAU);
        ctx.fill();
        ctx.shadowBlur = 0;
        // cruz interior
        ctx.strokeStyle = '#1e1e2e';
        ctx.lineWidth   = 1.5;
        ctx.beginPath();
        ctx.moveTo(im.x - 4, im.y); ctx.lineTo(im.x + 4, im.y);
        ctx.moveTo(im.x, im.y - 4); ctx.lineTo(im.x, im.y + 4);
        ctx.stroke();
      }

      // --- masa del pendulo ---
      var mx = px, my = py;
      // determinar color segun iman cercano
      var nearIdx2 = 0, nd2 = Infinity;
      for (var j = 0; j < 3; j++) {
        var dxm = imanes[j].x - mx, dym = imanes[j].y - my;
        var d2m = dxm * dxm + dym * dym;
        if (d2m < nd2) { nd2 = d2m; nearIdx2 = j; }
      }
      var massCol = imanes[nearIdx2].color;
      SW.glow(ctx, mx, my, 20, massCol + '88', massCol + '00');
      ctx.fillStyle   = massCol;
      ctx.shadowColor = massCol;
      ctx.shadowBlur  = 18;
      ctx.beginPath();
      ctx.arc(mx, my, 7, 0, SW.TAU);
      ctx.fill();
      ctx.shadowBlur = 0;

      // punto de suspension central (fijo en el origen)
      ctx.fillStyle = '#6c7086';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, SW.TAU);
      ctx.fill();
    },
  };
});
