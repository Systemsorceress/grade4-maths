/* Glide whiteboard — geometry engine.
 *  - OneEuro2D: adaptive low-pass filter for raw pointer samples (smooth when slow,
 *    responsive when fast, so writing never "drags" behind the pen).
 *  - Centripetal Catmull-Rom → cubic Bézier conversion (no cusps / overshoot loops).
 *  - Stroke geometry: constant width = native round-capped Bézier path;
 *    variable width = union of capsules (circle + tangent hull) filled once, which
 *    gives perfectly round joins at any curvature and uniform transparency.
 *  - Hit testing, bounding boxes, item transforms and eraser masks.
 *
 * Item formats (all coordinates are PAGE units, ~CSS px at 100% zoom):
 *  stroke: {id,type:'stroke',tool,color,w,op,pr,pts:[x,y,p,...],masks:[]}
 *  shape : {id,type:'shape',kind,x1,y1,x2,y2,color,w,op,fill,masks:[]}
 *  text  : {id,type:'text',x,y,text,color,size,font,masks:[]}
 *  mask  : {id,w,pts:[x,y,...]}  (pixel-eraser path, attached to each item it touched)
 */
(function (G) {
  'use strict';
  const TAU = Math.PI * 2;

  /* ------------------------------------------------------------------ filter */
  class OneEuro2D {
    constructor(minCutoff, beta, dCutoff = 8.0) {
      this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff;
      this.x = null; this.y = null; this.dx = 0; this.dy = 0; this.t = 0;
    }
    static alpha(cutoff, dt) { const tau = 1 / (TAU * cutoff); return 1 / (1 + tau / dt); }
    filter(x, y, tSec) {
      if (this.x === null) { this.x = x; this.y = y; this.t = tSec; return [x, y]; }
      // dt floor of 4 ms: duplicate timestamps must not freeze the speed estimate
      const dt = Math.max(0.004, Math.min(0.1, tSec - this.t));
      this.t = tSec;
      const ad = OneEuro2D.alpha(this.dCutoff, dt);
      this.dx = ad * ((x - this.x) / dt) + (1 - ad) * this.dx;
      this.dy = ad * ((y - this.y) / dt) + (1 - ad) * this.dy;
      const speed = Math.hypot(this.dx, this.dy);
      const a = OneEuro2D.alpha(this.minCutoff + this.beta * speed, dt);
      this.x = a * x + (1 - a) * this.x;
      this.y = a * y + (1 - a) * this.y;
      return [this.x, this.y];
    }
  }

  /** Filter parameters per pointer type. strength 0 = raw input, 1 = heavy. */
  function makeFilter(pointerType, strength) {
    if (strength <= 0.001) return null;
    const s = G.clamp(strength, 0, 1);
    // Touch digitisers are noisier than pens, so they get a lower base cutoff.
    const base = pointerType === 'pen' ? [9, 1.6] : pointerType === 'touch' ? [5, 0.9] : [7, 1.2];
    const minCutoff = base[0] * Math.pow(base[1] / base[0], s); // log interpolation
    const beta = G.lerp(0.09, 0.018, s);
    return new OneEuro2D(minCutoff, beta);
  }

  /* --------------------------------------------------------------- spline */
  /** Centripetal Catmull-Rom (alpha = .5) controls for segment p1→p2. */
  function crControls(x0, y0, x1, y1, x2, y2, x3, y3) {
    const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1), l3 = Math.hypot(x3 - x2, y3 - y2);
    const d1 = Math.sqrt(l1), d2 = Math.sqrt(l2), d3 = Math.sqrt(l3);
    let c1x = x1, c1y = y1, c2x = x2, c2y = y2;
    if (d1 > 1e-4 && d2 > 1e-4) {
      const k = 3 * d1 * (d1 + d2), m = 2 * l1 + 3 * d1 * d2 + l2;
      c1x = (x2 * l1 - x0 * l2 + x1 * m) / k;
      c1y = (y2 * l1 - y0 * l2 + y1 * m) / k;
    }
    if (d3 > 1e-4 && d2 > 1e-4) {
      const k = 3 * d3 * (d3 + d2), m = 2 * l3 + 3 * d3 * d2 + l2;
      c2x = (x1 * l3 - x3 * l2 + x2 * m) / k;
      c2y = (y1 * l3 - y3 * l2 + y2 * m) / k;
    }
    return [c1x, c1y, c2x, c2y];
  }

  /** True when the path turns by more than ~60° at (bx,by): a deliberate corner. */
  function isCorner(ax, ay, bx, by, cx, cy) {
    const ux = bx - ax, uy = by - ay, vx = cx - bx, vy = cy - by;
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (lu < 1e-6 || lv < 1e-6) return false;
    return (ux * vx + uy * vy) / (lu * lv) < 0.5;
  }

  /** Iterate Bézier segments of a flat [x,y,p,...] point list. cb(x1,y1,c1x,c1y,c2x,c2y,x2,y2,p1,p2) */
  function eachSegment(pts, cb) {
    const n = pts.length / 3;
    for (let i = 0; i < n - 1; i++) {
      const j1 = i * 3, j2 = j1 + 3;
      const x1 = pts[j1], y1 = pts[j1 + 1], x2 = pts[j2], y2 = pts[j2 + 1];
      let x0, y0, x3, y3;
      if (i > 0) { x0 = pts[j1 - 3]; y0 = pts[j1 - 2]; } else { x0 = 2 * x1 - x2; y0 = 2 * y1 - y2; }
      if (i < n - 2) { x3 = pts[j2 + 3]; y3 = pts[j2 + 4]; } else { x3 = 2 * x2 - x1; y3 = 2 * y2 - y1; }
      const c = crControls(x0, y0, x1, y1, x2, y2, x3, y3);
      // Corner preservation: no tangent through a sharp turn, so corners stay crisp
      // instead of bulging outward (letters like L, N, k, z written quickly).
      if (i > 0 && isCorner(x0, y0, x1, y1, x2, y2)) { c[0] = x1 + (x2 - x1) / 3; c[1] = y1 + (y2 - y1) / 3; }
      if (i < n - 2 && isCorner(x1, y1, x2, y2, x3, y3)) { c[2] = x2 - (x2 - x1) / 3; c[3] = y2 - (y2 - y1) / 3; }
      cb(x1, y1, c[0], c[1], c[2], c[3], x2, y2, pts[j1 + 2], pts[j2 + 2]);
    }
  }

  function bez(a, b, c, d, t) {
    const u = 1 - t;
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  }

  /* ------------------------------------------------------- stroke widths */
  /** Radius multiplier for a pressure value, per tool. */
  function pressureScale(tool, p) {
    switch (tool) {
      case 'brush': return G.clamp(0.18 + 1.64 * p, 0.12, 1.9);
      case 'pencil': return G.clamp(0.55 + 0.9 * p, 0.4, 1.4);
      default: return G.clamp(0.4 + 1.2 * p, 0.3, 1.6); // pen with pressure
    }
  }

  /** Dense centre-line samples with radius: used for variable-width fills & hit testing. */
  function sampleStroke(item) {
    const pts = item.pts, n = pts.length / 3, R = item.w / 2;
    const xs = [], ys = [], ps = [];
    const step = G.clamp(item.w * 0.3, 0.6, 2.5);
    if (n === 1) { xs.push(pts[0]); ys.push(pts[1]); ps.push(pts[2]); }
    else {
      eachSegment(pts, (x1, y1, c1x, c1y, c2x, c2y, x2, y2, p1, p2) => {
        const chord = Math.hypot(x2 - x1, y2 - y1);
        const ctrl = Math.hypot(c1x - x1, c1y - y1) + Math.hypot(c2x - c1x, c2y - c1y) + Math.hypot(x2 - c2x, y2 - c2y);
        const steps = Math.max(1, Math.ceil(((chord + ctrl) / 2) / step));
        if (!xs.length) { xs.push(x1); ys.push(y1); ps.push(p1); }
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          xs.push(bez(x1, c1x, c2x, x2, t)); ys.push(bez(y1, c1y, c2y, y2, t)); ps.push(p1 + (p2 - p1) * t);
        }
      });
    }
    const m = xs.length, rs = new Array(m);
    if (!item.pr) { rs.fill(R); }
    else {
      // arc length for brush tapering
      let total = 0; const acc = [0];
      for (let i = 1; i < m; i++) { total += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]); acc.push(total); }
      const taper = item.tool === 'brush' ? Math.min(total * 0.25, item.w * 2.2) : 0;
      for (let i = 0; i < m; i++) {
        let r = R * pressureScale(item.tool, ps[i]);
        if (taper > 0) {
          const e = Math.min(acc[i], total - acc[i]);
          if (e < taper) r *= 0.35 + 0.65 * Math.sin((e / taper) * Math.PI / 2);
        }
        rs[i] = Math.max(0.35, r);
      }
    }
    return [{ xs, ys, rs }];
  }

  /** Add a capsule (hull of two circles) to a path. All sub-paths share one winding. */
  function addCapsule(path, x1, y1, r1, x2, y2, r2) {
    const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
    if (d <= Math.abs(r1 - r2) + 1e-6) { // one circle contains the other
      const [x, y, r] = r1 >= r2 ? [x1, y1, r1] : [x2, y2, r2];
      path.moveTo(x + r, y); path.arc(x, y, r, 0, TAU, false);
      return;
    }
    const th = Math.atan2(dy, dx), ph = Math.acos(G.clamp((r1 - r2) / d, -1, 1));
    const a1 = th + ph, a2 = th - ph;
    // Clockwise (screen) outline: arc around circle 2 then circle 1.
    path.moveTo(x1 + r1 * Math.cos(a2), y1 + r1 * Math.sin(a2));
    path.lineTo(x2 + r2 * Math.cos(a2), y2 + r2 * Math.sin(a2));
    path.arc(x2, y2, r2, a2, a1, false);
    path.lineTo(x1 + r1 * Math.cos(a1), y1 + r1 * Math.sin(a1));
    path.arc(x1, y1, r1, a1, a2 + TAU, false);
    path.closePath();
  }

  /** Build (and cache) render geometry for a stroke. */
  function strokeGeometry(item) {
    if (item._geo) return item._geo;
    const pts = item.pts, n = pts.length / 3;
    const geo = { mode: 'stroke', path: new Path2D() };
    if (!item._s) item._s = sampleStroke(item);
    const s = item._s[0];
    if (n === 1 || item.pr) {
      geo.mode = 'fill';
      const { xs, ys, rs } = s;
      if (xs.length === 1) { geo.path.arc(xs[0], ys[0], rs[0], 0, TAU); }
      else {
        // Merge near-collinear tiny steps into capsules of ≥ ~0.5 radius for speed.
        let ax = xs[0], ay = ys[0], ar = rs[0];
        for (let i = 1; i < xs.length; i++) {
          const last = i === xs.length - 1;
          if (!last && Math.hypot(xs[i] - ax, ys[i] - ay) < Math.max(0.6, Math.min(ar, rs[i]) * 0.45)) continue;
          addCapsule(geo.path, ax, ay, ar, xs[i], ys[i], rs[i]);
          ax = xs[i]; ay = ys[i]; ar = rs[i];
        }
      }
    } else {
      geo.path.moveTo(pts[0], pts[1]);
      eachSegment(pts, (x1, y1, c1x, c1y, c2x, c2y, x2, y2) => geo.path.bezierCurveTo(c1x, c1y, c2x, c2y, x2, y2));
    }
    item._geo = geo;
    return geo;
  }

  /* --------------------------------------------------------------- shapes */
  function shapeBox(it) {
    return { x0: Math.min(it.x1, it.x2), y0: Math.min(it.y1, it.y2), x1: Math.max(it.x1, it.x2), y1: Math.max(it.y1, it.y2) };
  }
  function arrowHead(it) {
    const len = Math.max(11, it.w * 3.4), ang = Math.atan2(it.y2 - it.y1, it.x2 - it.x1), spread = 0.46;
    const d = Math.hypot(it.x2 - it.x1, it.y2 - it.y1), L = Math.min(len, d * 0.6);
    return {
      L, ang,
      ax: it.x2 - L * Math.cos(ang - spread), ay: it.y2 - L * Math.sin(ang - spread),
      bx: it.x2 - L * Math.cos(ang + spread), by: it.y2 - L * Math.sin(ang + spread),
    };
  }
  /** Outline polylines (for hit testing / masks). */
  function shapeOutline(it) {
    const r = it.w / 2, b = shapeBox(it);
    const poly = (arr) => ({ xs: arr.map((p) => p[0]), ys: arr.map((p) => p[1]), rs: new Array(arr.length).fill(r) });
    switch (it.kind) {
      case 'line': return [poly([[it.x1, it.y1], [it.x2, it.y2]])];
      case 'arrow': {
        const h = arrowHead(it);
        return [poly([[it.x1, it.y1], [it.x2, it.y2]]), poly([[h.ax, h.ay], [it.x2, it.y2], [h.bx, h.by], [h.ax, h.ay]])];
      }
      case 'rect': return [poly([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x0, b.y0]])];
      case 'triangle': {
        const cx = (b.x0 + b.x1) / 2;
        return [poly([[cx, b.y0], [b.x1, b.y1], [b.x0, b.y1], [cx, b.y0]])];
      }
      case 'ellipse': {
        const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, rx = (b.x1 - b.x0) / 2, ry = (b.y1 - b.y0) / 2, arr = [];
        for (let i = 0; i <= 72; i++) { const a = (i / 72) * TAU; arr.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
        return [poly(arr)];
      }
    }
    return [];
  }
  function shapeGeometry(it) {
    if (it._geo) return it._geo;
    const b = shapeBox(it), p = new Path2D(), geo = { path: p, head: null, closed: true };
    switch (it.kind) {
      case 'line': p.moveTo(it.x1, it.y1); p.lineTo(it.x2, it.y2); geo.closed = false; break;
      case 'arrow': {
        const h = arrowHead(it);
        p.moveTo(it.x1, it.y1);
        p.lineTo(it.x2 - h.L * 0.75 * Math.cos(h.ang), it.y2 - h.L * 0.75 * Math.sin(h.ang));
        const hp = new Path2D();
        hp.moveTo(it.x2, it.y2); hp.lineTo(h.ax, h.ay); hp.lineTo(h.bx, h.by); hp.closePath();
        geo.head = hp; geo.closed = false; break;
      }
      case 'rect': p.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); break;
      case 'ellipse': p.ellipse((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2, 0, 0, TAU); break;
      case 'triangle': { const cx = (b.x0 + b.x1) / 2; p.moveTo(cx, b.y0); p.lineTo(b.x1, b.y1); p.lineTo(b.x0, b.y1); p.closePath(); break; }
    }
    it._geo = geo;
    return geo;
  }

  /* ----------------------------------------------------------------- text */
  const FONTS = {
    sans: 'Inter, "Segoe UI", system-ui, -apple-system, Roboto, sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
    hand: '"Segoe Print", "Comic Sans MS", "Chalkboard SE", "Comic Neue", cursive',
    school: '"Andika", "Century Gothic", "Avenir Next", "Segoe UI", sans-serif',
    mono: '"Cascadia Code", Consolas, "SF Mono", Menlo, monospace',
  };
  let measureCtx;
  function textFont(it) { return `${it.size}px ${FONTS[it.font] || FONTS.sans}`; }
  function textLayout(it) {
    if (it._lay) return it._lay;
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    measureCtx.font = textFont(it);
    const lines = String(it.text).split('\n'), lh = it.size * 1.28;
    let w = 0;
    lines.forEach((l) => { w = Math.max(w, measureCtx.measureText(l).width); });
    it._lay = { lines, lh, w: Math.max(w, it.size * 0.5), h: lines.length * lh };
    return it._lay;
  }

  /* ------------------------------------------------------------- samples */
  function samples(it) {
    if (it._s) return it._s;
    if (it.type === 'stroke') it._s = sampleStroke(it);
    else if (it.type === 'shape') it._s = shapeOutline(it);
    else if (it.type === 'text') {
      const L = textLayout(it), x0 = it.x, y0 = it.y, x1 = it.x + L.w, y1 = it.y + L.h;
      it._s = [{ xs: [x0, x1, x1, x0, x0], ys: [y0, y0, y1, y1, y0], rs: [0, 0, 0, 0, 0] }];
    } else it._s = [];
    return it._s;
  }

  function bbox(it) {
    if (it._bb) return it._bb;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    samples(it).forEach((s) => {
      for (let i = 0; i < s.xs.length; i++) {
        const r = s.rs[i];
        if (s.xs[i] - r < x0) x0 = s.xs[i] - r; if (s.xs[i] + r > x1) x1 = s.xs[i] + r;
        if (s.ys[i] - r < y0) y0 = s.ys[i] - r; if (s.ys[i] + r > y1) y1 = s.ys[i] + r;
      }
    });
    if (it.type === 'shape' && it.kind === 'arrow') { x0 -= it.w; y0 -= it.w; x1 += it.w; y1 += it.w; }
    it._bb = { x0, y0, x1, y1 };
    return it._bb;
  }

  function invalidate(it) {
    delete it._geo; delete it._s; delete it._bb; delete it._lay;
    (it.masks || []).forEach((m) => delete m._path);
  }

  /* ---------------------------------------------------------- distances */
  function segDist(px, py, ax, ay, bx, by, out) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = ax + t * dx, cy = ay + t * dy;
    if (out) { out.x = cx; out.y = cy; out.t = t; }
    return Math.hypot(px - cx, py - cy);
  }

  function pointInPoly(x, y, xs, ys) {
    let inside = false;
    for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
      if ((ys[i] > y) !== (ys[j] > y) && x < ((xs[j] - xs[i]) * (y - ys[i])) / (ys[j] - ys[i] + 1e-12) + xs[i]) inside = !inside;
    }
    return inside;
  }

  /** Is (x,y) erased by one of the item's pixel-eraser masks? */
  function maskCovers(it, x, y, slack = 0) {
    const ms = it.masks;
    if (!ms || !ms.length) return false;
    for (const m of ms) {
      const r = m.w / 2 - slack, p = m.pts;
      if (p.length === 2) { if (Math.hypot(x - p[0], y - p[1]) <= r) return true; continue; }
      for (let i = 0; i < p.length - 2; i += 2) if (segDist(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= r) return true;
    }
    return false;
  }

  function inflate(b, r) { return { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r }; }
  function boxHit(b, x, y) { return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; }
  function boxesOverlap(a, b) { return a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0; }

  /** Does a circle of radius r at (x,y) touch VISIBLE ink of the item? */
  function hitItem(it, x, y, r) {
    if (!boxHit(inflate(bbox(it), r), x, y)) return false;
    const c = {};
    if (it.type === 'text') return !maskCovers(it, x, y, 1) && boxHit(inflate(bbox(it), r), x, y);
    if (it.type === 'shape' && it.fill && (it.kind === 'rect' || it.kind === 'ellipse' || it.kind === 'triangle')) {
      const s = samples(it)[0];
      if (pointInPoly(x, y, s.xs, s.ys) && !maskCovers(it, x, y, 1)) return true;
    }
    for (const s of samples(it)) {
      const { xs, ys, rs } = s;
      if (xs.length === 1) {
        if (Math.hypot(x - xs[0], y - ys[0]) <= r + rs[0] && !maskCovers(it, xs[0], ys[0], 0.5)) return true;
        continue;
      }
      for (let i = 0; i < xs.length - 1; i++) {
        const d = segDist(x, y, xs[i], ys[i], xs[i + 1], ys[i + 1], c);
        const rad = rs[i] + (rs[i + 1] - rs[i]) * c.t;
        if (d <= r + rad) {
          // The nearest ink point might already be pixel-erased; check the contact point.
          const k = d > 0 ? Math.min(1, rad / d) : 0;
          const hx = c.x + (x - c.x) * k, hy = c.y + (y - c.y) * k;
          if (!maskCovers(it, hx, hy, 0.5) || !maskCovers(it, c.x, c.y, 0.5)) return true;
        }
      }
    }
    return false;
  }

  /** Resample a flat [x,y,...] path so consecutive points are ≤ step apart. */
  function densify(pts, step) {
    const out = [pts[0], pts[1]];
    for (let i = 2; i < pts.length; i += 2) {
      const ax = out[out.length - 2], ay = out[out.length - 1], bx = pts[i], by = pts[i + 1];
      const d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / step);
      for (let k = 1; k <= n; k++) out.push(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n);
    }
    return out;
  }

  /** Does an eraser path (flat x,y list, radius r) touch the item at all? */
  function pathTouches(it, path, r, pathBox) {
    if (pathBox && !boxesOverlap(inflate(bbox(it), r), pathBox)) return false;
    const pts = densify(path, Math.max(0.5, r / 2));
    for (let i = 0; i < pts.length; i += 2) if (hitItem(it, pts[i], pts[i + 1], r)) return true;
    return false;
  }

  function pathBox(path, r) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < path.length; i += 2) {
      x0 = Math.min(x0, path[i]); x1 = Math.max(x1, path[i]); y0 = Math.min(y0, path[i + 1]); y1 = Math.max(y1, path[i + 1]);
    }
    return { x0: x0 - r, y0: y0 - r, x1: x1 + r, y1: y1 + r };
  }

  /** Polygon-lasso selection test: majority of the item's samples inside the lasso. */
  function inLasso(it, lx, ly) {
    let tot = 0, inside = 0;
    samples(it).forEach((s) => {
      const stride = Math.max(1, Math.floor(s.xs.length / 60));
      for (let i = 0; i < s.xs.length; i += stride) { tot++; if (pointInPoly(s.xs[i], s.ys[i], lx, ly)) inside++; }
    });
    if (it.type === 'text' || it.type === 'shape') {
      const b = bbox(it);
      return pointInPoly((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, lx, ly) || inside / Math.max(1, tot) > 0.5;
    }
    return tot > 0 && inside / tot >= 0.5;
  }

  /* ----------------------------------------------------------- transforms */
  /** Apply x' = a*x + e, y' = d*y + f to an item (in place). */
  function transformItem(it, a, d, e, f) {
    const s = Math.sqrt(Math.abs(a * d));
    const mapPts = (p, stride) => { for (let i = 0; i < p.length; i += stride) { p[i] = a * p[i] + e; p[i + 1] = d * p[i + 1] + f; } };
    if (it.type === 'stroke') { mapPts(it.pts, 3); it.w *= s; }
    else if (it.type === 'shape') {
      it.x1 = a * it.x1 + e; it.y1 = d * it.y1 + f; it.x2 = a * it.x2 + e; it.y2 = d * it.y2 + f; it.w *= s;
    } else if (it.type === 'text') { it.x = a * it.x + e; it.y = d * it.y + f; it.size = Math.max(4, it.size * s); }
    (it.masks || []).forEach((m) => { mapPts(m.pts, 2); m.w *= s; });
    invalidate(it);
  }

  function maskPath(m) {
    if (m._path) return m._path;
    const p = new Path2D(), pts = m.pts;
    if (pts.length === 2) p.arc(pts[0], pts[1], m.w / 2, 0, TAU);
    else { p.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]); }
    m._path = p;
    return p;
  }

  G.geom = {
    OneEuro2D, makeFilter, crControls, eachSegment, sampleStroke, strokeGeometry, shapeGeometry, arrowHead,
    textLayout, textFont, FONTS, samples, bbox, invalidate, segDist, hitItem, pathTouches, pathBox, densify,
    inLasso, transformItem, maskPath, maskCovers, boxesOverlap, inflate, pointInPoly, pressureScale,
  };
})(window.G);
