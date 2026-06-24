// Entrada: lienzo a ventana completa; escena ENTERA (contain-fit) centrada sobre la barra
// fija. Bucle BLINDADO (una escena que falle no tumba al resto). Escenas CACHEADAS (al
// cambiar se conserva el estado). Controles: selector de escena + Velocidad (universal) +
// Reset + Opciones (popover con los controles propios de cada escena, de su manifiesto
// scene.controls; main muta scene.params[id]). Arrastre: si la escena define tryGrab(wx,wy)
// y lo acepta, el raton la manipula a ella en vez de mover la camara.
(function () {
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const barEl = document.getElementById('bar');
  const optsEl = document.getElementById('opts');
  let speed = 1.0, scene = null, currentName = null;
  const instances = {};
  const cam = { x: 0, y: 0, fit: 1, user: 1 };
  SW.barH = 0;

  function resize() {
    cv.width = window.innerWidth; cv.height = window.innerHeight;
    SW.W = cv.width; SW.H = cv.height;
    SW.barH = barEl.offsetHeight || 0;
    cam.fit = Math.min(SW.W, SW.H - SW.barH) * 0.46 / SW.WORLD;
  }
  function centerX() { return SW.W / 2 + cam.x; }
  function centerY() { return (SW.H - SW.barH) / 2 + cam.y; }
  function worldAt(sx, sy) { return { x: (sx - centerX()) / SW.zoom, y: (sy - centerY()) / SW.zoom }; }

  new ResizeObserver(resize).observe(cv);
  window.addEventListener('resize', resize);

  let dragging = false, grabbing = false, lx = 0, ly = 0;
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', (e) => {
    SW.mouse.x = e.clientX; SW.mouse.y = e.clientY;
    const w = worldAt(e.clientX, e.clientY);
    if (scene && scene.tryGrab && scene.tryGrab(w.x, w.y)) { grabbing = true; cv.style.cursor = 'grabbing'; return; }
    dragging = true; lx = e.clientX; ly = e.clientY; cv.style.cursor = 'grabbing';
  });
  function endDrag() { if (grabbing && scene && scene.release) scene.release(); grabbing = false; dragging = false; cv.style.cursor = 'grab'; }
  window.addEventListener('mouseup', endDrag);
  cv.addEventListener('mousemove', (e) => {
    SW.mouse.x = e.clientX; SW.mouse.y = e.clientY;
    if (dragging) { cam.x += e.clientX - lx; cam.y += e.clientY - ly; lx = e.clientX; ly = e.clientY; }
  });
  cv.addEventListener('mouseleave', () => { if (grabbing && scene && scene.release) scene.release(); grabbing = false; SW.mouse.x = -1; SW.mouse.y = -1; });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); cam.user = SW.clamp(cam.user * (e.deltaY < 0 ? 1.12 : 1 / 1.12), 0.3, 7); }, { passive: false });
  cv.addEventListener('dblclick', () => { cam.x = 0; cam.y = 0; cam.user = 1; });

  // popover de Opciones: construye los sliders del manifiesto de la escena activa
  const optsBtn = document.getElementById('optsBtn');
  function renderOpts() {
    optsEl.innerHTML = '';
    const ctrls = (scene && scene.controls) || [];
    optsBtn.disabled = ctrls.length === 0;
    if (ctrls.length === 0) { optsEl.classList.remove('show'); return; }
    scene.params = scene.params || {};
    for (const c of ctrls) {
      if (scene.params[c.id] === undefined) scene.params[c.id] = c.value;
      const wrap = document.createElement('div'); wrap.className = 'opt';
      const row = document.createElement('div'); row.className = 'row';
      const lab = document.createElement('span'); lab.textContent = c.label;
      const val = document.createElement('span'); val.className = 'val'; val.textContent = scene.params[c.id];
      row.appendChild(lab); row.appendChild(val);
      const inp = document.createElement('input'); inp.type = 'range';
      inp.min = c.min; inp.max = c.max; inp.step = c.step || 1; inp.value = scene.params[c.id];
      inp.addEventListener('input', () => { scene.params[c.id] = parseFloat(inp.value); val.textContent = inp.value; });
      wrap.appendChild(row); wrap.appendChild(inp); optsEl.appendChild(wrap);
    }
  }
  optsBtn.addEventListener('click', () => {
    optsEl.classList.toggle('show');
    if (optsEl.classList.contains('show')) optsEl.style.bottom = (SW.barH + 8) + 'px';
  });

  function setScene(name) {
    cam.x = 0; cam.y = 0; cam.user = 1; resize();
    if (!(name in instances)) {
      try { instances[name] = SW.scenes[name](); } catch (e) { console.error('error creando escena', name, e); instances[name] = null; }
    }
    scene = instances[name]; currentName = name;
    sel.value = name;
    updateSubSel();
    renderOpts();
  }

  // selector de escenas (desplegable: escala a muchas escenas)
  const sel = document.getElementById('sceneSel');
  for (const name of SW.order) { const o = document.createElement('option'); o.value = name; o.textContent = name; sel.appendChild(o); }
  sel.addEventListener('change', () => setScene(sel.value));

  // selector de MODO (sub-escena): solo visible si la escena expone subScenes (p.ej. el brazo)
  const subSel = document.getElementById('subSel');
  subSel.addEventListener('change', () => { if (scene && scene.setSubScene) scene.setSubScene(subSel.value); });
  function updateSubSel() {
    if (scene && scene.subScenes && scene.subScenes.length) {
      subSel.innerHTML = '';
      for (const s of scene.subScenes) { const o = document.createElement('option'); o.value = s.id; o.textContent = s.label; subSel.appendChild(o); }
      subSel.value = scene.subScene;
      subSel.style.display = '';
    } else { subSel.style.display = 'none'; }
  }

  const sp = document.getElementById('speed'), sv = document.getElementById('sv');
  sp.addEventListener('input', () => { speed = sp.value / 100; sv.textContent = 'x' + speed.toFixed(1); });

  document.getElementById('reset').addEventListener('click', () => {
    if (!currentName) return;
    try { instances[currentName] = SW.scenes[currentName](); } catch (e) { console.error('error reset', e); }
    scene = instances[currentName]; updateSubSel(); renderOpts();
  });

  resize();
  const fromHash = decodeURIComponent(location.hash.slice(1));
  setScene(SW.scenes[fromHash] ? fromHash : SW.order[0]);

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    SW.zoom = cam.fit * cam.user;
    SW.worldMouse.x = (SW.mouse.x - centerX()) / SW.zoom;
    SW.worldMouse.y = (SW.mouse.y - centerY()) / SW.zoom;
    ctx.clearRect(0, 0, SW.W, SW.H);
    if (scene) {
      try { scene.update(dt, speed); } catch (e) { console.error('error update', e); }
      ctx.save();
      ctx.translate(centerX(), centerY());
      ctx.scale(SW.zoom, SW.zoom);
      try { scene.draw(ctx); } catch (e) { console.error('error draw', e); }
      ctx.restore();
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
