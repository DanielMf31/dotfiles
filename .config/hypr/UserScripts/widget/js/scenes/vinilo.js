// Vinilo: disco grande (la caratula LLENA el disco) ocupando la mitad IZQUIERDA
// de la pantalla, y a la DERECHA el titulo/artista, la barra de progreso, la
// letra sincronizada (karaoke, con mucho recorrido vertical) y el visualizador
// cava. Los datos los aportan dos feeders de fondo: vinyl_feed.py -> feed/now.js
// (pista + letra, ~1s) y vinyl_cava.py -> feed/cava.js (barras, ~30fps). La
// escena reinyecta ambos scripts para refrescar window.__VINYL y window.__CAVA,
// y suaviza la posicion con el reloj local.
//
// El LAYOUT es responsive: se calcula cada frame a partir del tamano visible
// (SW.W, SW.H, SW.barH, SW.zoom) para llenar la pantalla en cualquier ventana.
// Paleta: morado #7400b8 · azul #4ea8de · verde-agua #80ffdb.
SW.register('Vinilo', function () {
  // --- Estado interno ---
  let pollNow = false, pollCava = false;
  let lastNowScript = null, lastCavaScript = null;
  let spinAngle = 0;
  let tAccum = 0;                           // reloj local (cava sintetico)
  let artImg = null, artKey = null;
  let lastLineIdx = -1, lineFade = 1;

  // ------------------------------------------------------------------
  // Geometria responsive: rectangulo de mundo visible y reparto de zonas.
  // ------------------------------------------------------------------
  function geom() {
    const z = SW.zoom || 1;
    const halfW = (SW.W * 0.5) / z;                       // medio ancho visible (mundo)
    const halfH = ((SW.H - (SW.barH || 0)) * 0.5) / z;    // medio alto util (sobre la barra)
    // Disco: centrado en la mitad IZQUIERDA, tan grande como quepa.
    const discX = -halfW * 0.5;
    const discR = Math.min(halfW * 0.46, halfH * 0.96);
    // Columna DERECHA: de rx0 a rx1, centrada en xR.
    const rx0 = halfW * 0.03, rx1 = halfW * 0.98;
    const xR = (rx0 + rx1) / 2;
    return { halfW, halfH, discX, discR, rx0, rx1, xR, topY: -halfH, botY: halfH };
  }

  // ------------------------------------------------------------------
  // Pollers: reinyectan feed/*.js (ruta RELATIVA) para refrescar globals.
  // ------------------------------------------------------------------
  function injectScript(base, getPrev, setPrev) {
    if (typeof document === 'undefined') return;
    try {
      const s = document.createElement('script');
      s.src = base + '?t=' + Date.now();
      s.onload = function () {
        const p = getPrev();
        if (p && p.parentNode) p.parentNode.removeChild(p);
        setPrev(s);
      };
      s.onerror = function () { if (s.parentNode) s.parentNode.removeChild(s); };
      (document.head || document.documentElement).appendChild(s);
    } catch (e) { /* nunca lanzamos desde la escena */ }
  }
  function injectNow() { injectScript('feed/now.js', function () { return lastNowScript; }, function (s) { lastNowScript = s; }); }
  function injectCava() { injectScript('feed/cava.js', function () { return lastCavaScript; }, function (s) { lastCavaScript = s; }); }
  function startPollers() {
    if (typeof document === 'undefined') return;
    if (!pollNow) { pollNow = true; injectNow(); try { setInterval(injectNow, 700); } catch (e) { /* noop */ } }
    if (!pollCava) { pollCava = true; injectCava(); try { setInterval(injectCava, 60); } catch (e) { /* noop */ } }
  }

  // ------------------------------------------------------------------
  // Helpers de datos
  // ------------------------------------------------------------------
  function feed() { return (typeof window !== 'undefined' && window.__VINYL) ? window.__VINYL : null; }

  function effectivePos(f) {
    if (!f) return 0;
    const base = (typeof f.position === 'number') ? f.position : 0;
    if (f.status === 'Playing' && typeof f.ts === 'number') return base + (Date.now() - f.ts) / 1000;
    return base;
  }

  function currentLineIdx(lyrics, pos) {
    if (!lyrics || !lyrics.length) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.length; i++) {
      const t = lyrics[i].t;
      if (t === null || t === undefined) continue;
      if (t <= pos) idx = i; else break;
    }
    return idx;
  }

  function ensureArt(f) {
    if (typeof Image === 'undefined') return;
    if (!f || !f.art) { artImg = null; artKey = null; return; }
    const key = (f.title || '') + '|' + (f.ts || '');
    if (key === artKey) return;
    artKey = key;
    try {
      const img = new Image();
      img.onload = function () { artImg = img; };
      img.onerror = function () { artImg = null; };
      img.src = f.art + '?t=' + encodeURIComponent(key);
    } catch (e) { artImg = null; }
  }

  // Barras del cava: reales si window.__CAVA esta fresco; si no, sinteticas.
  function cavaBars(f, n) {
    const c = (typeof window !== 'undefined') ? window.__CAVA : null;
    if (c && c.bars && c.bars.length && typeof c.ts === 'number' && (Date.now() - c.ts) < 600) {
      return c.bars;
    }
    const playing = f && f.status === 'Playing';
    const amp = playing ? 1 : 0.12;
    const bars = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.sin(tAccum * 3.0 + i * 0.5) * 0.5 + 0.5;
      const b = Math.sin(tAccum * 1.7 + i * 0.9) * 0.5 + 0.5;
      const center = 1 - Math.abs(i - n / 2) / (n / 2);
      bars[i] = SW.clamp((a * 0.6 + b * 0.4) * amp * (0.4 + 0.6 * center), 0, 1);
    }
    return bars;
  }

  function truncate(ctx, text, maxW) {
    if (!text) return '';
    if (ctx.measureText(text).width <= maxW) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }

  // ------------------------------------------------------------------
  // Dibujo: disco (la caratula LLENA el disco, estilo picture-disc)
  // ------------------------------------------------------------------
  function drawDisc(ctx, g) {
    const cx = g.discX, cy = 0, r = g.discR;
    SW.glow(ctx, cx, cy, r * 1.12, 'rgba(116,0,184,0.20)', 'rgba(13,13,20,0)');
    // Cuerpo del vinilo (apenas se ve: la caratula casi lo cubre).
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, SW.TAU); ctx.fillStyle = '#0a0a0c'; ctx.fill();

    const ar = r * 0.92;   // la caratula ocupa casi todo el disco
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(spinAngle);
    ctx.beginPath(); ctx.arc(0, 0, ar, 0, SW.TAU); ctx.clip();
    if (artImg) {
      ctx.drawImage(artImg, -ar, -ar, ar * 2, ar * 2);
    } else {
      const gg = ctx.createRadialGradient(0, 0, ar * 0.1, 0, 0, ar);
      gg.addColorStop(0, '#4ea8de'); gg.addColorStop(1, '#7400b8'); ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(0, 0, ar, 0, SW.TAU); ctx.fill();
    }
    // Surcos sutiles SOBRE la caratula, para que parezca un vinilo.
    ctx.strokeStyle = 'rgba(0,0,0,0.10)'; ctx.lineWidth = Math.max(0.5, r * 0.004);
    for (let gr = ar * 0.34; gr < ar * 0.99; gr += ar * 0.05) { ctx.beginPath(); ctx.arc(0, 0, gr, 0, SW.TAU); ctx.stroke(); }
    ctx.restore();

    // Brillo/borde exterior y eje central.
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, SW.TAU); ctx.strokeStyle = 'rgba(128,255,219,0.30)'; ctx.lineWidth = Math.max(1.5, r * 0.012); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.05, 0, SW.TAU); ctx.fillStyle = '#050506'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.018, 0, SW.TAU); ctx.fillStyle = '#9a9aa6'; ctx.fill();
  }

  // ------------------------------------------------------------------
  // Dibujo: titulo + artista + barra de progreso (arriba derecha)
  // ------------------------------------------------------------------
  function drawTrackInfo(ctx, g, f) {
    const hH = g.halfH, maxW = (g.rx1 - g.rx0) * 0.97;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const title = (f && f.title) ? f.title : 'Nada sonando';
    ctx.font = 'bold ' + (hH * 0.088) + 'px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
    ctx.fillText(truncate(ctx, title, maxW), g.xR, g.topY + hH * 0.16);
    if (f && f.artist) {
      ctx.font = (hH * 0.062) + 'px system-ui, sans-serif'; ctx.fillStyle = '#b0b0c8';
      ctx.fillText(truncate(ctx, f.artist, maxW), g.xR, g.topY + hH * 0.27);
    }
    if (f && f.length > 0) {
      const pos = SW.clamp(effectivePos(f), 0, f.length);
      const frac = SW.clamp(pos / f.length, 0, 1);
      const barW = (g.rx1 - g.rx0) * 0.92, barH = Math.max(2, hH * 0.018);
      const bx = g.xR - barW / 2, by = g.topY + hH * 0.34;
      ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(bx, by, barW, barH);
      const grad = ctx.createLinearGradient(bx, 0, bx + barW, 0);
      grad.addColorStop(0, '#7400b8'); grad.addColorStop(0.5, '#4ea8de'); grad.addColorStop(1, '#80ffdb');
      ctx.fillStyle = grad; ctx.fillRect(bx, by, barW * frac, barH);
    }
  }

  // ------------------------------------------------------------------
  // Dibujo: letra karaoke (centro derecha, con mucho recorrido vertical)
  // ------------------------------------------------------------------
  function drawLyrics(ctx, g, f) {
    const show = this.params ? this.params.lyrics : 1;
    if (!show) return;
    const sizeScale = (this.params ? this.params.lyricsize : 100) / 100;
    const hH = g.halfH, maxW = (g.rx1 - g.rx0) * 0.97;
    // Banda de letra: empieza arriba (bajo el progreso) y baja hasta antes del cava.
    const yL = g.topY + hH * 0.92;     // centro vertical de la letra (cerca del medio-bajo)
    const gap = hH * 0.16 * sizeScale; // separacion amplia -> mas recorrido
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    if (!f || !f.lyrics || !f.lyrics.length) {
      return;   // sin letra en ningun canal: no mostramos nada
    }

    const pos = effectivePos(f);
    const idx = currentLineIdx(f.lyrics, pos);
    if (idx < 0) {
      // Letra sin sincronizar: bloque en cascada que aprovecha el alto.
      ctx.font = (hH * 0.052 * sizeScale) + 'px system-ui, sans-serif';
      const n = Math.min(7, f.lyrics.length);
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = 'rgba(220,220,240,' + Math.max(0.15, 0.7 - i * 0.08) + ')';
        ctx.fillText(truncate(ctx, f.lyrics[i].text, maxW), g.xR, yL + (i - 2) * gap);
      }
      return;
    }

    if (idx !== lastLineIdx) { lineFade = 0; lastLineIdx = idx; }
    // 3 lineas arriba y 3 abajo -> recorre casi todo el alto de la columna.
    for (let off = -3; off <= 3; off++) {
      const li = idx + off;
      if (li < 0 || li >= f.lyrics.length) continue;
      const line = f.lyrics[li]; if (!line.text) continue;
      const y = yL + off * gap, isCurrent = (off === 0), dist = Math.abs(off);
      const fontPx = (isCurrent ? hH * 0.080 : hH * 0.050) * sizeScale;
      ctx.font = (isCurrent ? 'bold ' : '') + fontPx + 'px system-ui, sans-serif';
      ctx.globalAlpha = isCurrent ? (0.55 + 0.45 * lineFade) : SW.clamp(0.46 - (dist - 1) * 0.12, 0.10, 0.46);
      if (isCurrent) { ctx.fillStyle = '#80ffdb'; ctx.shadowColor = 'rgba(128,255,219,0.55)'; ctx.shadowBlur = 18 * lineFade; }
      else { ctx.fillStyle = '#c8c8e0'; ctx.shadowBlur = 0; }
      ctx.fillText(truncate(ctx, line.text, maxW), g.xR, y);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------
  // Dibujo: visualizador cava (abajo derecha, todo el ancho de la columna)
  // ------------------------------------------------------------------
  function drawCava(ctx, g, f) {
    const show = this.params ? this.params.cava : 1;
    if (!show) return;
    const n = 44;
    const bars = cavaBars(f, n);
    const x0 = g.rx0, x1 = g.rx1, areaW = x1 - x0;
    const base = g.botY - g.halfH * 0.04;     // justo encima de la barra inferior
    const maxH = g.halfH * 0.22;
    const gap = areaW * 0.010;
    const bw = (areaW - gap * (n + 1)) / n;
    if (bw <= 0) return;
    const grad = ctx.createLinearGradient(0, base, 0, base - maxH);
    grad.addColorStop(0, '#7400b8'); grad.addColorStop(0.5, '#4ea8de'); grad.addColorStop(1, '#80ffdb');
    ctx.fillStyle = grad;
    for (let i = 0; i < n; i++) {
      const v = (i < bars.length) ? bars[i] : 0;
      const bh = Math.max(g.halfH * 0.006, v * maxH);
      ctx.fillRect(x0 + gap + i * (bw + gap), base - bh, bw, bh);
    }
  }

  // ------------------------------------------------------------------
  // Interfaz de la escena
  // ------------------------------------------------------------------
  return {
    controls: [
      { id: 'lyrics', label: 'Mostrar letra', min: 0, max: 1, step: 1, value: 1 },
      { id: 'lyricsize', label: 'Tamano letra', min: 60, max: 160, step: 5, value: 100 },
      { id: 'cava', label: 'Visualizador', min: 0, max: 1, step: 1, value: 1 },
    ],

    update(dt, speed) {
      startPollers();
      tAccum += dt;
      const f = feed();
      ensureArt(f);
      if (f && f.status === 'Playing') { spinAngle += dt * 1.8 * (speed || 1); if (spinAngle > SW.TAU) spinAngle -= SW.TAU; }
      if (lineFade < 1) lineFade = SW.clamp(lineFade + dt * 4, 0, 1);
    },

    draw(ctx) {
      const f = feed();
      const g = geom();
      drawDisc(ctx, g);
      drawTrackInfo(ctx, g, f);
      if (f && f.status !== 'Stopped') {
        drawLyrics.call(this, ctx, g, f);
      } else {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = (g.halfH * 0.06) + 'px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(176,176,200,0.4)';
        ctx.fillText('Nada sonando', g.xR, g.topY + g.halfH * 0.92);
      }
      drawCava.call(this, ctx, g, f);
    },
  };
});
