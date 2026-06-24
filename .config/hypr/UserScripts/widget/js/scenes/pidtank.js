SW.register('PID Tanque', function () {
  // --- Parametros del controlador y planta ---
  const params = {
    Kp: 150,   // slider 0-300 => 0.0-3.0 (se divide en update)
    Ki: 80,    // slider 0-200 => 0.0-2.0
    Kd: 60,    // slider 0-200 => 0.0-2.0
    sp: 60,    // consigna en % de altura (10-90)
  };

  // --- Estado interno ---
  const TANQUE_H = 200;   // altura max en coords mundo
  const TANQUE_W = 100;   // ancho del tanque
  const FUGA_BASE = 0.06; // caudal de fuga por unidad de nivel (s^-1)

  let nivel = 0.3;        // fraccion [0,1]
  let integral = 0;
  let errorPrev = 0;
  let valvula = 0;        // apertura [0,1]
  let perturbacion = 0;   // fuga extra temporal
  let pertTimer = 0;
  let pertDur = 0;

  // Historial para la grafica
  const HIST = 200;
  const histNivel = new Float32Array(HIST);
  const histSP    = new Float32Array(HIST);
  let histIdx = 0;
  let histTimer = 0;

  // Colores Catppuccin
  const COL_AGUA   = '#89b4fa';
  const COL_SP     = '#a6e3a1';
  const COL_VALV   = '#fab387';
  const COL_VALV2  = '#f38ba8';
  const COL_TANQUE = '#6c7086';
  const COL_TEXTO  = '#cdd6f4';
  const COL_GRAF_N = '#cba6f7';
  const COL_GRAF_S = '#a6e3a1';

  return {
    controls: [
      { id: 'Kp', label: 'Kp ×0.01', min: 0,  max: 300, step: 1,  value: 150 },
      { id: 'Ki', label: 'Ki ×0.01', min: 0,  max: 200, step: 1,  value: 80  },
      { id: 'Kd', label: 'Kd ×0.01', min: 0,  max: 200, step: 1,  value: 60  },
      { id: 'sp', label: 'Consigna %', min: 10, max: 90, step: 1, value: 60  },
    ],
    params,

    update(dt, speed) {
      // Escalar dt con speed; sub-pasos para estabilidad numerica
      const dtEfectivo = Math.min(dt, 0.05) * speed;
      const SUB = 4;
      const dts = dtEfectivo / SUB;

      const Kp = params.Kp * 0.01;
      const Ki = params.Ki * 0.01;
      const Kd = params.Kd * 0.01;
      const sp = SW.clamp(params.sp, 10, 90) / 100; // fraccion

      // Perturbacion aleatoria ocasional
      pertTimer -= dtEfectivo;
      if (pertTimer <= 0) {
        pertTimer = SW.rand(8, 20);
        perturbacion = SW.rand(0, 0.08);
        pertDur = SW.rand(2, 5);
      }
      pertDur -= dtEfectivo;
      if (pertDur <= 0) perturbacion = 0;

      for (let i = 0; i < SUB; i++) {
        const error = sp - nivel;

        // Anti-windup: solo integra si la valvula no esta saturada
        const intPrev = integral;
        integral += error * dts;
        // Limite de integracion para evitar wind-up
        integral = SW.clamp(integral, -2, 2);

        // Derivada con diferencia finita
        const derivada = dts > 1e-9 ? (error - errorPrev) / dts : 0;
        errorPrev = error;

        // Salida PID -> apertura de valvula
        let salida = Kp * error + Ki * integral + Kd * derivada;
        valvula = SW.clamp(salida, 0, 1);

        // Dinamica del tanque: caudal neto
        const fugaTotal = (FUGA_BASE + perturbacion) * nivel;
        const entradaNeta = valvula * 0.12 - fugaTotal;
        nivel += entradaNeta * dts;
        nivel = SW.clamp(nivel, 0, 1);

        // Si el sistema se fue a cero sin valvula: reiniciar integral
        if (nivel < 0.01 && valvula < 0.01) {
          integral = 0;
        }
      }

      // Registrar historial cada ~0.1s de tiempo de simulacion
      histTimer += dtEfectivo;
      if (histTimer >= 0.1) {
        histTimer = 0;
        histNivel[histIdx % HIST] = nivel;
        histSP[histIdx % HIST]    = sp;
        histIdx++;
      }
    },

    draw(ctx) {
      const sp = SW.clamp(params.sp, 10, 90) / 100;

      // --- Tanque centrado un poco a la izquierda ---
      const tx = -60;
      const ty = -TANQUE_H / 2;

      // Cuerpo del tanque (borde)
      ctx.strokeStyle = COL_TANQUE;
      ctx.lineWidth = 3;
      ctx.strokeRect(tx - TANQUE_W / 2, ty, TANQUE_W, TANQUE_H);

      // Agua
      const aguaH = nivel * TANQUE_H;
      const aguaY = ty + TANQUE_H - aguaH;

      // Gradiente del agua
      const grad = ctx.createLinearGradient(tx - TANQUE_W / 2, aguaY, tx + TANQUE_W / 2, aguaY + aguaH);
      grad.addColorStop(0, '#89b4fa88');
      grad.addColorStop(1, '#89b4fa');
      ctx.fillStyle = grad;
      ctx.fillRect(tx - TANQUE_W / 2 + 2, aguaY, TANQUE_W - 4, aguaH);

      // Brillo en el agua
      if (aguaH > 4) {
        SW.glow(ctx, tx, aguaY + 4, 18, '#89b4fa44', '#89b4fa00');
      }

      // Linea de consigna
      const spY = ty + TANQUE_H - sp * TANQUE_H;
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = COL_SP;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx - TANQUE_W / 2 - 8, spY);
      ctx.lineTo(tx + TANQUE_W / 2 + 8, spY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Etiqueta consigna
      ctx.fillStyle = COL_SP;
      ctx.font = '11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText('SP', tx - TANQUE_W / 2 - 10, spY + 4);

      // --- Valvula de entrada (arriba del tanque) ---
      const vx = tx;
      const vyTop = ty - 28;
      const apertura = valvula;

      // Tubo de entrada
      ctx.strokeStyle = COL_TANQUE;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(vx, ty - 2);
      ctx.lineTo(vx, ty - 18);
      ctx.stroke();

      // Simbolo valvula (triangulos enfrentados con apertura)
      const vSize = 10;
      const gap = apertura * 6;
      ctx.fillStyle = apertura > 0.05 ? COL_VALV : COL_VALV2;
      // Triangulo izquierdo
      ctx.beginPath();
      ctx.moveTo(vx - gap / 2 - vSize, vyTop - vSize);
      ctx.lineTo(vx - gap / 2,         vyTop);
      ctx.lineTo(vx - gap / 2 - vSize, vyTop + vSize);
      ctx.closePath();
      ctx.fill();
      // Triangulo derecho
      ctx.beginPath();
      ctx.moveTo(vx + gap / 2 + vSize, vyTop - vSize);
      ctx.lineTo(vx + gap / 2,         vyTop);
      ctx.lineTo(vx + gap / 2 + vSize, vyTop + vSize);
      ctx.closePath();
      ctx.fill();

      // Texto apertura valvula
      ctx.fillStyle = COL_TEXTO;
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText((apertura * 100).toFixed(0) + '%', vx, vyTop - vSize - 6);

      // --- Fuga inferior ---
      const fugaX = tx + TANQUE_W / 2 + 2;
      const fugaY = ty + TANQUE_H - 14;
      ctx.strokeStyle = COL_AGUA;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(fugaX, fugaY);
      ctx.lineTo(fugaX + 18, fugaY);
      ctx.stroke();
      // Flecha de fuga
      ctx.fillStyle = COL_AGUA;
      ctx.beginPath();
      ctx.moveTo(fugaX + 18, fugaY - 5);
      ctx.lineTo(fugaX + 26, fugaY);
      ctx.lineTo(fugaX + 18, fugaY + 5);
      ctx.closePath();
      ctx.fill();

      // --- Perturbacion indicador ---
      if (perturbacion > 0.01) {
        ctx.fillStyle = '#f38ba8';
        ctx.font = '10px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('! PERTURB', fugaX + 28, fugaY + 4);
      }

      // --- Nivel en texto ---
      ctx.fillStyle = COL_TEXTO;
      ctx.font = '12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Nivel: ' + (nivel * 100).toFixed(1) + '%', tx, ty + TANQUE_H + 18);

      // --- Grafica de historial (esquina derecha) ---
      const gx = 60;   // inicio x de la grafica (coords mundo)
      const gy = -80;  // inicio y (arriba)
      const gw = 180;
      const gh = 120;

      // Fondo grafica
      ctx.fillStyle = '#1e1e2e99';
      ctx.fillRect(gx, gy, gw, gh);
      ctx.strokeStyle = COL_TANQUE;
      ctx.lineWidth = 1;
      ctx.strokeRect(gx, gy, gw, gh);

      // Titulo
      ctx.fillStyle = COL_TEXTO;
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('Nivel vs Tiempo', gx + 4, gy + 12);

      // Lineas de la grafica
      const count = Math.min(histIdx, HIST);
      if (count > 1) {
        // Nivel
        ctx.beginPath();
        ctx.strokeStyle = COL_GRAF_N;
        ctx.lineWidth = 1.5;
        for (let i = 0; i < count; i++) {
          const dataIdx = (histIdx - count + i) % HIST;
          const px = gx + (i / (HIST - 1)) * gw;
          const py = gy + gh - histNivel[dataIdx] * (gh - 16) - 4;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Consigna
        ctx.beginPath();
        ctx.strokeStyle = COL_GRAF_S;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        for (let i = 0; i < count; i++) {
          const dataIdx = (histIdx - count + i) % HIST;
          const px = gx + (i / (HIST - 1)) * gw;
          const py = gy + gh - histSP[dataIdx] * (gh - 16) - 4;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Leyenda grafica
      ctx.fillStyle = COL_GRAF_N;
      ctx.fillRect(gx + 4, gy + gh - 14, 12, 2);
      ctx.fillStyle = COL_TEXTO;
      ctx.font = '9px monospace';
      ctx.fillText('Nivel', gx + 18, gy + gh - 10);

      ctx.fillStyle = COL_GRAF_S;
      ctx.fillRect(gx + 60, gy + gh - 14, 12, 2);
      ctx.fillStyle = COL_TEXTO;
      ctx.fillText('SP', gx + 74, gy + gh - 10);

      // --- Panel PID valores ---
      const px2 = gx;
      const py2 = gy + gh + 10;
      ctx.fillStyle = COL_TEXTO;
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('Kp=' + (params.Kp * 0.01).toFixed(2) +
                   '  Ki=' + (params.Ki * 0.01).toFixed(2) +
                   '  Kd=' + (params.Kd * 0.01).toFixed(2), px2, py2 + 12);
      const errorActual = (sp - nivel) * 100;
      ctx.fillText('Error: ' + errorActual.toFixed(1) + '%  Valv: ' + (valvula * 100).toFixed(0) + '%', px2, py2 + 26);
    },
  };
});
