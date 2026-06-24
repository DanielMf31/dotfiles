// Modo SORTING del 'Brazo Robotico': cinta transportadora con conducto que genera cajas de
// color aleatorio; el brazo las recoge del punto de recogida y las apila exactamente en el
// contenedor del color correspondiente. Mas de 5 cajas en un contenedor dispara animacion de
// caida y reinicio de ese contenedor. El nucleo gestiona brazo/IK/render/pinza.
SW.RobotModes.register('sorting', 'Sorting', function () {

  // ---- Constantes geometricas ----
  const BOX_R     = 11;    // medio-lado de caja (igual que en el core)
  const BELT_Z    = 22;    // altura de la superficie de la cinta
  const BELT_Y    = -70;   // y de la cinta (lado negativo para dejar espacio a contenedores)
  const BELT_X0   = -115;  // extremo izquierdo de la cinta (boca del conducto)
  const BELT_X1   = 95;    // extremo derecho (punto de recogida aproximado)
  const BELT_HW   = 18;    // medio-ancho de la cinta en Y
  const DUCT_HW   = BELT_HW + 6;
  const QUEUE_GAP = 3;
  const QUEUE_PITCH = 2 * BOX_R + QUEUE_GAP;   // 25
  const MAX_EN_CINTA = 7;

  // Punto de recogida: extremo derecho de la cinta, sobre la superficie
  const PICK = { x: BELT_X1 - 20, y: BELT_Y, z: BELT_Z + BOX_R };

  // Paleta de hasta 4 colores (base oscura, top brillante para api.cube)
  const PALETTE = [
    { base: '#8b1a1a', hi: '#ff6b6b', top: '#e84040' },
    { base: '#1a4f8b', hi: '#6bccff', top: '#3399dd' },
    { base: '#1a7a1a', hi: '#80ee80', top: '#44cc44' },
    { base: '#8b6a10', hi: '#ffd966', top: '#ddaa33' },
  ];

  // ---- Estado global ----
  let nColores   = 0;    // se fija en update via api.params
  let contenedores = []; // [{x, y, colorIdx, piezas:[{x,y,z,colorIdx}], falling:[...]}]
  let cinta      = [];   // cajas en la cinta [{x,y,z,colorIdx}]
  let carried    = null; // {colorIdx} caja que el brazo transporta
  let beltT      = 0;    // fase animacion franjas
  let spawnTimer = 0;    // tiempo hasta proximo spawn
  let phase      = 'idle';
  let timer      = 0;
  let clasificadas = 0;

  // ---- Layout de contenedores ----
  // Fila a lo largo del eje Y en x ~80 (alcanzable: dist horiz ~80, z piezas ~0-130)
  function posicionesContenedores(n) {
    // contenedores en fila a lo largo de X, en el lado OPUESTO a la cinta (la cinta va en y negativa,
    // los contenedores en y positiva) -> no colisionan. Todos alcanzables.
    const CONT_Y = 82;
    const spacing = 50;
    const xStart = -((n - 1) * spacing) / 2;
    const out = [];
    for (let i = 0; i < n; i++) out.push({ x: xStart + i * spacing, y: CONT_Y });
    return out;
  }

  // Reconstruye los contenedores manteniendo piezas si el color sigue siendo el mismo
  function reconstruirContenedores(n) {
    const pos = posicionesContenedores(n);
    const nuevos = [];
    for (let i = 0; i < n; i++) {
      nuevos.push({ x: pos[i].x, y: pos[i].y, colorIdx: i, piezas: [], falling: [] });
    }
    contenedores = nuevos;
  }

  // ---- Apilado exacto ----
  // z del centro de la siguiente caja a depositar en el contenedor c
  function zSiguienteNivel(c) {
    return c.piezas.length * (2 * BOX_R) + BOX_R;
  }

  // Posicion de drop: misma x,y del contenedor, z exacta de la capa siguiente
  function posDropContenedor(c) {
    return { x: c.x, y: c.y, z: zSiguienteNivel(c) };
  }

  // ---- Cinta: spawn ----
  function trySpawn() {
    const enCinta = cinta.length;
    if (enCinta >= MAX_EN_CINTA) return false;
    // no solapar con la caja mas atrasada (la de menor x)
    const minX = cinta.reduce((m, b) => Math.min(m, b.x), Infinity);
    if (minX !== Infinity && minX < BELT_X0 + QUEUE_PITCH) return false;
    const ci = Math.floor(Math.random() * nColores);
    cinta.push({ x: BELT_X0, y: BELT_Y, z: BELT_Z + BOX_R, colorIdx: ci });
    return true;
  }

  // Cola sin solapamiento: empuja las cajas traseras para mantener separacion minima
  function relaxCinta() {
    // ordenar de menor x a mayor x (lideres al final)
    const q = cinta.slice().sort((a, b) => a.x - b.x);
    for (let i = q.length - 2; i >= 0; i--) {
      const front = q[i + 1], back = q[i];
      if (front.x - back.x < QUEUE_PITCH) back.x = front.x - QUEUE_PITCH;
    }
  }

  // Primera caja que ha llegado al punto de recogida
  function cajaLista() {
    let best = null;
    for (const b of cinta) {
      if (b.x >= PICK.x - 0.5) { if (!best || b.x > best.x) best = b; }
    }
    return best;
  }

  // ---- Animacion de caida ----
  // Cuando un contenedor supera CAP_MAX cajas: convierte sus piezas en particulas cayendo
  const CAP_MAX = 5;
  const GRAV    = 280;  // unidades/s^2 en z (gravedad simulada)

  function disparaCaida(c) {
    for (const p of c.piezas) {
      c.falling.push({
        x: p.x, y: p.y, z: p.z,
        vx: SW.rand(-60, 60),
        vy: SW.rand(-60, 60),
        vz: SW.rand(60, 140),   // impulso inicial hacia arriba
        colorIdx: p.colorIdx,
        gone: false,
      });
    }
    c.piezas = [];
  }

  function actualizarFalling(dt, speed) {
    for (const c of contenedores) {
      for (const f of c.falling) {
        if (f.gone) continue;
        const s = dt * speed;
        f.x  += f.vx * s;
        f.y  += f.vy * s;
        f.z  += f.vz * s;
        f.vz -= GRAV * s;
        if (f.z < -40) f.gone = true;
      }
      c.falling = c.falling.filter(f => !f.gone);
    }
  }

  // ---- Estados en que la caja viaja pegada a la punta ----
  const GRIP_LATCH = 0.55;
  function onTip() {
    return (
      phase === 'liftFeed'   ||
      phase === 'aboveDrop'  ||
      phase === 'atDrop'     ||
      phase === 'opening'    ||
      (phase === 'closing' && _grip > GRIP_LATCH)
    );
  }
  let _grip = 0; // cache del grip actual para onTip en draw

  // ---- Dibujo cinta ----
  function drawBeltSurface(ctx, api) {
    const hw = BELT_HW, cy = BELT_Y;
    const view = api.view;
    const xs = [BELT_X0, BELT_X1];

    // lateral lejano
    const farY  = Math.cos(view) > 0 ? cy - hw : cy + hw;
    const nearY = Math.cos(view) > 0 ? cy + hw : cy - hw;

    function sideQuad(y) {
      return [
        { x: xs[0], y: y, z: 0    }, { x: xs[1], y: y, z: 0    },
        { x: xs[1], y: y, z: BELT_Z }, { x: xs[0], y: y, z: BELT_Z },
      ];
    }
    api.fillQuad(ctx, sideQuad(farY),  '#2a2a34', '#1d1d24');
    // superficie
    api.fillQuad(ctx, [
      { x: xs[0], y: cy - hw, z: BELT_Z }, { x: xs[1], y: cy - hw, z: BELT_Z },
      { x: xs[1], y: cy + hw, z: BELT_Z }, { x: xs[0], y: cy + hw, z: BELT_Z },
    ], '#3a3a48', '#22222b');
    // franjas animadas
    const span = xs[1] - xs[0];
    for (let s = 0; s <= span; s += 22) {
      const xx = xs[0] + ((s + beltT) % span);
      const xe = Math.min(xx + 6, xs[1]);
      api.fillQuad(ctx, [
        { x: xx, y: cy - hw, z: BELT_Z + 0.5 }, { x: xe, y: cy - hw, z: BELT_Z + 0.5 },
        { x: xe, y: cy + hw, z: BELT_Z + 0.5 }, { x: xx, y: cy + hw, z: BELT_Z + 0.5 },
      ], 'rgba(120,124,150,0.55)', null);
    }
    api.fillQuad(ctx, sideQuad(nearY), '#33333f', '#1d1d24');
  }

  // Conducto opaco (carcasa de entrada): tapa las cajas que salen del conducto
  function drawDuct(ctx, api, cx, cy, topZ) {
    const hw = DUCT_HW, hx = 16, z1 = topZ + 2 * BOX_R + 6;
    const view = api.view;
    const c = (dx, dy, dz) => ({ x: cx + dx, y: cy + dy, z: dz });
    const corners = [[-hx,-hw],[hx,-hw],[hx,hw],[-hx,hw]].map(p => c(p[0],p[1],0));
    const tops    = corners.map(p => ({ x: p.x, y: p.y, z: z1 }));
    const sides   = [];
    for (let i = 0; i < 4; i++) {
      const k = (i+1)%4;
      const mx = (corners[i].x+corners[k].x)/2, my = (corners[i].y+corners[k].y)/2;
      sides.push({ q:[corners[i],corners[k],tops[k],tops[i]], d: mx*Math.sin(view)+my*Math.cos(view), i });
    }
    sides.sort((a,b) => a.d - b.d);
    // solo las dos caras mas lejanas (las mas cercanas quedarian tapadas por el cubo)
    for (const f of sides.slice(2)) {
      api.fillQuad(ctx, f.q, f.i%2===0?'#26262f':'#1c1c24', '#101015');
    }
    api.fillQuad(ctx, tops, '#33333f', '#1d1d24');
  }

  // Dibuja un contenedor abierto por arriba coloreado segun su paleta
  function drawContenedor(ctx, api, cont) {
    const pal  = PALETTE[cont.colorIdx];
    const hw   = BOX_R * 1.6;
    const wallH = BOX_R * 3.5;
    const wx = cont.x, wy = cont.y;
    const view = api.view;

    const base = [
      { x: wx-hw, y: wy-hw, z: 0 }, { x: wx+hw, y: wy-hw, z: 0 },
      { x: wx+hw, y: wy+hw, z: 0 }, { x: wx-hw, y: wy+hw, z: 0 },
    ];
    const pNegX = [
      { x: wx-hw, y: wy-hw, z: 0    }, { x: wx-hw, y: wy+hw, z: 0    },
      { x: wx-hw, y: wy+hw, z: wallH }, { x: wx-hw, y: wy-hw, z: wallH },
    ];
    const pPosX = [
      { x: wx+hw, y: wy-hw, z: 0    }, { x: wx+hw, y: wy+hw, z: 0    },
      { x: wx+hw, y: wy+hw, z: wallH }, { x: wx+hw, y: wy-hw, z: wallH },
    ];
    const pNegY = [
      { x: wx-hw, y: wy-hw, z: 0    }, { x: wx+hw, y: wy-hw, z: 0    },
      { x: wx+hw, y: wy-hw, z: wallH }, { x: wx-hw, y: wy-hw, z: wallH },
    ];
    const pPosY = [
      { x: wx-hw, y: wy+hw, z: 0    }, { x: wx+hw, y: wy+hw, z: 0    },
      { x: wx+hw, y: wy+hw, z: wallH }, { x: wx-hw, y: wy+hw, z: wallH },
    ];

    const paredes = [
      { q: pNegX, d: (wx-hw)*Math.sin(view) + wy*Math.cos(view) },
      { q: pPosX, d: (wx+hw)*Math.sin(view) + wy*Math.cos(view) },
      { q: pNegY, d: wx*Math.sin(view) + (wy-hw)*Math.cos(view) },
      { q: pPosY, d: wx*Math.sin(view) + (wy+hw)*Math.cos(view) },
    ].sort((a,b) => a.d - b.d);

    api.fillQuad(ctx, base, pal.base, pal.hi);
    for (const p of paredes) api.fillQuad(ctx, p.q, pal.base, pal.hi);

    // cajas apiladas dentro (exactamente alineadas)
    for (const pieza of cont.piezas) {
      api.cube(ctx, pieza, BOX_R, false, PALETTE[pieza.colorIdx].top);
    }

    // particulas cayendo (animacion de desbordamiento)
    for (const f of cont.falling) {
      api.cube(ctx, f, BOX_R, true, PALETTE[f.colorIdx].top);
    }
  }

  return {
    controls: [
      { id: 'sort_colores', label: 'Numero de colores', min: 2, max: 4, step: 1, value: 3 },
    ],

    build() {
      nColores     = 0;   // build perezoso en el primer update
      contenedores = [];
      cinta        = [];
      carried      = null;
      beltT        = 0;
      spawnTimer   = 0;
      phase        = 'idle';
      timer        = 0;
      clasificadas = 0;
      _grip        = 0;
    },

    update(dt, speed, api) {
      _grip = api.grip;
      const nc = SW.clamp(Math.round(api.params.sort_colores), 2, 4);

      // Build perezoso o por cambio de numero de colores
      if (nc !== nColores) {
        nColores = nc;
        reconstruirContenedores(nColores);
        cinta    = [];
        carried  = null;
        phase    = 'idle';
        timer    = 0;
      }

      // Avance de la cinta
      const beltSpeed = 46 * speed;
      const step = dt * beltSpeed;
      beltT += step;

      for (const b of cinta) {
        b.x = Math.min(b.x + step, PICK.x);
        b.y = BELT_Y;
        b.z = BELT_Z + BOX_R;
      }
      relaxCinta();

      // Spawn periodico de cajas
      spawnTimer -= dt * speed;
      if (spawnTimer <= 0) {
        if (trySpawn()) spawnTimer = SW.rand(1.8, 3.2);
        else            spawnTimer = 0.4;
      }

      // Actualizar particulas cayendo de todos los contenedores
      actualizarFalling(dt, speed);

      // Maquina de estados
      if (phase === 'idle') {
        const lista = cajaLista();
        if (lista) {
          // verificar que existe contenedor destino y no esta en caida
          const dest = contenedores[lista.colorIdx];
          if (dest && dest.piezas.length < CAP_MAX) {
            carried = lista;
            api.setGoal(api.above(PICK));
            phase = 'aboveFeed';
          } else if (dest && dest.piezas.length >= CAP_MAX) {
            // el contenedor esta desbordado: esperar a que caiga (no bloquear)
            // si todos los destinos disponibles estan llenos, esperar
          }
        }
      }

      const reached = api.moveArm(dt, speed);

      switch (phase) {
        case 'aboveFeed':
          if (reached) { api.setGoal(PICK); phase = 'atFeed'; }
          break;

        case 'atFeed':
          if (reached) { api.setGrip(1); phase = 'closing'; timer = 0; }
          break;

        case 'closing':
          timer += dt * speed;
          if (api.grip > 0.9 && timer > 0.22) {
            // quitar la caja de la cinta
            cinta = cinta.filter(b => b !== carried);
            api.setGoal(api.above(PICK));
            phase = 'liftFeed';
          }
          break;

        case 'liftFeed': {
          if (reached) {
            const dest = contenedores[carried.colorIdx];
            const dropPos = posDropContenedor(dest);
            api.setGoal(api.above(dropPos, 60));
            phase = 'aboveDrop';
          }
          break;
        }

        case 'aboveDrop': {
          if (reached) {
            const dest = contenedores[carried.colorIdx];
            const dropPos = posDropContenedor(dest);
            api.setGoal(dropPos);
            phase = 'atDrop';
          }
          break;
        }

        case 'atDrop':
          if (reached) { api.setGrip(0); phase = 'opening'; timer = 0; }
          break;

        case 'opening': {
          timer += dt * speed;
          if (api.grip < 0.1 && timer > 0.22) {
            const dest = contenedores[carried.colorIdx];
            const dropPos = posDropContenedor(dest);
            // depositar: posicion exactamente alineada (misma x,y del contenedor)
            dest.piezas.push({ x: dest.x, y: dest.y, z: dropPos.z, colorIdx: carried.colorIdx });
            clasificadas++;

            // comprobar si supera CAP_MAX -> animacion de caida y reinicio del contenedor
            if (dest.piezas.length > CAP_MAX) {
              disparaCaida(dest);
            }

            const liftPos = api.above({ x: dest.x, y: dest.y, z: 0 }, 60);
            api.setGoal(liftPos);
            carried = null;
            phase = 'retreat';
          }
          break;
        }

        case 'retreat':
          if (reached) { phase = 'idle'; }
          break;
      }

      // Marcar pieza en punta para que el core la dibuje entre las mordazas
      if (carried && onTip()) {
        api.heldPiece = { kind: 'box', size: BOX_R, topColor: PALETTE[carried.colorIdx].top };
      }
    },

    draw(ctx, api) {
      const view = api.view;

      // ---- Cinta transportadora ----
      drawBeltSurface(ctx, api);

      // Cajas en la cinta (no la que lleva el brazo)
      const cintas = cinta
        .filter(b => !(b === carried && onTip()))
        .slice()
        .sort((a, b) => (a.x*Math.sin(view)+a.y*Math.cos(view)) - (b.x*Math.sin(view)+b.y*Math.cos(view)));
      for (const b of cintas) {
        api.cube(ctx, b, BOX_R, true, PALETTE[b.colorIdx].top);
      }

      // Conducto opaco sobre la boca de entrada de la cinta
      drawDuct(ctx, api, BELT_X0, BELT_Y, BELT_Z);

      // ---- Contenedores (orden profundidad: lejanos primero) ----
      const contOrdenados = contenedores.slice().sort(
        (a, b) => (a.x*Math.sin(view)+a.y*Math.cos(view)) - (b.x*Math.sin(view)+b.y*Math.cos(view))
      );
      for (const c of contOrdenados) drawContenedor(ctx, api, c);

      // Pieza en punta (refuerzo draw, por si el frame de update no se ejecuto primero)
      if (carried && onTip()) {
        api.heldPiece = { kind: 'box', size: BOX_R, topColor: PALETTE[carried.colorIdx].top };
      }
    },

    hud() { return 'clasificadas: ' + clasificadas; },
  };
});
