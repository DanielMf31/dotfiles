// Slingshot gravitatorio: planetas masivos fijos + nave que pasa cerca y sale curvada.
SW.register('Slingshot', function () {

  // --- Constantes ---
  const G       = 3200;    // constante gravitacional escalada al mundo
  const SOFT2   = 12 * 12; // softening^2 para evitar singularidades
  const PASOS   = 6;       // sub-pasos de integracion por frame
  const MAX_EST = 120;     // puntos maximos de la estela de la nave
  const LIMITE  = SW.WORLD * 2.4; // distancia al origen para relanzar la nave

  // Planetas: posiciones fijas simetrico respecto al origen
  const PLANETA_A = { x: -90, y:  20, color: '#89b4fa', radio: 14 };
  const PLANETA_B = { x:  90, y: -20, color: '#cba6f7', radio: 12 };

  // Colores de la nave y su estela
  const COLOR_NAVE  = '#94e2d5';
  const COLOR_EST_1 = '#94e2d5';
  const COLOR_EST_2 = '#89b4fa';

  const estrellas = SW.makeStars(110);

  // --- Params del usuario ---
  const params = {
    velInicial: 55,   // velocidad inicial de la nave (px/s de mundo)
    masaPlaneta: 60,  // masa de cada planeta (escala arbitraria)
  };

  // Estado de la nave
  let nave = {};
  let estela = [];
  let lanzando = false; // bandera para evitar relanzo doble

  // --- Generar un lanzamiento con parametros actuales ---
  function lanzarNave() {
    // Angulo de entrada aleatorio desde el borde del mundo
    const ang  = SW.rand(0, SW.TAU);
    const dist = SW.WORLD * 1.1;

    // Posicion inicial: borde del mundo
    const px = Math.cos(ang) * dist;
    const py = Math.sin(ang) * dist;

    // Velocidad: apuntar hacia el centro con desplazamiento lateral (parametro de impacto)
    // El parametro de impacto da la curvatura: sin el no habria slingshot
    const b     = SW.rand(-90, 90); // parametro de impacto en px
    const hacia = Math.atan2(-py, -px); // angulo hacia el centro
    const vMag  = Math.max(5, params.velInicial);
    const vx    = Math.cos(hacia) * vMag + Math.cos(hacia + Math.PI / 2) * b * 0.25;
    const vy    = Math.sin(hacia) * vMag + Math.sin(hacia + Math.PI / 2) * b * 0.25;

    nave   = { x: px, y: py, vx, vy };
    estela = [];
    lanzando = false;
  }

  lanzarNave();

  // --- Aceleracion gravitacional ejercida por UN planeta sobre la nave ---
  function aceleracionPor(nx, ny, px, py, masa) {
    const dx = px - nx;
    const dy = py - ny;
    const r2 = dx * dx + dy * dy + SOFT2;
    const r  = Math.sqrt(r2);
    const a  = G * masa / r2;
    return { ax: a * dx / r, ay: a * dy / r };
  }

  // --- Un sub-paso de Euler semi-implicito ---
  function integrar(dt) {
    const mP = Math.max(1, params.masaPlaneta);

    // Aceleracion de planeta A
    const aA = aceleracionPor(nave.x, nave.y, PLANETA_A.x, PLANETA_A.y, mP);
    // Aceleracion de planeta B
    const aB = aceleracionPor(nave.x, nave.y, PLANETA_B.x, PLANETA_B.y, mP);

    const ax = aA.ax + aB.ax;
    const ay = aA.ay + aB.ay;

    // Limitar aceleracion maxima para evitar NaN en paso grande
    const aMag = Math.sqrt(ax * ax + ay * ay);
    const aMax = 6000;
    const escA = aMag > aMax ? aMax / aMag : 1;

    nave.vx += ax * escA * dt;
    nave.vy += ay * escA * dt;

    // Limitar velocidad maxima (evita tunneling)
    const vMag = Math.sqrt(nave.vx * nave.vx + nave.vy * nave.vy);
    const vMax = 900;
    if (vMag > vMax) {
      nave.vx = nave.vx / vMag * vMax;
      nave.vy = nave.vy / vMag * vMax;
    }

    nave.x += nave.vx * dt;
    nave.y += nave.vy * dt;

    // Guardar punto de estela
    estela.push({ x: nave.x, y: nave.y });
    if (estela.length > MAX_EST) estela.shift();
  }

  return {
    controls: [
      { id: 'velInicial',  label: 'Vel. inicial',   min: 10,  max: 150, step: 5,  value: 55 },
      { id: 'masaPlaneta', label: 'Masa planetas',  min: 10,  max: 200, step: 5,  value: 60 },
    ],
    params,

    update(dt, speed) {
      // Relanzar si la nave salio demasiado lejos o tiene NaN
      const dist = Math.hypot(nave.x, nave.y);
      if (!isFinite(dist) || dist > LIMITE) {
        if (!lanzando) {
          lanzando = true;
          lanzarNave();
        }
        return;
      }

      const dtEf   = Math.min(dt, 0.05) * speed; // clamp dt por seguridad
      const dtPaso = dtEf / PASOS;

      for (let i = 0; i < PASOS; i++) {
        integrar(dtPaso);
      }
    },

    draw(ctx) {
      // Fondo estrellado
      SW.drawStars(ctx, estrellas);

      // --- Estela de la nave ---
      const n = estela.length;
      if (n >= 2) {
        for (let i = 1; i < n; i++) {
          const p0   = estela[i - 1];
          const p1   = estela[i];
          const t    = i / n; // 0 = principio (viejo), 1 = punta actual

          ctx.globalAlpha = t * 0.7;
          ctx.strokeStyle = t > 0.5 ? COLOR_EST_1 : COLOR_EST_2;
          ctx.lineWidth   = 0.8 + t * 1.6;
          ctx.lineCap     = 'round';
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // --- Planetas ---
      for (const p of [PLANETA_A, PLANETA_B]) {
        // Aura difusa
        SW.glow(ctx, p.x, p.y, p.radio * 3.5, p.color + '33', 'rgba(0,0,0,0)');
        // Halo intermedio
        SW.glow(ctx, p.x, p.y, p.radio * 1.8, p.color + 'aa', 'rgba(0,0,0,0)');
        // Nucleo
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radio, 0, SW.TAU);
        ctx.fill();
      }

      // --- Nave ---
      const distNave = Math.hypot(nave.x, nave.y);
      if (isFinite(distNave) && distNave < LIMITE) {
        // Glow suave
        SW.glow(ctx, nave.x, nave.y, 9, COLOR_NAVE + '99', 'rgba(0,0,0,0)');

        // Orientacion segun velocidad
        const ang = Math.atan2(nave.vy, nave.vx);
        ctx.save();
        ctx.translate(nave.x, nave.y);
        ctx.rotate(ang);

        // Triangulo pequeno como nave
        ctx.fillStyle = COLOR_NAVE;
        ctx.beginPath();
        ctx.moveTo(7, 0);
        ctx.lineTo(-5,  3.5);
        ctx.lineTo(-5, -3.5);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }
    },
  };
});
