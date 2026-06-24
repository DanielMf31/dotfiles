// Modo LANZAR Y ATRAPAR del 'Brazo Robotico': el brazo coge una pelota de un soporte,
// ejecuta un movimiento de lanzamiento (suelta la pelota con velocidad) y la pelota describe
// un arco parabolico con gravedad. El brazo calcula el punto de impacto previsto y mueve
// la punta ahi para atraparla. Si falla el atrape, reinicia con la pelota en el soporte.
SW.RobotModes.register('lanzar', 'Lanzar y atrapar', function () {

  // ---- Geometria del escenario ----
  // Soporte en el lado izquierdo, a distancia alcanzable
  const SOPORTE_X = -90, SOPORTE_Y = 0;
  const SOPORTE_Z_BASE = 0;   // suelo
  const SOPORTE_TOP_Z  = 50;  // z donde descansa el centro de la pelota en el soporte
  const BALL_R = 9;

  // Gravedad (unidades/s^2). Se multiplica por speed en la integracion.
  const G = 340;

  // Umbral de captura: si la punta esta a menos de esta distancia de la pelota, captura.
  const CATCH_DIST = 22;

  // Zona de lanzamiento: el brazo sube la pelota y la lanza desde aqui
  const LAUNCH_X   = -30, LAUNCH_Y = 0, LAUNCH_Z = 160;

  // ---- Estado ----
  let phase  = 'idle';
  let timer  = 0;
  // pelota en el mundo: posicion y velocidad
  let ball   = null;  // {x,y,z}  (posicion del centro)
  let ballV  = null;  // {x,y,z}  (velocidad cuando esta en vuelo)
  let ballOnTip = false;  // la pelota viaja entre las mordazas
  let catchTarget = null; // {x,y,z} punto de impacto previsto
  let failTimer = 0;  // si la pelota llega al suelo sin ser atrapada

  // ---- Helpers ----
  function soporte() {
    return { x: SOPORTE_X, y: SOPORTE_Y, z: SOPORTE_TOP_Z };
  }

  function resetBall() {
    ball  = { x: SOPORTE_X, y: SOPORTE_Y, z: SOPORTE_TOP_Z };
    ballV = null;
    ballOnTip = false;
    catchTarget = null;
    failTimer = 0;
  }

  // Comprueba que el punto p es alcanzable (logica de ALCANCE de la especificacion).
  function reachable(p, api) {
    // Muneca = punta + L3 en z (pinza hacia abajo)
    const wx = p.x, wy = p.y, wz = p.z + api.L3;
    const D = Math.hypot(wx, wy, wz - api.BASE_H);
    return D < api.REACH - 8 && D > Math.abs(api.L1 - api.L2) + 8;
  }

  // Dado el punto de lanzamiento y velocidad inicial, calcula donde aterrizara la pelota
  // (z = BALL_R) y devuelve un punto en el aire donde el brazo puede interceptarla.
  // La pelota sigue: z(t) = LAUNCH_Z + vz*t - 0.5*G*t^2
  // En z = BALL_R: 0.5*G*t^2 - vz*t + (BALL_Z - LAUNCH_Z) = 0
  // Devuelve null si no hay solucion real o el punto no es alcanzable.
  function calcCatchPoint(vx, vy, vz, api) {
    // Tiempo de vuelo hasta z = BALL_R (suelo de la pelota)
    const dz = LAUNCH_Z - BALL_R;
    // 0.5*G*t^2 - vz*t - dz = 0  =>  a*t^2 + b*t + c = 0
    const a = 0.5 * G, b = -vz, c = -dz;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const sqrtD = Math.sqrt(disc);
    const t1 = (-b + sqrtD) / (2 * a);
    const t2 = (-b - sqrtD) / (2 * a);
    // Tomar el tiempo positivo mayor (el que baja de vuelta)
    const tFlight = Math.max(t1, t2);
    if (tFlight <= 0) return null;

    // Intentar atrapar a un 80% del tiempo de vuelo (bajando pero aun en el aire)
    const tCatch = tFlight * 0.78;
    const px = LAUNCH_X + vx * tCatch;
    const py = LAUNCH_Y + vy * tCatch;
    const pz = LAUNCH_Z + vz * tCatch - 0.5 * G * tCatch * tCatch;

    // Si el punto de atrape esta demasiado bajo, subir un poco
    const pzClamp = Math.max(pz, BALL_R + 20);
    const target = { x: px, y: py, z: pzClamp };

    if (!reachable(target, api)) {
      // Intentar a 60%
      const tC2 = tFlight * 0.60;
      const px2 = LAUNCH_X + vx * tC2;
      const py2 = LAUNCH_Y + vy * tC2;
      const pz2 = Math.max(LAUNCH_Z + vz * tC2 - 0.5 * G * tC2 * tC2, BALL_R + 20);
      const t2pt = { x: px2, y: py2, z: pz2 };
      if (reachable(t2pt, api)) return t2pt;
      return null;
    }
    return target;
  }

  // ---- Parametros de lanzamiento segun control 'lan_fuerza' ----
  // Lanza hacia X positivo y ligeramente arriba
  function launchVelocity(fuerza) {
    const f = fuerza;  // 30..120
    const vx = f * 1.4;
    const vy = 0;
    const vz = f * 0.8;
    return { vx, vy, vz };
  }

  return {
    controls: [
      { id: 'lan_fuerza', label: 'Fuerza', min: 30, max: 120, step: 1, value: 70 },
    ],

    build() {
      phase = 'idle';
      timer = 0;
      resetBall();
    },

    update(dt, speed, api) {
      // La pieza agarrada no persiste entre frames: reasignar si procede
      ballOnTip = false;

      const fuerza = SW.clamp(api.params.lan_fuerza, 30, 120);

      // ---- Maquina de estados ----

      if (phase === 'idle') {
        // Ir por encima del soporte a recoger la pelota
        ball = soporte();
        api.setGrip(0);
        api.setGoal(api.above(soporte()));
        phase = 'aboveSoporte';
      }

      const reached = api.moveArm(dt, speed);

      switch (phase) {

        case 'aboveSoporte':
          if (reached) {
            api.setGoal(soporte());
            phase = 'atSoporte';
          }
          break;

        case 'atSoporte':
          if (reached) {
            api.setGrip(1);
            phase = 'cerrando';
            timer = 0;
          }
          break;

        case 'cerrando':
          timer += dt * speed;
          if (api.grip > 0.9 && timer > 0.25) {
            // Pelota agarrada; subir al punto de lanzamiento
            api.setGoal({ x: LAUNCH_X, y: LAUNCH_Y, z: LAUNCH_Z });
            phase = 'subiendo';
          }
          break;

        case 'subiendo':
          // La pelota viaja en la punta mientras subimos
          ballOnTip = true;
          ball = api.tip();
          if (reached) {
            // Punto de lanzamiento alcanzado: calcular vector de lanzamiento
            const { vx, vy, vz } = launchVelocity(fuerza);
            const cp = calcCatchPoint(vx, vy, vz, api);
            if (!cp) {
              // Punto de atrape no alcanzable: reiniciar
              phase = 'fallido';
              timer = 0;
              break;
            }
            catchTarget = cp;
            // Lanzar: abrir pinza y dar velocidad a la pelota
            api.setGrip(0);
            ball  = { x: LAUNCH_X, y: LAUNCH_Y, z: LAUNCH_Z };
            ballV = { x: vx, y: vy, z: vz };
            // El brazo va inmediatamente al punto de atrape
            api.setGoal(catchTarget);
            phase = 'vuelo';
            timer = 0;
          }
          break;

        case 'vuelo': {
          // Fisica de la pelota (integracion Euler)
          const sDt = dt * speed;
          ball.x += ballV.x * sDt;
          ball.y += ballV.y * sDt;
          ball.z += ballV.z * sDt - 0.5 * G * sDt * sDt;
          ballV.z -= G * sDt;

          timer += sDt;

          // Distancia punta -> pelota
          const tip = api.tip();
          const dx = tip.x - ball.x, dy = tip.y - ball.y, dz = tip.z - ball.z;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

          // Captura: pelota cerca de la punta y bajando
          if (dist < CATCH_DIST && ballV.z < 0) {
            // Atrapar: cerrar pinza
            api.setGrip(1);
            ball  = api.tip();
            ballV = null;
            phase = 'atrapando';
            timer = 0;
          } else if (ball.z <= BALL_R) {
            // Pelota toco el suelo sin ser atrapada
            ball.z = BALL_R;
            ballV  = null;
            phase  = 'fallido';
            timer  = 0;
          } else if (timer > 6) {
            // Tiempo limite de vuelo (seguridad)
            phase  = 'fallido';
            timer  = 0;
            ballV  = null;
          }
          api.moveArm(dt, speed);
          break;
        }

        case 'atrapando':
          timer += dt * speed;
          ballOnTip = true;
          ball = api.tip();
          if (api.grip > 0.9 && timer > 0.35) {
            // Pelota atrapada: subir y volver al soporte
            api.setGoal(api.above(soporte()));
            phase = 'volviendoArriba';
          }
          api.moveArm(dt, speed);
          break;

        case 'volviendoArriba':
          ballOnTip = true;
          ball = api.tip();
          if (reached) {
            api.setGoal(soporte());
            phase = 'bajandoSoporte';
          }
          break;

        case 'bajandoSoporte':
          ballOnTip = true;
          ball = api.tip();
          if (reached) {
            api.setGrip(0);
            phase = 'soltando';
            timer = 0;
          }
          break;

        case 'soltando':
          timer += dt * speed;
          if (api.grip < 0.1 && timer > 0.3) {
            ball = soporte();
            ballV = null;
            ballOnTip = false;
            api.setGoal(api.above(soporte()));
            phase = 'retrocediendo';
          }
          api.moveArm(dt, speed);
          break;

        case 'retrocediendo':
          if (reached) {
            phase = 'idle';
          }
          break;

        case 'fallido':
          // Pausa breve antes de reiniciar
          timer += dt * speed;
          api.moveArm(dt, speed);
          if (timer > 1.2) {
            resetBall();
            phase = 'idle';
          }
          break;
      }

      // Marcar pieza en punta para que el core la pinte entre las mordazas
      if (ballOnTip) {
        api.heldPiece = { kind: 'ball', size: BALL_R, base: '#f38ba8', hi: '#ffd6e0' };
      }
    },

    draw(ctx, api) {
      // Reasignar heldPiece en draw (puede llamarse independiente del update)
      if (ballOnTip) {
        api.heldPiece = { kind: 'ball', size: BALL_R, base: '#f38ba8', hi: '#ffd6e0' };
      }

      const view = api.view;

      // ---- Soporte: pedestal cilindrico simple ----
      (function () {
        // Columna: cubo delgado y alto
        const colP = { x: SOPORTE_X, y: SOPORTE_Y, z: 25 };
        api.cube(ctx, colP, 6, false, '#44475a');
        // Platillo superior: cubo ancho y bajo
        const platP = { x: SOPORTE_X, y: SOPORTE_Y, z: SOPORTE_TOP_Z - 4 };
        const ph = 4;
        // Dibujar platillo como quad plano
        const hw = 14, hd = 10;
        const top = [
          { x: SOPORTE_X - hw, y: SOPORTE_Y - hd, z: SOPORTE_TOP_Z - BALL_R },
          { x: SOPORTE_X + hw, y: SOPORTE_Y - hd, z: SOPORTE_TOP_Z - BALL_R },
          { x: SOPORTE_X + hw, y: SOPORTE_Y + hd, z: SOPORTE_TOP_Z - BALL_R },
          { x: SOPORTE_X - hw, y: SOPORTE_Y + hd, z: SOPORTE_TOP_Z - BALL_R },
        ];
        const bot = top.map(p => ({ x: p.x, y: p.y, z: p.z - ph }));
        const faces = [];
        for (let i = 0; i < 4; i++) {
          const k = (i + 1) % 4;
          const mx = (top[i].x + top[k].x) / 2, my = (top[i].y + top[k].y) / 2;
          faces.push({ q: [bot[i], bot[k], top[k], top[i]], d: mx * Math.sin(view) + my * Math.cos(view), i: i });
        }
        faces.sort((a, b) => a.d - b.d);
        for (const f of faces.slice(2)) {
          api.fillQuad(ctx, f.q, f.i % 2 === 0 ? '#44475a' : '#383a4a', '#22222c');
        }
        api.fillQuad(ctx, top, '#6272a4', '#44475a');
      })();

      // ---- Pelota en el mundo (solo si NO viaja en la punta) ----
      if (!ballOnTip && ball) {
        // Sombra en el suelo cuando esta en vuelo
        const enVuelo = phase === 'vuelo';
        if (enVuelo) {
          // Sombra: elipse proyectada en z=0
          const sombra = api.proj({ x: ball.x, y: ball.y, z: 0 });
          const alturaRel = SW.clamp(ball.z / 200, 0, 1);
          const sr = SW.clamp(BALL_R * (1 + alturaRel * 0.6), BALL_R * 0.5, BALL_R * 1.6);
          const ELEV_SIN = Math.sin(0.95);
          ctx.save();
          ctx.globalAlpha = SW.clamp(0.55 - alturaRel * 0.45, 0.05, 0.55);
          ctx.fillStyle = '#11111a';
          ctx.beginPath();
          ctx.ellipse(sombra.x, sombra.y, sr, sr * ELEV_SIN, 0, 0, SW.TAU);
          ctx.fill();
          ctx.restore();
        }
        // Pelota
        api.ball(ctx, ball, BALL_R, '#f38ba8', '#ffd6e0', !enVuelo);
      }
    },

    hud() {
      switch (phase) {
        case 'idle':
        case 'aboveSoporte':
        case 'atSoporte':
        case 'cerrando':
        case 'subiendo':      return 'cargando';
        case 'vuelo':         return 'volando';
        case 'atrapando':
        case 'volviendoArriba':
        case 'bajandoSoporte':
        case 'soltando':
        case 'retrocediendo': return 'atrapando';
        case 'fallido':       return 'fallido - reiniciando';
        default:              return '';
      }
    },
  };
});
