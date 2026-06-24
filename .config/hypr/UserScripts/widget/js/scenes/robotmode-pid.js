// Modo PID del 'Brazo Robotico': demuestra control PID del efector.
// Una consigna cambia a saltos cada ~3-4 s a una posicion aleatoria alcanzable.
// Un punto virtual se controla con PID hacia esa consigna; el brazo persigue el punto
// virtual, produciendo sobreimpulso/oscilacion visibles segun las ganancias.
// Se dibuja la consigna (diana) y una grafica pequena del error vs tiempo.
SW.RobotModes.register('pid', 'Demo PID', function () {

  // ---- Limites del espacio de consignas ----
  // Zona alcanzable: radio horizontal 70..150, z 0..130.
  // Se generan puntos en ese anillo y se verifica que el robot los pueda alcanzar.
  const REACH   = 226;
  const BASE_H  = 60;
  const L1      = 122;
  const L2      = 104;
  const L3      = 44;

  // ---- Grafica de error ----
  const GRAPH_W  = 140;   // ancho en pixels canvas
  const GRAPH_H  = 60;    // alto en pixels canvas
  const GRAPH_X  = 10;    // esquina superior-izquierda del area del HUD (coords canvas)
  const GRAPH_Y  = 10;
  const HIST_LEN = GRAPH_W; // un punto por pixel de ancho

  // ---- Estado ----
  let consigna  = { x: 100, y: 0, z: 60 };   // objetivo fijo del PID
  let virt      = { x: 100, y: 0, z: 60 };   // punto virtual que el PID mueve
  let vel       = { x: 0,   y: 0, z: 0   };  // velocidad del punto virtual
  let integral  = { x: 0,   y: 0, z: 0   };  // integral del error (componente Ki)
  let prevErr   = { x: 0,   y: 0, z: 0   };  // error del frame anterior (componente Kd)
  let cambioTimer = 0;    // cuenta atras para el proximo cambio de consigna (seg simulacion)
  let errorHist   = [];   // historial de |error| para la grafica (ultimos HIST_LEN valores)
  let errorActual = 0;    // distancia efector-consigna del ultimo frame

  // Verifica si un punto es alcanzable por el brazo.
  function alcanzable(p) {
    const munW = { x: p.x, y: p.y, z: p.z + L3 };
    const dist = Math.sqrt(munW.x * munW.x + munW.y * munW.y + (munW.z - BASE_H) * (munW.z - BASE_H));
    const dmin = Math.abs(L1 - L2);
    return dist > dmin + 10 && dist < REACH - 10 && p.z >= 4 && p.z <= 130;
  }

  // Genera una consigna aleatoria alcanzable.
  function nuevaConsigna() {
    let intentos = 0;
    while (intentos < 200) {
      intentos++;
      const angulo = SW.rand(0, SW.TAU);
      const radio  = SW.rand(70, 148);
      const pz     = SW.rand(10, 120);
      const candidato = {
        x: Math.cos(angulo) * radio,
        y: Math.sin(angulo) * radio,
        z: pz,
      };
      if (alcanzable(candidato)) return candidato;
    }
    // Fallback seguro si el azar no da resultado
    return { x: 100, y: 0, z: 60 };
  }

  // Calcula la derivada del error con suavizado simple para reducir ruido.
  function derivada(curr, prev, dt) {
    if (dt < 0.0001) return { x: 0, y: 0, z: 0 };
    return {
      x: (curr.x - prev.x) / dt,
      y: (curr.y - prev.y) / dt,
      z: (curr.z - prev.z) / dt,
    };
  }

  return {
    controls: [
      { id: 'pid_kp', label: 'Kp', min: 0, max: 200, step: 1, value: 80  },
      { id: 'pid_ki', label: 'Ki', min: 0, max: 100, step: 1, value: 5   },
      { id: 'pid_kd', label: 'Kd', min: 0, max: 200, step: 1, value: 40  },
    ],

    build() {
      consigna    = nuevaConsigna();
      virt        = { x: consigna.x, y: consigna.y, z: consigna.z };
      vel         = { x: 0, y: 0, z: 0 };
      integral    = { x: 0, y: 0, z: 0 };
      prevErr     = { x: 0, y: 0, z: 0 };
      cambioTimer = SW.rand(3, 4);
      errorHist   = [];
      errorActual = 0;
    },

    update(dt, speed, api) {
      const Kp = api.params.pid_kp;
      const Ki = api.params.pid_ki;
      const Kd = api.params.pid_kd;

      // Tiempo simulado en este frame
      const dts = dt * speed;

      // ---- Cambio periodico de consigna ----
      cambioTimer -= dts;
      if (cambioTimer <= 0) {
        consigna    = nuevaConsigna();
        cambioTimer = SW.rand(3, 4);
        // Reiniciar integral para evitar windup al saltar de consigna
        integral = { x: 0, y: 0, z: 0 };
      }

      // ---- Control PID sobre el punto virtual ----
      // El punto virtual tiene masa/inercia: el PID le da una aceleracion.
      // Con Kp alto / Kd bajo el sistema es subamortiguado -> overshoot y oscilacion.
      const err = {
        x: consigna.x - virt.x,
        y: consigna.y - virt.y,
        z: consigna.z - virt.z,
      };

      // Integral (con anti-windup: clampeamos cada componente)
      const INT_MAX = 300;
      integral.x = SW.clamp(integral.x + err.x * dts, -INT_MAX, INT_MAX);
      integral.y = SW.clamp(integral.y + err.y * dts, -INT_MAX, INT_MAX);
      integral.z = SW.clamp(integral.z + err.z * dts, -INT_MAX, INT_MAX);

      // Derivada del error (con respecto a tiempo simulado)
      const deriv = derivada(err, prevErr, dts);
      prevErr = { x: err.x, y: err.y, z: err.z };

      // Aceleracion PID -> integra en velocidad -> integra en posicion
      const AMORT = 0.0;   // sin amortiguacion extra: queremos ver el overshoot
      const ax = Kp * err.x + Ki * integral.x + Kd * deriv.x;
      const ay = Kp * err.y + Ki * integral.y + Kd * deriv.y;
      const az = Kp * err.z + Ki * integral.z + Kd * deriv.z;

      // Factor de escala para que las unidades sean razonables (pixels/s^2 -> unidades mundo/s)
      // El PID calcula en unidades mundo; la vel se integra directo.
      const ESCALA = 0.0006;  // controla que tanto empuja el PID
      vel.x += ax * ESCALA * dts;
      vel.y += ay * ESCALA * dts;
      vel.z += az * ESCALA * dts;

      // Friccion minima para que no derive indefinidamente con Ki grande
      const FRENO = 0.92;
      if (dts > 0) {
        const f = Math.pow(FRENO, dts * 60);
        vel.x *= f; vel.y *= f; vel.z *= f;
      }

      // Integrar posicion del punto virtual
      virt.x += vel.x * dts;
      virt.y += vel.y * dts;
      virt.z += vel.z * dts;

      // Mantener el punto virtual dentro de una zona alcanzable para que el brazo no se quede
      // atascado. Clamp suave: si sale del espacio, rebota la velocidad en esa coordenada.
      const MARG = 14;
      if (virt.z < MARG)         { virt.z = MARG;  vel.z = Math.abs(vel.z) * 0.4; }
      if (virt.z > 130 - MARG)   { virt.z = 130 - MARG; vel.z = -Math.abs(vel.z) * 0.4; }
      const rh = Math.sqrt(virt.x * virt.x + virt.y * virt.y);
      if (rh > 148) {
        const sc = 148 / rh;
        virt.x *= sc; virt.y *= sc;
        vel.x *= -0.3; vel.y *= -0.3;
      }
      if (rh < 30 && rh > 0.01) {
        const sc = 30 / rh;
        virt.x *= sc; virt.y *= sc;
        vel.x *= -0.3; vel.y *= -0.3;
      }

      // ---- Enviar el punto virtual como objetivo al brazo ----
      api.setGoal(virt);
      api.moveArm(dt, speed);

      // ---- Error efector-consigna para HUD y grafica ----
      const tip  = api.tip();
      const ex   = tip.x - consigna.x;
      const ey   = tip.y - consigna.y;
      const ez   = tip.z - consigna.z;
      errorActual = Math.sqrt(ex * ex + ey * ey + ez * ez);

      // Historial para la grafica (un valor por frame, se desplaza)
      errorHist.push(errorActual);
      if (errorHist.length > HIST_LEN) errorHist.shift();
    },

    draw(ctx, api) {
      // ---- Diana en la consigna ----
      const pc = api.proj(consigna);

      // Circulo exterior (aro rojo)
      ctx.save();
      ctx.strokeStyle = '#ff4444';
      ctx.lineWidth   = 2;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(pc.x, pc.y, 16, 0, SW.TAU);
      ctx.stroke();

      // Circulo interior
      ctx.strokeStyle = '#ff8888';
      ctx.lineWidth   = 1.5;
      ctx.beginPath();
      ctx.arc(pc.x, pc.y, 8, 0, SW.TAU);
      ctx.stroke();

      // Cruz central
      ctx.strokeStyle = '#ffaaaa';
      ctx.lineWidth   = 1;
      ctx.beginPath();
      ctx.moveTo(pc.x - 20, pc.y); ctx.lineTo(pc.x + 20, pc.y);
      ctx.moveTo(pc.x, pc.y - 20); ctx.lineTo(pc.x, pc.y + 20);
      ctx.stroke();
      ctx.restore();

      // Punto virtual (guia azul semitransparente): donde el PID esta ahora mismo
      const pv = api.proj(virt);
      ctx.save();
      ctx.strokeStyle = '#44aaff';
      ctx.lineWidth   = 1.5;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(pv.x, pv.y, 6, 0, SW.TAU);
      ctx.stroke();
      ctx.restore();

      // ---- Grafica error vs tiempo ----
      if (errorHist.length < 2) return;

      // Calcular maximo para escalar la grafica (minimo 20 para que siempre se vea algo)
      let maxErr = 20;
      for (let i = 0; i < errorHist.length; i++) {
        if (errorHist[i] > maxErr) maxErr = errorHist[i];
      }

      const gx = GRAPH_X;
      const gy = GRAPH_Y;
      const gw = GRAPH_W;
      const gh = GRAPH_H;

      ctx.save();

      // Fondo con borde
      ctx.fillStyle   = 'rgba(8,8,16,0.72)';
      ctx.strokeStyle = '#334';
      ctx.lineWidth   = 1;
      ctx.beginPath();
      ctx.rect(gx, gy, gw, gh);
      ctx.fill();
      ctx.stroke();

      // Linea de cero (base)
      ctx.strokeStyle = '#334455';
      ctx.lineWidth   = 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, gy + gh - 1);
      ctx.lineTo(gx + gw, gy + gh - 1);
      ctx.stroke();

      // Linea de error
      ctx.strokeStyle = '#44ff88';
      ctx.lineWidth   = 1.5;
      ctx.lineJoin    = 'round';
      ctx.beginPath();
      const n = errorHist.length;
      for (let i = 0; i < n; i++) {
        const px = gx + (i / (HIST_LEN - 1)) * gw;
        const py = gy + gh - 2 - (errorHist[i] / maxErr) * (gh - 4);
        if (i === 0) ctx.moveTo(px, py);
        else         ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Etiqueta
      ctx.fillStyle  = '#aabbcc';
      ctx.font       = '10px monospace';
      ctx.textAlign  = 'left';
      ctx.fillText('error (dist)', gx + 2, gy + 10);

      // Valor maximo en la escala
      ctx.fillStyle  = '#667788';
      ctx.textAlign  = 'right';
      ctx.fillText(Math.round(maxErr), gx + gw - 2, gy + 10);

      ctx.restore();
    },

    hud() {
      return 'error: ' + Math.round(errorActual);
    },
  };
});
