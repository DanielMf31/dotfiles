SW.register('PID Balanceo', function () {
  // Parametros fisicos del pendulo invertido sobre carro
  const M  = 1.0;   // masa del carro (kg)
  const m  = 0.3;   // masa del pendulo (kg)
  const L  = 1.0;   // longitud del pendulo (m)
  const g  = 9.81;  // gravedad (m/s^2)
  const b  = 0.05;  // friccion del carro

  const params = {
    Kp:          40,
    Ki:          0.5,
    Kd:          8,
    perturbacion: 6,
  };

  // Estado dinamico
  let x, xdot, theta, thetadot;
  let iError, prevError;
  let tiempoProxEmpujon;

  function reiniciar() {
    x         = 0;
    xdot      = 0;
    // Erguido + pequena perturbacion inicial para que haya algo que corregir
    theta     = (Math.random() - 0.5) * 0.15;
    thetadot  = 0;
    iError    = 0;
    prevError = theta;
    tiempoProxEmpujon = 2 + Math.random() * 3;
  }

  reiniciar();

  // Limite del riel en coordenadas mundo
  const RAIL_HALF  = SW.WORLD * 0.75;
  // Escala: 1 m simulacion -> px en pantalla
  const ESCALA_X   = 80;   // px / m  para la posicion del carro
  const ESCALA_L   = 130;  // px para la longitud del pendulo en pantalla

  // ---- Dinamica completa (no linealizada) del pendulo invertido ----
  // Ecuaciones de movimiento (Lagrangiano):
  //   (M+m)*xdd + m*L*thetadd*cos(theta) - m*L*thetadot^2*sin(theta) + b*xdot = F
  //   m*L^2*thetadd + m*L*xdd*cos(theta) - m*g*L*sin(theta) = 0
  // Despejando xdd y thetadd:
  function paso(dt, F) {
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const den  = M + m - m * cosT * cosT;

    if (Math.abs(den) < 1e-9) return; // evitar division por cero

    const thetadd = (
      (M + m) * g * sinT
      - cosT * (F - b * xdot + m * L * thetadot * thetadot * sinT)
    ) / (den * L);

    const xdd = (
      F - b * xdot
      + m * L * (thetadot * thetadot * sinT - thetadd * cosT)
    ) / den;

    // Integracion Euler semi-implicita
    thetadot += thetadd * dt;
    theta    += thetadot * dt;
    xdot     += xdd * dt;
    x        += xdot * dt;
  }

  return {
    controls: [
      { id: 'Kp',          label: 'Kp',           min: 0,  max: 120, step: 1,   value: 40  },
      { id: 'Ki',          label: 'Ki',            min: 0,  max: 5,   step: 0.1, value: 0.5 },
      { id: 'Kd',          label: 'Kd',            min: 0,  max: 30,  step: 0.5, value: 8   },
      { id: 'perturbacion', label: 'Perturbacion', min: 0,  max: 20,  step: 0.5, value: 6   },
    ],
    params,

    update(dt, speed) {
      // Limitar dt para evitar instabilidad numerica en pausa/lag
      const dtReal = SW.clamp(dt * speed, 0, 0.05);
      if (dtReal <= 0) return;

      // Empujones periodicos aleatorios
      tiempoProxEmpujon -= dtReal;
      let empujon = 0;
      if (tiempoProxEmpujon <= 0) {
        const signo = Math.random() < 0.5 ? 1 : -1;
        empujon = signo * params.perturbacion * (0.5 + Math.random() * 0.5);
        tiempoProxEmpujon = 3 + Math.random() * 4;
      }

      // Sub-pasos para estabilidad numerica
      const NPASOS = 8;
      const dts    = dtReal / NPASOS;

      for (let i = 0; i < NPASOS; i++) {
        // Error = angulo respecto a vertical (0 = erguido)
        const error = theta;
        const dError = (error - prevError) / SW.clamp(dts, 1e-6, 1);
        iError   = SW.clamp(iError + error * dts, -5, 5);
        prevError = error;

        const F = SW.clamp(
          -(params.Kp * error + params.Ki * iError + params.Kd * dError),
          -80, 80
        );

        paso(dts, F + (i === 0 ? empujon : 0));

        // Limitar velocidades para robustez
        thetadot = SW.clamp(thetadot, -20, 20);
        xdot     = SW.clamp(xdot,     -15, 15);

        // Confinar el carro al riel (rebota con perdida)
        const xLim = RAIL_HALF / ESCALA_X;
        if (x >  xLim) { x =  xLim; xdot *= -0.3; }
        if (x < -xLim) { x = -xLim; xdot *= -0.3; }
      }

      // Comprobar NaN o caida total (> 80 grados)
      const caida = Math.abs(theta) > (80 * Math.PI / 180);
      const nan   = isNaN(x) || isNaN(theta) || isNaN(xdot) || isNaN(thetadot);
      if (caida || nan) {
        reiniciar();
      }
    },

    draw(ctx) {
      const W = SW.WORLD;

      // --- Riel ---
      const railY  = 60;
      const railX0 = -RAIL_HALF;
      const railX1 =  RAIL_HALF;

      ctx.save();
      ctx.strokeStyle = '#6c7086';
      ctx.lineWidth   = 3;
      ctx.shadowBlur  = 0;
      ctx.beginPath();
      ctx.moveTo(railX0, railY);
      ctx.lineTo(railX1, railY);
      ctx.stroke();

      // Soportes del riel
      ctx.lineWidth = 2;
      for (const sx of [railX0, railX1]) {
        ctx.beginPath();
        ctx.moveTo(sx, railY);
        ctx.lineTo(sx, railY + 18);
        ctx.stroke();
      }

      // --- Carro ---
      const carroX = x * ESCALA_X;
      const carroY = railY;
      const cW = 44, cH = 24;

      // Glow sutil del carro
      ctx.shadowColor = '#89b4fa';
      ctx.shadowBlur  = 12;
      ctx.fillStyle   = '#313244';
      ctx.strokeStyle = '#89b4fa';
      ctx.lineWidth   = 2;
      ctx.beginPath();
      ctx.roundRect(carroX - cW / 2, carroY - cH / 2, cW, cH, 5);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Ruedas
      const ruedaR = 7;
      const ruedaY = carroY + cH / 2 - 1;
      for (const rx of [carroX - 12, carroX + 12]) {
        ctx.fillStyle   = '#585b70';
        ctx.strokeStyle = '#89b4fa';
        ctx.lineWidth   = 1.5;
        ctx.beginPath();
        ctx.arc(rx, ruedaY, ruedaR, 0, SW.TAU);
        ctx.fill();
        ctx.stroke();
      }

      // --- Pendulo ---
      // El pivote esta en el centro-superior del carro
      const pivX = carroX;
      const pivY = carroY - cH / 2;

      // theta=0 = vertical hacia arriba => extremo en (pivX + sin(theta)*L, pivY - cos(theta)*L)
      const puntaX = pivX + Math.sin(theta) * ESCALA_L;
      const puntaY = pivY - Math.cos(theta) * ESCALA_L;

      // Barra del pendulo con color segun desviacion
      const desv    = Math.abs(theta) / (80 * Math.PI / 180); // 0..1
      const barColor = desv < 0.3 ? '#a6e3a1' : desv < 0.6 ? '#f9e2af' : '#f38ba8';

      ctx.shadowColor = barColor;
      ctx.shadowBlur  = 14;
      ctx.strokeStyle = barColor;
      ctx.lineWidth   = 4;
      ctx.lineCap     = 'round';
      ctx.beginPath();
      ctx.moveTo(pivX, pivY);
      ctx.lineTo(puntaX, puntaY);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Pivote
      ctx.fillStyle   = '#cdd6f4';
      ctx.strokeStyle = '#89b4fa';
      ctx.lineWidth   = 1.5;
      ctx.beginPath();
      ctx.arc(pivX, pivY, 5, 0, SW.TAU);
      ctx.fill();
      ctx.stroke();

      // Masa en la punta
      SW.glow(ctx, puntaX, puntaY, 9, barColor, barColor + '44');
      ctx.fillStyle   = barColor;
      ctx.strokeStyle = '#cdd6f4';
      ctx.lineWidth   = 1.5;
      ctx.beginPath();
      ctx.arc(puntaX, puntaY, 9, 0, SW.TAU);
      ctx.fill();
      ctx.stroke();

      // --- HUD: angulo y fuerza PID ---
      const angleDeg = (theta * 180 / Math.PI).toFixed(1);
      const error    = theta;
      const Fpid     = SW.clamp(
        -(params.Kp * error + params.Ki * iError + params.Kd * (theta - prevError)),
        -80, 80
      );

      ctx.font      = '12px monospace';
      ctx.fillStyle = '#6c7086';
      ctx.textAlign = 'left';
      ctx.fillText('θ = ' + angleDeg + '°', -W + 12, -W + 22);
      ctx.fillText('F = ' + Fpid.toFixed(1) + ' N', -W + 12, -W + 38);

      // Flecha de fuerza sobre el carro
      const fEscala = 0.5; // px/N
      const fxFin   = carroX + Fpid * fEscala;
      if (Math.abs(Fpid) > 1) {
        ctx.shadowColor = '#cba6f7';
        ctx.shadowBlur  = 8;
        ctx.strokeStyle = '#cba6f7';
        ctx.lineWidth   = 2.5;
        ctx.lineCap     = 'round';
        ctx.beginPath();
        ctx.moveTo(carroX, carroY);
        ctx.lineTo(fxFin, carroY);
        ctx.stroke();

        // Punta de flecha
        const dir = Fpid > 0 ? 1 : -1;
        ctx.fillStyle = '#cba6f7';
        ctx.beginPath();
        ctx.moveTo(fxFin, carroY);
        ctx.lineTo(fxFin - dir * 8, carroY - 5);
        ctx.lineTo(fxFin - dir * 8, carroY + 5);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      ctx.restore();
    },
  };
});
