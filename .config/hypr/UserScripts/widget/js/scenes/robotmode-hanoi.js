// Modo HANOI del 'Brazo Robotico': resuelve las Torres de Hanoi con el brazo.
// 3 postes en fila (eje X), N discos apilados en el poste izquierdo (A).
// El brazo ejecuta la secuencia optima de movimientos de forma automatica.
// Al resolver todos en C, pausa 2.5s y reinicia.
SW.RobotModes.register('hanoi', 'Hanoi', function () {

  // ---- Geometria del escenario ----
  // Tres postes a lo largo del eje X, alineados en Y=0, z desde el suelo.
  // Se mantienen dentro del alcance del brazo (~70..150 distancia horizontal).
  const POSTE_X = [-90, 0, 90];  // x de cada poste (A=0, B=1, C=2)
  const POSTE_Y  = 0;
  const POSTE_R  = 4;            // semiancho del poste (caja delgada)
  const POSTE_H  = 90;           // altura total del poste
  const BASE_HX  = 28;           // semilongitud de la base del poste en X
  const BASE_HY  = 20;           // semianchura de la base en Y
  const BASE_HZ  = 5;            // semialtura de la base

  // ---- Dimensiones de los discos ----
  const DISCO_H     = 10;        // altura (grosor) de cada disco
  const DISCO_R_MIN = 12;        // semiancho del disco mas pequeno
  const DISCO_R_MAX = 36;        // semiancho del disco mas grande (N discos)

  // Paleta de colores por tamano de disco (indice 0 = mas grande)
  const PALETA = [
    { base: '#7a2020', hi: '#dd5555', top: '#cc3333' },
    { base: '#1a5a8a', hi: '#55aadd', top: '#2288cc' },
    { base: '#207a20', hi: '#55dd55', top: '#33bb33' },
    { base: '#7a6a00', hi: '#ddcc44', top: '#bbaa22' },
    { base: '#5a1a7a', hi: '#aa55dd', top: '#8833bb' },
  ];

  // ---- Estado del modo ----
  let nDiscos    = 3;      // leido de han_discos
  let lastN      = -1;     // para detectar cambio de control
  let postes     = [];     // postes[i] = array de indices de disco (0=mas grande), base al indice 0
  let secuencia  = [];     // [{from, to}] todos los movimientos precalculados
  let movActual  = 0;      // indice en secuencia del movimiento en curso
  let phase      = 'idle';
  let timer      = 0;
  let pauseTimer = 0;
  // disco que viaja en la punta durante el transporte
  let discoEnBrazo = null; // indice de disco (tamano), o null

  // ---- Algoritmo de Hanoi recursivo ----
  // Genera la secuencia de movimientos para mover n discos de 'from' a 'to' usando 'aux'.
  function hanoi(n, from, to, aux, out) {
    if (n === 0) return;
    hanoi(n - 1, from, aux, to, out);
    out.push({ from: from, to: to });
    hanoi(n - 1, aux, to, from, out);
  }

  // ---- Semiancho de un disco dado su indice de tamano (0=mayor) ----
  // Con N discos, el disco i tiene semiancho interpolado.
  function discoRX(idx, n) {
    // idx 0 = mas grande, idx n-1 = mas pequeno
    if (n <= 1) return DISCO_R_MAX;
    const t = idx / (n - 1); // 0=grande, 1=pequeno
    return DISCO_R_MAX + t * (DISCO_R_MIN - DISCO_R_MAX);
  }

  // ---- Posicion del centro de un disco dado su poste y nivel de apilado ----
  // nivel 0 = disco en la base (z desde el suelo: BASE_HZ*2 + DISCO_H/2)
  function posPilaDisc(pIdx, nivel) {
    return {
      x: POSTE_X[pIdx],
      y: POSTE_Y,
      z: BASE_HZ * 2 + DISCO_H * nivel + DISCO_H / 2,
    };
  }

  // ---- Punto de recogida/deposito (centro superior del disco) ----
  function puntoDisco(pIdx, nivel) {
    const p = posPilaDisc(pIdx, nivel);
    return { x: p.x, y: p.y, z: p.z + DISCO_H / 2 };
  }

  // ---- Altura de vuelo sobre un poste (por encima del disco mas alto posible) ----
  function alturaSobre(pIdx) {
    const maxNivel = nDiscos;
    const zTop = BASE_HZ * 2 + DISCO_H * maxNivel + DISCO_H + 20;
    return { x: POSTE_X[pIdx], y: POSTE_Y, z: zTop };
  }

  // ---- Reinicio completo ----
  function reset(n) {
    nDiscos      = n;
    lastN        = n;
    postes       = [[], [], []];
    // los discos se numeran 0..n-1 donde 0 es el mayor
    for (let i = n - 1; i >= 0; i--) {
      postes[0].push(i); // los mas grandes en la base (push en orden descendente -> indice 0 es el mayor en la pila real)
    }
    // Ojo: postes[p] es de abajo a arriba; postes[p][0] es el disco en la base,
    // postes[p][postes[p].length-1] es el disco superior.
    // Calculamos la secuencia desde A(0) a C(2) usando B(1).
    secuencia    = [];
    hanoi(n, 0, 2, 1, secuencia);
    movActual    = 0;
    phase        = 'idle';
    timer        = 0;
    pauseTimer   = 0;
    discoEnBrazo = null;
  }

  // ---- Calcula si se resolvio el puzzle ----
  function resuelto() {
    return postes[2].length === nDiscos;
  }

  return {
    controls: [
      { id: 'han_discos', label: 'Discos', min: 3, max: 5, step: 1, value: 3 },
    ],

    build() {
      lastN        = -1;
      postes       = [[], [], []];
      secuencia    = [];
      movActual    = 0;
      phase        = 'idle';
      timer        = 0;
      pauseTimer   = 0;
      discoEnBrazo = null;
    },

    update(dt, speed, api) {
      const n = SW.clamp(Math.round(api.params.han_discos), 3, 5);

      // Build perezoso o por cambio de control
      if (lastN < 0 || n !== lastN) {
        reset(n);
      }

      // ---- Pausa al resolver ----
      if (pauseTimer > 0) {
        pauseTimer -= dt * speed;
        api.moveArm(dt, speed);
        if (pauseTimer <= 0) reset(n);
        return;
      }

      const reached = api.moveArm(dt, speed);

      // ---- Maquina de estados ----
      switch (phase) {

        case 'idle': {
          if (movActual < secuencia.length) {
            const mov = secuencia[movActual];
            const fromPila = postes[mov.from];
            if (fromPila.length === 0) break; // estado inconsistente, no deberia ocurrir
            const nivel    = fromPila.length - 1;
            const pickup   = puntoDisco(mov.from, nivel);
            api.setGoal(alturaSobre(mov.from));
            phase = 'sobreorigen';
          } else if (resuelto()) {
            // Todos los discos en C: pausa y reinicio
            pauseTimer = 2.5;
            phase = 'paused';
          }
          break;
        }

        case 'sobreorigen': {
          if (reached) {
            const mov   = secuencia[movActual];
            const nivel = postes[mov.from].length - 1;
            api.setGoal(puntoDisco(mov.from, nivel));
            phase = 'bajandoorigen';
          }
          break;
        }

        case 'bajandoorigen': {
          if (reached) {
            api.setGrip(1);
            phase = 'cerrando';
            timer = 0;
          }
          break;
        }

        case 'cerrando': {
          timer += dt * speed;
          if (api.grip > 0.9 && timer > 0.2) {
            const mov   = secuencia[movActual];
            discoEnBrazo = postes[mov.from].pop(); // saca disco de la pila origen
            api.setGoal(alturaSobre(mov.from));
            phase = 'subiendocon';
          }
          break;
        }

        case 'subiendocon': {
          if (reached) {
            const mov = secuencia[movActual];
            api.setGoal(alturaSobre(mov.to));
            phase = 'volando';
          }
          break;
        }

        case 'volando': {
          if (reached) {
            const mov    = secuencia[movActual];
            const nivel  = postes[mov.to].length; // nivel donde se depositara (encima de la pila actual)
            api.setGoal(puntoDisco(mov.to, nivel));
            phase = 'bajandodestino';
          }
          break;
        }

        case 'bajandodestino': {
          if (reached) {
            api.setGrip(0);
            phase = 'abriendo';
            timer = 0;
          }
          break;
        }

        case 'abriendo': {
          timer += dt * speed;
          if (api.grip < 0.1 && timer > 0.2) {
            const mov = secuencia[movActual];
            postes[mov.to].push(discoEnBrazo); // coloca el disco en la pila destino
            discoEnBrazo = null;
            movActual++;
            api.setGoal(alturaSobre(mov.to));
            phase = 'retirando';
          }
          break;
        }

        case 'retirando': {
          if (reached) {
            phase = 'idle';
          }
          break;
        }

        case 'paused': {
          // La logica de pauseTimer al inicio lo gestiona
          break;
        }
      }

      // Marcar disco en punta para que el core lo muestre entre mordazas.
      // Lo hacemos aqui en update y tambien en draw para no perder ningun frame.
      const enPunta = (
        phase === 'subiendocon'    ||
        phase === 'volando'        ||
        phase === 'bajandodestino' ||
        phase === 'abriendo'       ||
        (phase === 'cerrando' && api.grip > 0.55)
      );
      if (discoEnBrazo !== null && enPunta) {
        const rx = discoRX(discoEnBrazo, nDiscos);
        const pal = PALETA[discoEnBrazo % PALETA.length];
        // Usamos kind:'box' con size=rx; el core lo dibuja entre las mordazas.
        // Tamanyo en Y se aproxima igual que en X (disco cuadrado en planta).
        api.heldPiece = {
          kind: 'box',
          size: rx,
          base: pal.base,
          hi:   pal.hi,
          topColor: pal.top,
        };
      }
    },

    draw(ctx, api) {
      const n    = nDiscos;
      const view = api.view;

      // ---- Dibujar los tres postes ----
      for (let p = 0; p < 3; p++) {
        const px = POSTE_X[p];
        const py = POSTE_Y;

        // Base del poste (caja plana y ancha)
        const bP = { x: px, y: py, z: BASE_HZ };
        const bHX = BASE_HX, bHY = BASE_HY, bHZ = BASE_HZ;
        const bc = (dx, dy, dz) => ({ x: bP.x + dx, y: bP.y + dy, z: bP.z + dz });
        const bTop = [bc(-bHX,-bHY, bHZ), bc(bHX,-bHY, bHZ), bc(bHX, bHY, bHZ), bc(-bHX, bHY, bHZ)];
        const bBot = [bc(-bHX,-bHY,-bHZ), bc(bHX,-bHY,-bHZ), bc(bHX, bHY,-bHZ), bc(-bHX, bHY,-bHZ)];
        // Paredes laterales de la base
        const bSides = [];
        for (let i = 0; i < 4; i++) {
          const k = (i + 1) % 4;
          const mx = (bTop[i].x + bTop[k].x) / 2;
          const my = (bTop[i].y + bTop[k].y) / 2;
          bSides.push({
            q: [bBot[i], bBot[k], bTop[k], bTop[i]],
            d: mx * Math.sin(view) + my * Math.cos(view),
          });
        }
        bSides.sort((a, b) => a.d - b.d);
        for (const s of bSides.slice(2)) {
          api.fillQuad(ctx, s.q, '#4a3a2a', '#5c4a34');
        }
        api.fillQuad(ctx, bTop, '#6e5235', '#7a5e3e');

        // Fuste del poste (caja delgada vertical)
        // Centro en z = BASE_HZ*2 + POSTE_H/2
        const fZ = BASE_HZ * 2 + POSTE_H / 2;
        const fP = { x: px, y: py, z: fZ };
        const fHX = POSTE_R, fHY = POSTE_R, fHZ = POSTE_H / 2;
        const fc = (dx, dy, dz) => ({ x: fP.x + dx, y: fP.y + dy, z: fP.z + dz });
        const fTop = [fc(-fHX,-fHY, fHZ), fc(fHX,-fHY, fHZ), fc(fHX, fHY, fHZ), fc(-fHX, fHY, fHZ)];
        const fBot = [fc(-fHX,-fHY,-fHZ), fc(fHX,-fHY,-fHZ), fc(fHX, fHY,-fHZ), fc(-fHX, fHY,-fHZ)];
        const fSides = [];
        for (let i = 0; i < 4; i++) {
          const k = (i + 1) % 4;
          const mx = (fTop[i].x + fTop[k].x) / 2;
          const my = (fTop[i].y + fTop[k].y) / 2;
          fSides.push({
            q: [fBot[i], fBot[k], fTop[k], fTop[i]],
            d: mx * Math.sin(view) + my * Math.cos(view),
          });
        }
        fSides.sort((a, b) => a.d - b.d);
        for (const s of fSides.slice(2)) {
          api.fillQuad(ctx, s.q, '#3a3044', '#4a4058');
        }
        api.fillQuad(ctx, fTop, '#5a4e70', '#6a5e82');
      }

      // ---- Dibujar los discos en los postes ----
      // Ordenar todos los discos visibles por profundidad para oclusion correcta.
      const discosVisibles = [];
      for (let p = 0; p < 3; p++) {
        for (let nivel = 0; nivel < postes[p].length; nivel++) {
          const idx = postes[p][nivel];
          // Si el brazo lleva este disco, no lo dibujamos en el poste.
          if (idx === discoEnBrazo && (
            phase === 'subiendocon'    ||
            phase === 'volando'        ||
            phase === 'bajandodestino' ||
            phase === 'abriendo'       ||
            (phase === 'cerrando' && api.grip > 0.55)
          )) continue;
          const pos = posPilaDisc(p, nivel);
          const rx  = discoRX(idx, n);
          const ry  = DISCO_R_MIN + (rx - DISCO_R_MIN) * 0.45; // un poco mas estrecho en Y
          discosVisibles.push({ pos: pos, rx: rx, ry: ry, idx: idx });
        }
      }
      // Ordenar por profundidad (lejanos primero)
      discosVisibles.sort((a, b) =>
        (a.pos.x * Math.sin(view) + a.pos.y * Math.cos(view)) -
        (b.pos.x * Math.sin(view) + b.pos.y * Math.cos(view))
      );

      for (const d of discosVisibles) {
        const pal  = PALETA[d.idx % PALETA.length];
        const P    = d.pos;
        const hx   = d.rx, hy = d.ry, hz = DISCO_H / 2;
        const dc   = (dx, dy, dz) => ({ x: P.x + dx, y: P.y + dy, z: P.z + dz });
        const dTop = [dc(-hx,-hy, hz), dc(hx,-hy, hz), dc(hx, hy, hz), dc(-hx, hy, hz)];
        const dBot = [dc(-hx,-hy,-hz), dc(hx,-hy,-hz), dc(hx, hy,-hz), dc(-hx, hy,-hz)];
        const dSides = [];
        for (let i = 0; i < 4; i++) {
          const k = (i + 1) % 4;
          const mx = (dTop[i].x + dTop[k].x) / 2;
          const my = (dTop[i].y + dTop[k].y) / 2;
          dSides.push({
            q: [dBot[i], dBot[k], dTop[k], dTop[i]],
            d: mx * Math.sin(view) + my * Math.cos(view),
          });
        }
        dSides.sort((a, b) => a.d - b.d);
        for (const s of dSides.slice(2)) {
          api.fillQuad(ctx, s.q, pal.base, pal.hi);
        }
        api.fillQuad(ctx, dTop, pal.top, pal.hi);
      }

      // Reforzar heldPiece en draw para que no falte un frame
      const enPunta = (
        phase === 'subiendocon'    ||
        phase === 'volando'        ||
        phase === 'bajandodestino' ||
        phase === 'abriendo'       ||
        (phase === 'cerrando' && api.grip > 0.55)
      );
      if (discoEnBrazo !== null && enPunta) {
        const rx  = discoRX(discoEnBrazo, nDiscos);
        const pal = PALETA[discoEnBrazo % PALETA.length];
        api.heldPiece = {
          kind: 'box',
          size: rx,
          base: pal.base,
          hi:   pal.hi,
          topColor: pal.top,
        };
      }
    },

    hud() {
      const total = secuencia.length;
      return 'mov ' + movActual + ' / ' + total;
    },
  };
});
