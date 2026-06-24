// Modo JOG del 'Brazo Robotico': el efector sigue al raton en tiempo real (IK interactiva).
// El raton en coordenadas de mundo 2D se mapea a un objetivo 3D alcanzable; si el raton
// sale del lienzo el brazo vuelve a una pose de reposo.
SW.RobotModes.register('jog', 'Jog', function () {

  // Pose de reposo: delante del brazo, a media altura.
  const HOME = { x: 110, y: 0, z: 90 };

  // Estado
  let currentTarget = { x: HOME.x, y: HOME.y, z: HOME.z };
  let inRest = true;

  // Calcula la distancia al hombro teniendo en cuenta que la muneca es el objetivo desplazado
  // L3 hacia arriba (pinza apunta abajo). El nucleo pone la muneca en objetivo+{z:L3}.
  function shoulderDist(p, api) {
    const wx = p.x, wy = p.y, wz = p.z + api.L3;
    return Math.hypot(wx, wy, wz - api.BASE_H);
  }

  // Devuelve el punto clampeado para que sea alcanzable.
  function clampReachable(p, api) {
    const MARGIN = 6;
    const MIN_D  = Math.abs(api.L1 - api.L2) + MARGIN;
    const MAX_D  = api.REACH - MARGIN;
    const MIN_Z  = 4;

    const z = Math.max(p.z, MIN_Z);
    const wx = p.x, wy = p.y, wz = z + api.L3;
    const d  = Math.hypot(wx, wy, wz - api.BASE_H);

    if (d < MIN_D || d > MAX_D) {
      // Proyectar sobre la esfera de radio adecuado desde el hombro.
      const target_d = SW.clamp(d, MIN_D, MAX_D);
      const scale    = target_d / d;
      const nx       = wx * scale;
      const ny       = wy * scale;
      const nwz      = (wz - api.BASE_H) * scale + api.BASE_H;
      return { x: nx, y: ny, z: Math.max(nwz - api.L3, MIN_Z) };
    }
    return { x: wx, y: wy, z: z };
  }

  return {
    controls: [
      { id: 'jog_sens', label: 'Sensibilidad', min: 50, max: 150, step: 1, value: 100 },
    ],

    build() {
      currentTarget = { x: HOME.x, y: HOME.y, z: HOME.z };
      inRest = true;
    },

    update(dt, speed, api) {
      // Pinza siempre cerrada en modo jog.
      api.setGrip(1);

      const fuera = SW.mouse.x < 0;

      if (fuera) {
        // Sin raton: volver a la pose de reposo.
        currentTarget = { x: HOME.x, y: HOME.y, z: HOME.z };
        inRest = true;
      } else {
        // Mapeo: worldMouse.x -> target.x, -worldMouse.y -> target.z (vertical de pantalla = altura)
        // La sensibilidad escala el desplazamiento desde el centro.
        const sens = (api.params.jog_sens / 100);
        const rawX = SW.worldMouse.x * sens;
        const rawZ = -SW.worldMouse.y * sens;

        // target.y fijo a 0 (profundidad central)
        const raw = { x: rawX, y: 0, z: rawZ };
        currentTarget = clampReachable(raw, api);
        inRest = false;
      }

      api.setGoal(currentTarget);
      api.moveArm(dt, speed);
    },

    draw(ctx, api) {
      // Rejilla del plano de trabajo (y=0, z=0..180, x=0..REACH)
      (function () {
        const GRID_STEP = 40;
        const X_STEPS   = 6;   // hasta ~240
        const Z_STEPS   = 5;   // hasta ~200
        ctx.save();
        ctx.globalAlpha = 0.18;
        ctx.strokeStyle = '#7a8aaa';
        ctx.lineWidth   = 0.8;

        // Lineas paralelas al eje X (z fijo)
        for (let iz = 0; iz <= Z_STEPS; iz++) {
          const z = iz * GRID_STEP;
          const p0 = api.proj({ x: 0,               y: 0, z: z });
          const p1 = api.proj({ x: X_STEPS * GRID_STEP, y: 0, z: z });
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        }
        // Lineas paralelas al eje Z (x fijo)
        for (let ix = 0; ix <= X_STEPS; ix++) {
          const x = ix * GRID_STEP;
          const p0 = api.proj({ x: x, y: 0, z: 0 });
          const p1 = api.proj({ x: x, y: 0, z: Z_STEPS * GRID_STEP });
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        }
        ctx.restore();
      })();

      // Marcador (diana/cruz) en el objetivo actual.
      (function () {
        const p = api.proj(currentTarget);
        const R = 12;
        const r = 4;

        ctx.save();
        // Circulo exterior
        ctx.strokeStyle = inRest ? '#6a7a8a' : '#e0c060';
        ctx.lineWidth   = inRest ? 1.2 : 1.8;
        ctx.globalAlpha = inRest ? 0.5 : 0.9;
        ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, SW.TAU); ctx.stroke();

        // Circulo interior
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, SW.TAU); ctx.stroke();

        // Cruz
        ctx.beginPath();
        ctx.moveTo(p.x - R - 4, p.y); ctx.lineTo(p.x + R + 4, p.y);
        ctx.moveTo(p.x, p.y - R - 4); ctx.lineTo(p.x, p.y + R + 4);
        ctx.stroke();

        // Coordenadas junto al marcador (solo cuando el raton esta dentro)
        if (!inRest) {
          ctx.globalAlpha = 0.75;
          ctx.fillStyle   = '#e0c060';
          ctx.font        = '10px monospace';
          ctx.fillText(
            'x:' + Math.round(currentTarget.x) + ' z:' + Math.round(currentTarget.z),
            p.x + R + 6, p.y + 4
          );
        }
        ctx.restore();
      })();
    },

    hud() {
      return inRest ? 'reposo' : 'sigue el raton';
    },
  };
});
