// Simulacion N-Body: gravedad newtoniana entre varios cuerpos con estelas y reinicios automaticos.
SW.register('N-Body', function () {

  // --- Paleta ---
  const COLORES = ['#89b4fa', '#94e2d5', '#cba6f7', '#f9e2af', '#f38ba8', '#ffffff', '#89b4fa', '#94e2d5'];

  // --- Constantes fisicas ---
  const G       = 2800;   // constante gravitacional (ajustada para la escala del mundo)
  const SOFT2   = 18 * 18; // softening al cuadrado para evitar singularidades
  const PASOS   = 4;       // sub-pasos de integracion por frame para mayor estabilidad
  const MAX_EST = 40;      // longitud maxima de la estela (posiciones guardadas)
  const LIMITE  = SW.WORLD * 2.2; // distancia al centro a partir de la cual un cuerpo se reinicia

  const estrellas = SW.makeStars(100);

  // Estado de los cuerpos
  let cuerpos = [];

  // --- Inicializacion: un cuerpo central masivo + cuerpos orbitando ---
  function inicializar() {
    cuerpos = [];

    // Numero de cuerpos satelite (sin contar el central)
    const N = 6 + Math.floor(Math.random() * 3); // 6-8 satelites

    // Cuerpo central masivo (sol/planeta gigante)
    cuerpos.push({
      x: 0, y: 0,
      vx: 0, vy: 0,
      masa: 900,
      radio: 16,
      color: '#f9e2af',
      estela: [],
    });

    // Satelites en orbitas casi circulares con ligeras perturbaciones
    for (let i = 0; i < N; i++) {
      const angulo   = SW.rand(0, SW.TAU);
      const dist     = SW.rand(55, SW.WORLD * 0.72);
      const masa     = SW.rand(8, 60);
      const radio    = 3 + masa * 0.12;

      // Velocidad circular v = sqrt(G * M_central / r), con pequena perturbacion
      const vCirc    = Math.sqrt(G * cuerpos[0].masa / dist);
      const factorV  = SW.rand(0.85, 1.10); // perturbacion para orbitas elipticas suaves

      // Perpendicular al vector radial
      const vx = -Math.sin(angulo) * vCirc * factorV;
      const vy =  Math.cos(angulo) * vCirc * factorV;

      cuerpos.push({
        x: Math.cos(angulo) * dist,
        y: Math.sin(angulo) * dist,
        vx, vy,
        masa,
        radio,
        color: COLORES[i % COLORES.length],
        estela: [],
      });
    }
  }

  inicializar();

  // --- Verificar si el sistema debe reiniciarse ---
  function sistemaColapso() {
    // Reiniciar si cualquier cuerpo sale demasiado lejos
    for (const c of cuerpos) {
      if (Math.hypot(c.x, c.y) > LIMITE) return true;
    }
    // Reiniciar si todos los cuerpos no centrales estan muy cerca del centro (colapso total)
    let todos_cerca = true;
    for (let i = 1; i < cuerpos.length; i++) {
      if (Math.hypot(cuerpos[i].x, cuerpos[i].y) > 8) { todos_cerca = false; break; }
    }
    return todos_cerca;
  }

  // --- Integracion simplectica (Euler semi-implicito) con sub-pasos ---
  function integrar(dt) {
    const n  = cuerpos.length;
    const fx = new Float64Array(n);
    const fy = new Float64Array(n);

    // Calcular fuerzas por pares
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = cuerpos[j].x - cuerpos[i].x;
        const dy = cuerpos[j].y - cuerpos[i].y;
        const r2 = dx * dx + dy * dy + SOFT2;
        const r  = Math.sqrt(r2);
        const F  = G * cuerpos[i].masa * cuerpos[j].masa / r2;
        const ax = F * dx / r;
        const ay = F * dy / r;
        fx[i] += ax; fy[i] += ay;
        fx[j] -= ax; fy[j] -= ay;
      }
    }

    // Integrar velocidades y posiciones
    for (let i = 0; i < n; i++) {
      cuerpos[i].vx += (fx[i] / cuerpos[i].masa) * dt;
      cuerpos[i].vy += (fy[i] / cuerpos[i].masa) * dt;
      cuerpos[i].x  += cuerpos[i].vx * dt;
      cuerpos[i].y  += cuerpos[i].vy * dt;
    }
  }

  return {
    update(dt, speed) {
      // Reiniciar si el sistema se fue de las manos
      if (sistemaColapso()) {
        inicializar();
        return;
      }

      const dtEfectivo = dt * speed;
      const dtPaso     = dtEfectivo / PASOS;

      for (let paso = 0; paso < PASOS; paso++) {
        integrar(dtPaso);
      }

      // Actualizar estelas: guardar posicion actual de cada cuerpo
      for (const c of cuerpos) {
        c.estela.push({ x: c.x, y: c.y });
        if (c.estela.length > MAX_EST) c.estela.shift();
      }
    },

    draw(ctx) {
      // Fondo estrellado
      SW.drawStars(ctx, estrellas);

      // Dibujar estelas de cada cuerpo
      for (const c of cuerpos) {
        const n = c.estela.length;
        if (n < 2) continue;

        for (let i = 1; i < n; i++) {
          const p0   = c.estela[i - 1];
          const p1   = c.estela[i];
          const alfa = (i / n); // de 0 (principio, transparente) a 1 (final, opaco)

          ctx.globalAlpha = alfa * 0.55;
          ctx.strokeStyle = c.color;
          ctx.lineWidth   = alfa * c.radio * 0.45;
          ctx.lineCap     = 'round';
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // Dibujar cuerpos con glow
      for (const c of cuerpos) {
        // Aura exterior difusa
        SW.glow(ctx, c.x, c.y, c.radio * 3.2, c.color + '44', 'rgba(0,0,0,0)');
        // Halo intermedio
        SW.glow(ctx, c.x, c.y, c.radio * 1.6, c.color + 'bb', 'rgba(0,0,0,0)');
        // Nucleo solido
        ctx.fillStyle = c.color;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.radio, 0, SW.TAU);
        ctx.fill();
      }
    },
  };
});
