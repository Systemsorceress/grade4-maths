/* Glide whiteboard — tool behaviours.
 * Each tool gets screen-space points {sx,sy,p,t,type} from the input router and
 * converts them to page units. Tools never render directly; they update the model
 * (through history commands) or the renderer's live layer and mark it dirty. */
(function (G) {
  'use strict';
  const R = () => G.render;
  const round = (v) => Math.round(v * 100) / 100;
  const page = () => G.model.page();
  const cfg = (n) => G.settings.tools[n];

  function addOp(item) {
    const pg = page();
    return G.history.run({ t: 'add', pageId: pg.id, items: [{ item, index: pg.items.length }] }, { quiet: true });
  }

  /* ------------------------------------------------------------ freehand */
  function freehand(name) {
    let item = null, filter = null, ps = null, last = null, lastRaw = null, minStep = 0.75;
    function push(sx, sy, p, force) {
      const [x, y] = R().toPage(sx, sy);
      const n = item.pts.length;
      if (!force && n && last && Math.hypot(sx - last[0], sy - last[1]) < minStep) return;
      if (n && force && last && Math.hypot(sx - last[0], sy - last[1]) < 0.2) return;
      item.pts.push(round(x), round(y), Math.round(p * 1000) / 1000);
      last = [sx, sy];
      delete item._geo; delete item._s;
    }
    function pressure(pt) {
      let p;
      if (pt.type === 'pen') p = pt.p;
      else if (name === 'brush' && lastRaw) {
        // Simulated pressure for mouse/touch: faster movement → thinner brush.
        const dt = Math.max(0.004, pt.t - lastRaw.t);
        const v = Math.hypot(pt.sx - lastRaw.sx, pt.sy - lastRaw.sy) / dt;
        p = G.clamp(0.72 - v / 4200, 0.3, 0.72);
      } else p = 0.5;
      ps = ps == null ? p : ps + (p - ps) * (pt.type === 'pen' ? 0.5 : 0.18);
      return ps;
    }
    function feed(pt, force) {
      const p = pressure(pt);
      let sx = pt.sx, sy = pt.sy;
      if (filter) [sx, sy] = filter.filter(sx, sy, pt.t);
      push(sx, sy, p, force);
      lastRaw = pt;
    }
    return {
      cursor: 'pen',
      down(pt) {
        const c = cfg(name);
        filter = G.geom.makeFilter(pt.type, G.settings.smoothing * (name === 'highlighter' ? 1.15 : 1));
        ps = null; last = null; lastRaw = null;
        const pr = name === 'brush' || name === 'pencil' || (name === 'pen' && G.settings.penPressure && pt.type === 'pen');
        item = { id: G.uid(), type: 'stroke', tool: name, color: c.color, w: c.w, op: c.op == null ? 1 : c.op, pr, pts: [], masks: [] };
        feed(pt, true);
        R().live.item = item; R().live.tail = null;
        R().invalidate('live');
      },
      move(pt) { feed(pt); R().live.tail = null; R().invalidate('live'); },
      predict(pts) {
        if (!item || !pts.length) return;
        const tail = [];
        pts.slice(0, 2).forEach((p) => { const [x, y] = R().toPage(p.sx, p.sy); tail.push(x, y, ps == null ? 0.5 : ps); });
        R().live.tail = tail;
      },
      up(pt) {
        if (!item) return null;
        if (pt && filter && lastRaw) {
          // Let the filter settle on the real lift-off point so the stroke ends exactly under the pen
          for (let k = 1; k <= 4; k++) { const [sx, sy] = filter.filter(pt.sx, pt.sy, lastRaw.t + k * 0.008); push(sx, sy, ps == null ? 0.5 : ps, false); }
          push(pt.sx, pt.sy, ps == null ? 0.5 : ps, true);
        } else if (pt) feed(pt, true);
        const it = item; item = null;
        R().live.item = null; R().live.tail = null;
        R().invalidate('live');
        if (!it.pts.length) return null;
        const op = addOp(it);
        R().appendItem(it);
        return op;
      },
      cancel() { item = null; R().live.item = null; R().live.tail = null; R().invalidate('live'); },
    };
  }

  /* -------------------------------------------------------------- shapes */
  function shapeTool(fixedKind) {
    let item = null, start = null;
    const settingsKey = fixedKind || 'shape';
    return {
      cursor: 'cross',
      down(pt) {
        const c = cfg(settingsKey);
        const [x, y] = R().toPage(pt.sx, pt.sy);
        start = pt;
        item = { id: G.uid(), type: 'shape', kind: fixedKind || c.kind, x1: round(x), y1: round(y), x2: round(x), y2: round(y), color: c.color, w: c.w, op: c.op == null ? 1 : c.op, fill: !!c.fill && !fixedKind, masks: [] };
        R().live.item = item; R().invalidate('live');
      },
      move(pt, e) {
        if (!item) return;
        let [x, y] = R().toPage(pt.sx, pt.sy);
        if (e && e.shiftKey) {
          const dx = x - item.x1, dy = y - item.y1;
          if (item.kind === 'line' || item.kind === 'arrow') {
            const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12), d = Math.hypot(dx, dy);
            x = item.x1 + d * Math.cos(a); y = item.y1 + d * Math.sin(a);
          } else { const s = Math.max(Math.abs(dx), Math.abs(dy)); x = item.x1 + Math.sign(dx || 1) * s; y = item.y1 + Math.sign(dy || 1) * s; }
        }
        item.x2 = round(x); item.y2 = round(y); delete item._geo;
        R().invalidate('live');
      },
      up(pt, e) {
        if (!item) return null;
        if (pt) this.move(pt, e);
        const it = item; item = null;
        R().live.item = null; R().invalidate('live');
        if (!pt || Math.hypot(pt.sx - start.sx, pt.sy - start.sy) < 4) return null;
        G.geom.invalidate(it);
        const op = addOp(it); R().appendItem(it);
        return op;
      },
      cancel() { item = null; R().live.item = null; R().invalidate('live'); },
    };
  }

  /* ---------------------------------------------------------------- text */
  const textTool = {
    cursor: 'text',
    down(pt) { this.start = pt; },
    move() {},
    up(pt) {
      if (!pt) return null;
      const [x, y] = R().toPage(pt.sx, pt.sy);
      const hit = topItemAt(x, y, 4 / R().view.zoom, (it) => it.type === 'text');
      if (hit) G.ui.editText(hit);
      else G.ui.editText(null, x, y - cfg('text').size * 0.6);
      return null;
    },
    cancel() {},
  };

  function topItemAt(x, y, r, filter) {
    const items = page().items;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (filter && !filter(it)) continue;
      if (G.geom.hitItem(it, x, y, r)) return it;
    }
    return null;
  }

  /* -------------------------------------------------------------- eraser */
  const eraser = {
    cursor: 'none',
    radius() {
      const s = cfg('eraser');
      return s.mode === 'stroke' ? G.clamp(s.size / 2, 4, 16) : s.size / 2; // screen px
    },
    down(pt) {
      this.mode = cfg('eraser').mode;
      const [x, y] = R().toPage(pt.sx, pt.sy), r = this.radius() / R().view.zoom;
      this.r = r; this.pts = [round(x), round(y)];
      if (this.mode === 'stroke') { this.hits = new Map(); this.test(x, y, x, y); }
      else { R().live.erase = { w: r * 2, pts: this.pts }; R().eraseSegment([x, y], r * 2); }
      this.hover(pt);
    },
    test(ax, ay, bx, by) {
      const pts = G.geom.densify([ax, ay, bx, by], Math.max(0.5, this.r / 2)), items = page().items;
      items.forEach((it, index) => {
        if (this.hits.has(it.id)) return;
        for (let i = 0; i < pts.length; i += 2) {
          if (G.geom.hitItem(it, pts[i], pts[i + 1], this.r)) {
            this.hits.set(it.id, { item: it, index }); R().hidden.add(it.id); R().invalidate('ink'); break;
          }
        }
      });
    },
    move(pt) {
      if (!this.pts) return;
      const [x, y] = R().toPage(pt.sx, pt.sy), n = this.pts.length;
      const px = this.pts[n - 2], py = this.pts[n - 1];
      if (Math.hypot(x - px, y - py) < 0.4 / R().view.zoom) return;
      this.pts.push(round(x), round(y));
      if (this.mode === 'stroke') this.test(px, py, x, y);
      else R().eraseSegment([px, py, x, y], this.r * 2);
      this.hover(pt);
    },
    up() {
      const pts = this.pts; this.pts = null;
      R().live.cursor = null; R().invalidate('live');
      if (!pts) return null;
      const pg = page();
      if (this.mode === 'stroke') {
        R().hidden.clear();
        const entries = [...this.hits.values()];
        this.hits = null;
        R().invalidate('ink');
        if (!entries.length) return null;
        return G.history.run({ t: 'remove', pageId: pg.id, items: entries });
      }
      const w = this.r * 2, box = G.geom.pathBox(pts, this.r), mid = G.uid();
      const entries = [];
      pg.items.forEach((it) => {
        if (G.geom.pathTouches(it, pts, this.r, box)) entries.push({ id: it.id, mask: { id: mid, w: round(w), pts: pts.slice() } });
      });
      R().live.erase = null;
      R().invalidate('ink');
      if (!entries.length) return null;
      return G.history.run({ t: 'mask', pageId: pg.id, entries });
    },
    cancel() {
      this.pts = null; this.hits = null;
      R().hidden.clear(); R().live.erase = null; R().live.cursor = null; R().invalidate('all');
    },
    hover(pt) { R().live.cursor = { x: pt.sx, y: pt.sy, r: this.radius(), kind: 'eraser' }; R().invalidate('live'); },
    leave() { R().live.cursor = null; R().invalidate('live'); },
  };

  /* --------------------------------------------------------------- laser */
  const laser = {
    cursor: 'none',
    down(pt) { this.add(pt, true); },
    move(pt) { this.add(pt); },
    add(pt, brk) {
      const [x, y] = R().toPage(pt.sx, pt.sy);
      R().live.laserColor = cfg('laser').color;
      R().live.laser.push({ x, y, t: G.now(), brk: !!brk });
      if (R().live.laser.length > 400) R().live.laser.shift();
      R().live.cursor = null;
      R().invalidate('live');
    },
    up() { const L = R().live.laser; if (L.length) L[L.length - 1].up = true; return null; },
    cancel() {},
    hover(pt) { R().live.cursor = { x: pt.sx, y: pt.sy, r: 6, kind: 'laser', color: cfg('laser').color }; R().invalidate('live'); },
    leave() { R().live.cursor = null; R().invalidate('live'); },
  };

  /* -------------------------------------------------------------- select */
  const sel = {
    ids: new Set(),
    box: null,
    clear() { if (!this.ids.size) return; this.ids.clear(); this.refresh(); },
    set(ids) { this.ids = new Set(ids); this.refresh(); },
    items() { const pg = page(); return pg.items.filter((i) => this.ids.has(i.id)); },
    refresh() {
      const items = this.items();
      // drop ids that no longer exist (undo / erase)
      this.ids = new Set(items.map((i) => i.id));
      if (!items.length) { this.box = null; R().live.selection = null; }
      else {
        let b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
        items.forEach((it) => { const q = G.geom.bbox(it); b = { x0: Math.min(b.x0, q.x0), y0: Math.min(b.y0, q.y0), x1: Math.max(b.x1, q.x1), y1: Math.max(b.y1, q.y1) }; });
        this.box = b;
        R().live.selection = { box: this.dragBox() };
      }
      R().invalidate('live');
      G.emit('selection');
    },
    dragBox() {
      const b = this.box, d = R().drag;
      if (!b || !d) return b;
      const xs = [b.x0 * d.a + d.e, b.x1 * d.a + d.e], ys = [b.y0 * d.d + d.f, b.y1 * d.d + d.f];
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    },
    /** Commit a transform for all selected items as one undoable command. */
    commitTransform(a, d, e, f) {
      const pg = page(), before = this.items().map((i) => G.clone(i));
      const after = before.map((c) => { const k = G.clone(c); G.geom.transformItem(k, a, d, e, f); return k; });
      G.history.run({ t: 'modify', pageId: pg.id, before, after });
    },
    applyStyle(style) {
      const items = this.items();
      if (!items.length) return false;
      const pg = page(), before = items.map((i) => G.clone(i));
      const after = before.map((c) => {
        const k = G.clone(c);
        if (style.color && k.tool !== 'highlighter') k.color = style.color;
        if (style.color && k.tool === 'highlighter' && style.highlight) k.color = style.color;
        if (style.w && (k.type === 'stroke' || k.type === 'shape')) k.w = style.w;
        if (style.size && k.type === 'text') k.size = style.size;
        return k;
      });
      G.history.run({ t: 'modify', pageId: pg.id, before, after });
      return true;
    },
    remove() {
      const pg = page();
      const entries = pg.items.map((item, index) => ({ item, index })).filter((e) => this.ids.has(e.item.id));
      if (!entries.length) return;
      G.history.run({ t: 'remove', pageId: pg.id, items: entries });
      this.clear();
    },
    duplicate() {
      const pg = page(), items = this.items();
      if (!items.length) return;
      const off = 18;
      const copies = items.map((it, k) => {
        const c = G.clone(it); c.id = G.uid(); G.geom.transformItem(c, 1, 1, off, off);
        return { item: c, index: pg.items.length + k };
      });
      G.history.run({ t: 'add', pageId: pg.id, items: copies });
      this.set(copies.map((c) => c.item.id));
    },
  };

  const selectTool = {
    cursor: 'default',
    down(pt) {
      const [x, y] = R().toPage(pt.sx, pt.sy), z = R().view.zoom;
      this.start = { pt, x, y }; this.mode = null; this.moved = false;
      if (sel.box) {
        const h = R().selectionHandles(sel.box).find((h) => Math.hypot(h.x - pt.sx, h.y - pt.sy) < (pt.type === 'mouse' ? 11 : 20));
        if (h) { this.mode = 'scale'; this.origin = [h.ox, h.oy]; return; }
        const b = G.geom.inflate(sel.box, 8 / z);
        if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) { this.mode = 'move'; return; }
      }
      const hit = topItemAt(x, y, (pt.type === 'mouse' ? 5 : 10) / z);
      if (hit) {
        const now = G.now();
        if (hit.type === 'text' && this.lastTap && this.lastTap.id === hit.id && now - this.lastTap.t < 420) {
          this.lastTap = null; this.mode = null; G.ui.editText(hit); return;
        }
        this.lastTap = { id: hit.id, t: now };
        sel.set([hit.id]); this.mode = 'move'; return;
      }
      sel.clear();
      this.mode = 'lasso';
      R().live.lasso = [x, y];
    },
    move(pt) {
      const [x, y] = R().toPage(pt.sx, pt.sy), s = this.start;
      if (!s) return;
      if (Math.hypot(pt.sx - s.pt.sx, pt.sy - s.pt.sy) > 3) this.moved = true;
      if (this.mode === 'move' && this.moved) {
        R().drag = { ids: sel.ids, a: 1, d: 1, e: x - s.x, f: y - s.y };
      } else if (this.mode === 'scale') {
        const [ox, oy] = this.origin;
        const d0 = Math.hypot(s.x - ox, s.y - oy), d1 = Math.hypot(x - ox, y - oy);
        const k = G.clamp(d0 > 0 ? d1 / d0 : 1, 0.05, 40);
        R().drag = { ids: sel.ids, a: k, d: k, e: ox - k * ox, f: oy - k * oy };
      } else if (this.mode === 'lasso') {
        R().live.lasso.push(x, y);
        R().invalidate('live');
        return;
      } else return;
      R().live.selection = { box: sel.dragBox() };
      R().invalidate('ink'); R().invalidate('live');
    },
    up() {
      const mode = this.mode; this.mode = null;
      if (mode === 'lasso') {
        const L = R().live.lasso; R().live.lasso = null;
        if (L && L.length > 6) {
          const lx = [], ly = [];
          for (let i = 0; i < L.length; i += 2) { lx.push(L[i]); ly.push(L[i + 1]); }
          sel.set(page().items.filter((it) => G.geom.inLasso(it, lx, ly)).map((i) => i.id));
        }
        R().invalidate('live');
        return null;
      }
      const d = R().drag; R().drag = null;
      if (d && this.moved && (d.a !== 1 || d.e || d.f)) sel.commitTransform(d.a, d.d, d.e, d.f);
      else R().invalidate('ink');
      sel.refresh();
      return null;
    },
    cancel() { R().drag = null; R().live.lasso = null; this.mode = null; R().invalidate('all'); },
  };

  const hand = { cursor: 'grab', down() {}, move() {}, up() { return null; }, cancel() {} };

  const registry = {
    pen: freehand('pen'), pencil: freehand('pencil'), brush: freehand('brush'), highlighter: freehand('highlighter'),
    line: shapeTool('line'), arrow: shapeTool('arrow'), shape: shapeTool(null),
    text: textTool, eraser, laser, select: selectTool, hand,
  };
  G.tools = { get: (n) => registry[n] || registry.pen, registry, select: sel, topItemAt };
})(window.G);
