SW.register('Epidemia SIR', function () {
  // --- Parametros de simulacion ---
  const params = {
    infecciosidad: 0.4,   // probabilidad por segundo de contagio al estar en rango
    t_recuperacion: 8,    // segundos hasta recuperarse
  };

  // --- Constantes de escena ---
  const N_AGENTES   = 180;
  const RADIO_AGENT = 4;
  const RADIO_INF   = 18;   // distancia de contagio en coords mundo
  const MUNDO       = 310;  // limite de caja (cuadrado +-MUNDO)
  const HISTORIA_MAX = 320; // puntos en la curva historica

  // Colores Catppuccin
  const C_S = '#89b4fa'; // azul  - sano
  const C_I = '#f38ba8'; // rosa  - infectado
  const C_R = '#a6e3a1'; // verde - recuperado

  // Estado global
  let agentes = [];
  let historia = [];
  let t_total  = 0;

  // --- Inicializar agentes ---
  function inicializar() {
    agentes = [];
    historia = [];
    t_total  = 0;

    for (let i = 0; i < N_AGENTES; i++) {
      agentes.push({
        x:  SW.rand(-MUNDO, MUNDO),
        y:  SW.rand(-MUNDO, MUNDO),
        vx: SW.rand(-30, 30),
        vy: SW.rand(-30, 30),
        estado: 'S',   // S | I | R
        t_inf: 0,      // tiempo acumulado infectado
      });
    }

    // Paciente cero
    const p0 = agentes[0];
    p0.estado = 'I';
    p0.t_inf  = 0;
  }

  // Contar por estado
  function conteos() {
    let S = 0, I = 0, R = 0;
    for (const a of agentes) {
      if (a.estado === 'S') S++;
      else if (a.estado === 'I') I++;
      else R++;
    }
    return { S, I, R };
  }

  // --- Inicializacion inicial ---
  inicializar();

  return {
    controls: [
      {
        id: 'infecciosidad',
        label: 'Infecciosidad',
        min: 0.05, max: 1.0, step: 0.05, value: 0.4,
      },
      {
        id: 't_recuperacion',
        label: 'T. recuperacion (s)',
        min: 2, max: 20, step: 1, value: 8,
      },
    ],
    params,

    update(dt, speed) {
      const dts = dt * speed;
      if (dts <= 0 || !isFinite(dts)) return;

      // Sub-pasos para estabilidad con dt grande
      const PASOS = 2;
      const dtSub = dts / PASOS;

      for (let paso = 0; paso < PASOS; paso++) {
        // Mover agentes
        for (const a of agentes) {
          a.x += a.vx * dtSub;
          a.y += a.vy * dtSub;

          // Rebotar en caja
          if (a.x > MUNDO)  { a.x =  MUNDO; a.vx = -Math.abs(a.vx); }
          if (a.x < -MUNDO) { a.x = -MUNDO; a.vx =  Math.abs(a.vx); }
          if (a.y > MUNDO)  { a.y =  MUNDO; a.vy = -Math.abs(a.vy); }
          if (a.y < -MUNDO) { a.y = -MUNDO; a.vy =  Math.abs(a.vy); }
        }

        // Contagio: S -> I
        const infectados = agentes.filter(a => a.estado === 'I');
        for (const s of agentes) {
          if (s.estado !== 'S') continue;
          for (const inf of infectados) {
            const dx = s.x - inf.x;
            const dy = s.y - inf.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < RADIO_INF * RADIO_INF) {
              const prob = SW.clamp(params.infecciosidad, 0, 1) * dtSub;
              if (Math.random() < prob) {
                s.estado = 'I';
                s.t_inf  = 0;
                break;
              }
            }
          }
        }

        // Recuperacion: I -> R
        const tRec = SW.clamp(params.t_recuperacion, 0.5, 60);
        for (const a of agentes) {
          if (a.estado === 'I') {
            a.t_inf += dtSub;
            if (a.t_inf >= tRec) {
              a.estado = 'R';
              a.t_inf  = 0;
            }
          }
        }
      }

      t_total += dts;

      // Guardar punto de historia
      const { S, I, R } = conteos();
      historia.push({ t: t_total, S, I, R });
      if (historia.length > HISTORIA_MAX) historia.shift();

      // Reiniciar cuando no queden infectados (epidemia terminada)
      if (I === 0 && t_total > 1.0) {
        // Esperar un momento visual, luego reiniciar
        if (!this._esperando) {
          this._esperando = true;
          this._tEspera   = 0;
        }
        this._tEspera = (this._tEspera || 0) + dts;
        if (this._tEspera > 3.0) {
          inicializar();
          this._esperando = false;
          this._tEspera   = 0;
        }
      } else {
        this._esperando = false;
        this._tEspera   = 0;
      }
    },

    draw(ctx) {
      // --- Fondo de caja ---
      ctx.save();
      ctx.strokeStyle = '#313244';
      ctx.lineWidth   = 1.5;
      ctx.strokeRect(-MUNDO, -MUNDO, MUNDO * 2, MUNDO * 2);

      // --- Dibujar agentes ---
      for (const a of agentes) {
        const col = a.estado === 'S' ? C_S :
                    a.estado === 'I' ? C_I : C_R;

        if (a.estado === 'I') {
          // Halo de infeccion
          ctx.save();
          ctx.globalAlpha = 0.18;
          ctx.fillStyle   = C_I;
          ctx.beginPath();
          ctx.arc(a.x, a.y, RADIO_INF, 0, SW.TAU);
          ctx.fill();
          ctx.restore();
        }

        ctx.beginPath();
        ctx.arc(a.x, a.y, RADIO_AGENT, 0, SW.TAU);
        ctx.fillStyle = col;
        if (a.estado === 'I') {
          ctx.shadowColor = C_I;
          ctx.shadowBlur  = 8;
        } else {
          ctx.shadowBlur  = 0;
        }
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      // --- Panel de curvas SIR (esquina superior izquierda de la caja) ---
      const PX = -MUNDO + 8;
      const PY = -MUNDO + 8;
      const PW = 190;
      const PH = 90;

      ctx.fillStyle = 'rgba(17,17,27,0.72)';
      ctx.beginPath();
      ctx.roundRect(PX, PY, PW, PH, 6);
      ctx.fill();

      if (historia.length > 1) {
        const tMin = historia[0].t;
        const tMax = Math.max(historia[historia.length - 1].t, tMin + 0.01);
        const tSpan = tMax - tMin;

        const dibujarLinea = (color, campo) => {
          ctx.beginPath();
          ctx.strokeStyle = color;
          ctx.lineWidth   = 1.5;
          ctx.shadowColor = color;
          ctx.shadowBlur  = 4;
          for (let i = 0; i < historia.length; i++) {
            const p = historia[i];
            const px = PX + ((p.t - tMin) / tSpan) * PW;
            const py = PY + PH - (p[campo] / N_AGENTES) * PH;
            if (i === 0) ctx.moveTo(px, py);
            else         ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.shadowBlur = 0;
        };

        dibujarLinea(C_S, 'S');
        dibujarLinea(C_I, 'I');
        dibujarLinea(C_R, 'R');
      }

      // Leyenda
      ctx.font        = '10px monospace';
      ctx.shadowBlur  = 0;
      const { S, I, R } = conteos();
      const leyendas = [
        { col: C_S, txt: 'S ' + S },
        { col: C_I, txt: 'I ' + I },
        { col: C_R, txt: 'R ' + R },
      ];
      leyendas.forEach((l, idx) => {
        ctx.fillStyle = l.col;
        ctx.fillText(l.txt, PX + 4 + idx * 60, PY + PH + 14);
      });

      ctx.restore();
    },
  };
});
