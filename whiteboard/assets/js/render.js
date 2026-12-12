/* Glide whiteboard — layered renderer.
 *
 *  #bg   paper template + page shadow. Redrawn only on view/paper change.
 *  #ink  committed items (vector). New strokes are appended incrementally; full
 *        redraws only on undo/erase/view change. Transparent, so the eraser can
 *        never touch the paper.
 *  #live the stroke being drawn, shape previews, lasso, selection, eraser cursor,
 *        laser pointer. Cleared every frame; uses a low-latency (desynchronized)
 *        context where the browser supports it.
 *
 * All work happens inside one requestAnimationFrame callback; pointer handlers only
 * mark layers dirty, so nothing re-renders more than once per display frame. */
(function (G) {
  'use strict';
  const geom = () => G.geom;

  const R = {
    view: { zoom: 1, x: 0, y: 0 },
    cssW: 0, cssH: 0, dpr: 1,
    hidden: new Set(),       // items temporarily hidden (stroke eraser in progress)
    drag: null,              // {ids:Set, a,d,e,f} live transform for selection moves
    live: { item: null, tail: null, lasso: null, selection: null, cursor: null, erase: null, laser: [] },
    insets: { top: 72, left: 84, right: 24, bottom: 80 },
  };
  let bg, ink, live, bctx, ictx, lctx, stage, raf = 0;
  const dirty = { bg: false, ink: false, live: false };
  let scratch, sctx;

  R.init = function (stageEl) {
    stage = stageEl;
    bg = stage.querySelector('#bg'); ink = stage.querySelector('#ink'); live = stage.querySelector('#live');
    bctx = bg.getContext('2d', { alpha: false });
    ictx = ink.getContext('2d');
    let l = null;
    try { l = live.getContext('2d', { desynchronized: true }); } catch (e) { l = null; }
    lctx = l || live.getContext('2d');
    scratch = document.createElement('canvas'); sctx = scratch.getContext('2d');
    new ResizeObserver(() => R.resize()).observe(stage);
    // Device-pixel-ratio changes (moving between monitors, browser zoom).
    const watchDpr = () => {
      const mq = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      const fn = () => { R.resize(); watchDpr(); };
      if (mq.addEventListener) mq.addEventListener('change', fn, { once: true });
    };
    watchDpr();
    R.resize();
  };

  R.stageRect = { left: 0, top: 0 };
  R.resize = function () {
    const r = stage.getBoundingClientRect();
    R.stageRect = r;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const first = !R.cssW;
    const oldCenter = first ? null : R.toPage(R.cssW / 2, R.cssH / 2);
    R.cssW = r.width; R.cssH = r.height; R.dpr = dpr;
    [bg, ink, live].forEach((c) => { c.width = Math.max(1, Math.round(r.width * dpr)); c.height = Math.max(1, Math.round(r.height * dpr)); });
    if (first || !R._userView) R.fit('page', true);
    else { // keep the same page point in the centre — drawings never move or get lost
      R.view.x = R.cssW / 2 - oldCenter[0] * R.view.zoom;
      R.view.y = R.cssH / 2 - oldCenter[1] * R.view.zoom;
      R.clampView();
    }
    R.invalidate('all');
  };

  /* ------------------------------------------------------------- view */
  R.pageSize = () => G.paper.pageSize(G.model.page().paper);
  R.toPage = (sx, sy) => [(sx - R.view.x) / R.view.zoom, (sy - R.view.y) / R.view.zoom];
  R.toScreen = (px, py) => [px * R.view.zoom + R.view.x, py * R.view.zoom + R.view.y];
  R.MIN_ZOOM = 0.15; R.MAX_ZOOM = 8;

  R.clampView = function () {
    const { w, h } = R.pageSize(), z = R.view.zoom, keep = 120;
    R.view.x = G.clamp(R.view.x, keep - w * z, R.cssW - keep);
    R.view.y = G.clamp(R.view.y, keep - h * z, R.cssH - keep);
  };
  R.setView = function (zoom, x, y, user = true) {
    R.view.zoom = G.clamp(zoom, R.MIN_ZOOM, R.MAX_ZOOM);
    R.view.x = x; R.view.y = y;
    if (user) R._userView = true;
    R.clampView();
    R.invalidate('all');
    G.emit('view');
  };
  R.zoomAt = function (factor, sx, sy) {
    const z = G.clamp(R.view.zoom * factor, R.MIN_ZOOM, R.MAX_ZOOM);
    const [px, py] = R.toPage(sx, sy);
    R.setView(z, sx - px * z, sy - py * z);
  };
  R.panBy = (dx, dy) => R.setView(R.view.zoom, R.view.x + dx, R.view.y + dy);
  R.fit = function (mode, auto) {
    const { w, h } = R.pageSize(), ins = document.body.classList.contains('present') ? { top: 16, left: 16, right: 16, bottom: 16 } : R.insets;
    const aw = Math.max(100, R.cssW - ins.left - ins.right), ah = Math.max(100, R.cssH - ins.top - ins.bottom);
    let z = mode === 'width' ? aw / w : mode === '100' ? 1 : Math.min(aw / w, ah / h);
    z = G.clamp(z, R.MIN_ZOOM, R.MAX_ZOOM);
    const x = ins.left + (aw - w * z) / 2;
    const y = mode === 'width' ? ins.top : ins.top + Math.max(0, (ah - h * z) / 2);
    R.view.zoom = z; R.view.x = x; R.view.y = y;
    R._userView = !auto && mode !== 'page' ? true : false;
    R.clampView();
    R.invalidate('all');
    G.emit('view');
  };

  /* ------------------------------------------------------- scheduling */
  R.invalidate = function (what) {
    if (what === 'all') { dirty.bg = dirty.ink = dirty.live = true; }
    else dirty[what] = true;
    if (!raf) raf = requestAnimationFrame(frame);
  };
  function frame() {
    raf = 0;
    if (dirty.bg) drawBg();
    if (dirty.ink) drawInk();
    if (dirty.live) drawLive();
    dirty.bg = dirty.ink = dirty.live = false;
    if (R.live.laser.length) R.invalidate('live');
  }
  R.flush = () => { if (raf) { cancelAnimationFrame(raf); frame(); } };

  function setPageTransform(ctx) {
    const z = R.view.zoom * R.dpr;
    ctx.setTransform(z, 0, 0, z, R.view.x * R.dpr, R.view.y * R.dpr);
  }
  function visibleRect() {
    const [x0, y0] = R.toPage(0, 0), [x1, y1] = R.toPage(R.cssW, R.cssH);
    return { x0, y0, x1, y1 };
  }

  /* ---------------------------------------------------------- paper */
  function drawBg() {
    const page = G.model.page(), { w, h } = G.paper.pageSize(page.paper);
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.fillStyle = getComputedStyle(stage).getPropertyValue('--desk').trim() || '#e8eaf0';
    bctx.fillRect(0, 0, bg.width, bg.height);
    setPageTransform(bctx);
    // soft page shadow
    bctx.save();
    bctx.shadowColor = 'rgba(28,32,48,.16)';
    bctx.shadowBlur = 22 * R.dpr; bctx.shadowOffsetY = 6 * R.dpr;
    bctx.fillStyle = page.paper.bg; bctx.fillRect(0, 0, w, h);
    bctx.restore();
    // hairlines stay >= ~0.8 screen px when zoomed out
    G.paper.draw(bctx, page.paper, w, h, visibleRect(), Math.max(1, 0.8 / R.view.zoom));
  }

  /* ------------------------------------------------------------ items */
  /** Draw an item with the ctx's current transform. */
  function drawRaw(ctx, it, noComposite) {
    ctx.save();
    if (!noComposite && it.tool === 'highlighter') ctx.globalCompositeOperation = 'multiply';
    if (it.type === 'stroke') {
      const g = geom().strokeGeometry(it);
      ctx.globalAlpha = it.op == null ? 1 : it.op;
      if (g.mode === 'fill') { ctx.fillStyle = it.color; ctx.fill(g.path); }
      else {
        ctx.strokeStyle = it.color; ctx.lineWidth = it.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.stroke(g.path);
      }
    } else if (it.type === 'shape') {
      const g = geom().shapeGeometry(it);
      ctx.globalAlpha = it.op == null ? 1 : it.op;
      ctx.lineWidth = it.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = it.color; ctx.fillStyle = it.color;
      if (it.fill && g.closed) { ctx.save(); ctx.globalAlpha *= 0.2; ctx.fill(g.path); ctx.restore(); }
      ctx.stroke(g.path);
      if (g.head) { ctx.fill(g.head); ctx.stroke(g.head); }
    } else if (it.type === 'text') {
      const L = geom().textLayout(it);
      ctx.font = geom().textFont(it); ctx.fillStyle = it.color; ctx.textBaseline = 'top';
      L.lines.forEach((line, i) => ctx.fillText(line, it.x, it.y + i * L.lh + it.size * 0.1));
    }
    ctx.restore();
  }

  /** Items with pixel-eraser masks: render to scratch, cut masks, composite. */
  function drawMasked(ctx, it) {
    const m = ctx.getTransform(), b = geom().inflate(geom().bbox(it), 2);
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    const X0 = Math.max(0, Math.floor(Math.min(b.x0 * m.a + m.e, b.x1 * m.a + m.e)));
    const Y0 = Math.max(0, Math.floor(Math.min(b.y0 * m.d + m.f, b.y1 * m.d + m.f)));
    const X1 = Math.min(cw, Math.ceil(Math.max(b.x0 * m.a + m.e, b.x1 * m.a + m.e)));
    const Y1 = Math.min(ch, Math.ceil(Math.max(b.y0 * m.d + m.f, b.y1 * m.d + m.f)));
    const w = X1 - X0, h = Y1 - Y0;
    if (w <= 0 || h <= 0) return;
    if (scratch.width < w || scratch.height < h) {
      scratch.width = Math.max(scratch.width, w); scratch.height = Math.max(scratch.height, h);
    }
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalCompositeOperation = 'source-over';
    sctx.clearRect(0, 0, w, h);
    sctx.setTransform(m.a, m.b, m.c, m.d, m.e - X0, m.f - Y0);
    drawRaw(sctx, it, true);
    sctx.globalCompositeOperation = 'destination-out';
    sctx.globalAlpha = 1;
    sctx.lineCap = 'round'; sctx.lineJoin = 'round';
    sctx.fillStyle = sctx.strokeStyle = '#000';
    it.masks.forEach((mk) => {
      const p = geom().maskPath(mk);
      if (mk.pts.length === 2) sctx.fill(p); else { sctx.lineWidth = mk.w; sctx.stroke(p); }
    });
    sctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = it.tool === 'highlighter' ? 'multiply' : 'source-over';
    ctx.drawImage(scratch, 0, 0, w, h, X0, Y0, w, h);
    ctx.restore();
  }

  R.drawItem = function (ctx, it) {
    if (it.masks && it.masks.length) drawMasked(ctx, it); else drawRaw(ctx, it);
  };

  function clipPage(ctx) {
    const { w, h } = R.pageSize();
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  }

  function drawInk() {
    const page = G.model.page();
    ictx.setTransform(1, 0, 0, 1, 0, 0);
    ictx.clearRect(0, 0, ink.width, ink.height);
    ictx.save();
    setPageTransform(ictx);
    clipPage(ictx);
    const vis = geom().inflate(visibleRect(), 20), drag = R.drag;
    const base = ictx.getTransform();
    for (const it of page.items) {
      if (R.hidden.has(it.id)) continue;
      if (drag && drag.ids.has(it.id)) {
        ictx.setTransform(base.multiply(new DOMMatrix([drag.a, 0, 0, drag.d, drag.e, drag.f])));
        R.drawItem(ictx, it);
        ictx.setTransform(base);
        continue;
      }
      if (!geom().boxesOverlap(geom().bbox(it), vis)) continue;
      R.drawItem(ictx, it);
    }
    // A pixel-erase drag in progress is shown by cutting the ink layer directly.
    if (R.live.erase) cutErase(ictx, R.live.erase.pts, R.live.erase.w);
    ictx.restore();
  }

  function cutErase(ctx, pts, w) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = w; ctx.strokeStyle = ctx.fillStyle = '#000';
    ctx.beginPath();
    if (pts.length === 2) { ctx.arc(pts[0], pts[1], w / 2, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.stroke(); }
    ctx.restore();
  }

  /** Incrementally draw a newly committed item on top of the ink layer. */
  R.appendItem = function (it) {
    if (dirty.ink) return; // full redraw already queued
    ictx.save(); setPageTransform(ictx); clipPage(ictx); R.drawItem(ictx, it); ictx.restore();
  };
  /** Live pixel-erase: cut the newest eraser segment out of the ink layer. */
  R.eraseSegment = function (pts, w) {
    ictx.save(); setPageTransform(ictx); clipPage(ictx); cutErase(ictx, pts, w); ictx.restore();
  };

  /* ------------------------------------------------------------- live */
  function drawLive() {
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, live.width, live.height);
    const L = R.live;
    lctx.save();
    setPageTransform(lctx);
    if (L.item) {
      clipPage(lctx);
      let it = L.item;
      if (L.tail && L.tail.length && it.type === 'stroke') {
        it = Object.assign({}, it, { pts: it.pts.concat(L.tail) });
        delete it._geo; delete it._s;
      }
      drawRaw(lctx, it);
    }
    if (L.laser.length) drawLaser();
    lctx.restore();
    lctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    if (L.lasso && L.lasso.length > 2) {
      lctx.beginPath();
      for (let i = 0; i < L.lasso.length; i += 2) { const [sx, sy] = R.toScreen(L.lasso[i], L.lasso[i + 1]); i ? lctx.lineTo(sx, sy) : lctx.moveTo(sx, sy); }
      lctx.closePath();
      lctx.fillStyle = 'rgba(99,88,232,.07)'; lctx.fill();
      lctx.setLineDash([5, 4]); lctx.lineWidth = 1.4; lctx.strokeStyle = '#6358e8'; lctx.stroke(); lctx.setLineDash([]);
    }
    if (L.selection) drawSelection(L.selection);
    if (L.cursor && L.cursor.kind === 'laser') {
      const c = L.cursor;
      lctx.beginPath(); lctx.arc(c.x, c.y, 6, 0, Math.PI * 2);
      lctx.fillStyle = c.color || '#ef4444'; lctx.shadowColor = c.color || '#ef4444'; lctx.shadowBlur = 14; lctx.fill();
      lctx.shadowBlur = 0;
    } else if (L.cursor) {
      const c = L.cursor;
      lctx.beginPath(); lctx.arc(c.x, c.y, Math.max(2, c.r), 0, Math.PI * 2);
      lctx.fillStyle = c.kind === 'eraser' ? 'rgba(255,255,255,.35)' : 'rgba(99,88,232,.12)'; lctx.fill();
      lctx.lineWidth = 1.5; lctx.strokeStyle = 'rgba(40,44,60,.75)'; lctx.stroke();
      lctx.beginPath(); lctx.arc(c.x, c.y, Math.max(2, c.r) + 1.5, 0, Math.PI * 2);
      lctx.lineWidth = 1; lctx.strokeStyle = 'rgba(255,255,255,.85)'; lctx.stroke();
    }
  }

  function drawLaser() {
    const now = G.now(), FADE = 900, L = R.live;
    L.laser = L.laser.filter((p) => now - p.t < FADE);
    if (!L.laser.length) return;
    lctx.lineCap = 'round'; lctx.lineJoin = 'round';
    const z = R.view.zoom;
    for (let i = 1; i < L.laser.length; i++) {
      const a = L.laser[i - 1], b = L.laser[i];
      if (b.brk) continue;
      const k = 1 - (now - b.t) / FADE;
      lctx.strokeStyle = G.rgba(L.laserColor || '#ef4444', 0.25 * k); lctx.lineWidth = 14 / z;
      lctx.beginPath(); lctx.moveTo(a.x, a.y); lctx.lineTo(b.x, b.y); lctx.stroke();
      lctx.strokeStyle = G.rgba(L.laserColor || '#ef4444', 0.95 * k); lctx.lineWidth = 4 / z;
      lctx.stroke();
    }
    const h = L.laser[L.laser.length - 1];
    if (now - h.t < 120 && !h.up) {
      lctx.beginPath(); lctx.arc(h.x, h.y, 7 / z, 0, Math.PI * 2);
      lctx.fillStyle = L.laserColor || '#ef4444'; lctx.shadowColor = L.laserColor || '#ef4444'; lctx.shadowBlur = 16 * R.dpr; lctx.fill();
      lctx.shadowBlur = 0;
    }
  }

  function drawSelection(sel) {
    const b = sel.box;
    const [x0, y0] = R.toScreen(b.x0, b.y0), [x1, y1] = R.toScreen(b.x1, b.y1);
    lctx.setLineDash([6, 4]); lctx.lineWidth = 1.5; lctx.strokeStyle = '#6358e8';
    lctx.strokeRect(x0 - 6, y0 - 6, x1 - x0 + 12, y1 - y0 + 12); lctx.setLineDash([]);
    R.selectionHandles(b).forEach((h) => {
      lctx.beginPath(); lctx.arc(h.x, h.y, 7, 0, Math.PI * 2);
      lctx.fillStyle = '#fff'; lctx.fill(); lctx.lineWidth = 2; lctx.strokeStyle = '#6358e8'; lctx.stroke();
    });
  }
  /** Screen-space corner handles for a page-space box. */
  R.selectionHandles = function (b) {
    const [x0, y0] = R.toScreen(b.x0, b.y0), [x1, y1] = R.toScreen(b.x1, b.y1);
    return [
      { id: 'nw', x: x0 - 6, y: y0 - 6, ox: b.x1, oy: b.y1 }, { id: 'ne', x: x1 + 6, y: y0 - 6, ox: b.x0, oy: b.y1 },
      { id: 'sw', x: x0 - 6, y: y1 + 6, ox: b.x1, oy: b.y0 }, { id: 'se', x: x1 + 6, y: y1 + 6, ox: b.x0, oy: b.y0 },
    ];
  };

  /* ------------------------------------------------------ offscreen */
  /** Render a full page (paper + ink) at `scale` device px per page unit. */
  R.renderPage = function (page, scale, opts = {}) {
    const { w, h } = G.paper.pageSize(page.paper);
    const W = Math.max(1, Math.round(w * scale)), H = Math.max(1, Math.round(h * scale));
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const o = out.getContext('2d');
    o.setTransform(scale, 0, 0, scale, 0, 0);
    if (!opts.noPaper) G.paper.draw(o, page.paper, w, h, null, Math.max(1, 0.8 / scale));
    const inkC = document.createElement('canvas'); inkC.width = W; inkC.height = H;
    const ic = inkC.getContext('2d');
    ic.setTransform(scale, 0, 0, scale, 0, 0);
    page.items.forEach((it) => R.drawItem(ic, it));
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.drawImage(inkC, 0, 0);
    return out;
  };

  G.render = R;
})(window.G);
