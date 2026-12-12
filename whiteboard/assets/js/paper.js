/* Glide whiteboard — notebook paper templates.
 * Paper is rendered on its own canvas layer (never on the ink layer), so changing
 * paper or erasing ink can never damage the background, and vice versa. */
(function (G) {
  'use strict';

  /* Page sizes in page units (CSS px @ 96 dpi). Defined in PORTRAIT. */
  const SIZES = {
    a4: { name: 'A4', w: 794, h: 1123 },
    a3: { name: 'A3', w: 1123, h: 1587 },
    letter: { name: 'US Letter', w: 816, h: 1056 },
    board169: { name: 'Board 16:9', w: 900, h: 1600 },
    board43: { name: 'Board 4:3', w: 1050, h: 1400 },
    square: { name: 'Square', w: 1200, h: 1200 },
  };

  /* Four-line handwriting presets: unit = gap between adjacent guide lines. */
  const AGES = {
    early: { name: 'Ages 3–5', note: 'Early years, extra large', unit: 26, gap: 30 },
    ks1: { name: 'Ages 5–7', note: 'Learning letter shapes', unit: 19, gap: 24 },
    ks2a: { name: 'Ages 7–9', note: 'Joined handwriting', unit: 14, gap: 19 },
    ks2b: { name: 'Ages 9–11', note: 'Confident writers', unit: 11, gap: 15 },
    older: { name: 'Ages 11+', note: 'Neat compact writing', unit: 8.5, gap: 12 },
  };

  const LIGHT_LINE = '#7e9fcf', DARK_BG = '#1e2633', DARK_LINE = '#8d9bb5';

  /* kind: plain | grid | dots | ruled | fourline | axes */
  const TEMPLATES = [
    { id: 'grid-s', group: 'Squares', name: 'Small squares', hint: 'Maths & detail', kind: 'grid', spacing: 19, bg: '#ffffff', line: LIGHT_LINE, opacity: 0.42 },
    { id: 'grid-m', group: 'Squares', name: 'Medium squares', hint: 'Standard notebook', kind: 'grid', spacing: 28, bg: '#ffffff', line: LIGHT_LINE, opacity: 0.45 },
    { id: 'grid-l', group: 'Squares', name: 'Large squares', hint: 'Young children & diagrams', kind: 'grid', spacing: 46, bg: '#ffffff', line: LIGHT_LINE, opacity: 0.5 },
    { id: 'axes', group: 'Squares', name: 'Graph with axes', hint: 'Coordinates & plotting', kind: 'axes', spacing: 28, bg: '#ffffff', line: LIGHT_LINE, opacity: 0.45 },
    { id: 'dots', group: 'Squares', name: 'Dot grid', hint: 'Sketching & layouts', kind: 'dots', spacing: 26, bg: '#ffffff', line: '#7c8597', opacity: 0.6 },
    { id: 'ruled-n', group: 'Lines', name: 'Narrow lines', hint: 'Older students', kind: 'ruled', spacing: 24, bg: '#ffffff', line: LIGHT_LINE, opacity: 0.6, margin: true },
    { id: 'ruled-s', group: 'Lines', name: 'Standard lines', hint: 'Everyday writing', kind: 'ruled', spacing: 32, bg: '#ffffff', line: LIGHT_LINE, opacity: 0.6, margin: true },
    { id: 'ruled-w', group: 'Lines', name: 'Wide lines', hint: 'Beginner writers', kind: 'ruled', spacing: 46, bg: '#ffffff', line: LIGHT_LINE, opacity: 0.6, margin: true },
    { id: 'fourline', group: 'Lines', name: 'Four-line handwriting', hint: 'Primary letter formation', kind: 'fourline', spacing: 19, gap: 24, age: 'ks1', bg: '#ffffff', line: '#5b86c9', opacity: 0.75, shade: true, redBase: true, descender: true, margin: false },
    { id: 'plain', group: 'Plain & dark', name: 'Plain white', hint: 'Blank page', kind: 'plain', bg: '#ffffff', line: LIGHT_LINE, opacity: 0.5 },
    { id: 'black', group: 'Plain & dark', name: 'Plain black', hint: 'High contrast board', kind: 'plain', bg: '#121418', line: DARK_LINE, opacity: 0.5 },
    { id: 'chalk', group: 'Plain & dark', name: 'Chalkboard', hint: 'Classic green board', kind: 'plain', bg: '#22392f', line: '#a9c2b4', opacity: 0.4 },
    { id: 'dark-grid', group: 'Plain & dark', name: 'Dark grid', hint: 'Grid on dark board', kind: 'grid', spacing: 28, bg: DARK_BG, line: DARK_LINE, opacity: 0.38 },
    { id: 'dark-ruled', group: 'Plain & dark', name: 'Dark ruled', hint: 'Lines on dark board', kind: 'ruled', spacing: 34, bg: DARK_BG, line: DARK_LINE, opacity: 0.45, margin: true },
  ];
  const byId = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));

  /** A fresh paper description for a template id (all customisable fields). */
  function fromTemplate(id, keep) {
    const t = byId[id] || byId['grid-m'];
    return {
      template: t.id,
      kind: t.kind,
      spacing: t.spacing || 28,
      gap: t.gap || 24,
      age: t.age || 'ks1',
      bg: t.bg,
      line: t.line,
      opacity: t.opacity,
      margin: !!t.margin,
      shade: t.shade !== undefined ? t.shade : true,
      redBase: t.redBase !== undefined ? t.redBase : true,
      descender: t.descender !== undefined ? t.descender : true,
      major: 0,
      size: (keep && keep.size) || 'a4',
      orientation: (keep && keep.orientation) || 'landscape',
    };
  }

  function pageSize(paper) {
    const s = SIZES[paper.size] || SIZES.a4;
    return paper.orientation === 'landscape' ? { w: s.h, h: s.w } : { w: s.w, h: s.h };
  }

  function isDark(paper) { return G.isDark(paper.bg); }

  /**
   * Draw paper into ctx (already transformed to page units).
   * vis = visible rect in page units (optional, for culling); lw = hairline width in page units.
   */
  function draw(ctx, paper, W, H, vis, lw, compact) {
    lw = lw || 1;
    vis = vis || { x0: 0, y0: 0, x1: W, y1: H };
    const x0 = Math.max(0, vis.x0), y0 = Math.max(0, vis.y0), x1 = Math.min(W, vis.x1), y1 = Math.min(H, vis.y1);
    ctx.save();
    ctx.fillStyle = paper.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    if (x1 <= x0 || y1 <= y0) { ctx.restore(); return; }
    const col = G.rgba(paper.line, paper.opacity);
    const sp = Math.max(4, paper.spacing);
    ctx.lineCap = 'butt';

    const hLines = (ys, color, width, dash) => {
      ctx.beginPath();
      ys.forEach((y) => { ctx.moveTo(x0, y); ctx.lineTo(x1, y); });
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.stroke();
    };

    switch (paper.kind) {
      case 'grid':
      case 'axes': {
        const major = paper.kind === 'axes' ? 5 : paper.major | 0;
        const ox = paper.kind === 'axes' ? (W / 2) % sp : 0, oy = paper.kind === 'axes' ? (H / 2) % sp : 0;
        const minor = new Path2D(), maj = new Path2D();
        const cxIdx = Math.round((W / 2 - ox) / sp), cyIdx = Math.round((H / 2 - oy) / sp);
        for (let i = Math.ceil((x0 - ox) / sp); ox + i * sp <= x1; i++) {
          const x = ox + i * sp, P = major && (i - cxIdx) % major === 0 ? maj : minor;
          P.moveTo(x, y0); P.lineTo(x, y1);
        }
        for (let j = Math.ceil((y0 - oy) / sp); oy + j * sp <= y1; j++) {
          const y = oy + j * sp, P = major && (j - cyIdx) % major === 0 ? maj : minor;
          P.moveTo(x0, y); P.lineTo(x1, y);
        }
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke(minor);
        ctx.strokeStyle = G.rgba(paper.line, Math.min(1, paper.opacity * 1.6)); ctx.lineWidth = lw * 1.5; ctx.stroke(maj);
        if (paper.kind === 'axes') drawAxes(ctx, paper, W, H, sp, ox, oy, lw);
        break;
      }
      case 'dots': {
        ctx.fillStyle = col;
        const r = Math.max(0.9, lw * 1.25);
        ctx.beginPath();
        for (let x = Math.ceil(x0 / sp) * sp; x <= x1; x += sp) {
          for (let y = Math.ceil(y0 / sp) * sp; y <= y1; y += sp) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
        }
        ctx.fill();
        break;
      }
      case 'ruled': {
        const top = compact ? sp * 0.6 : sp * 2.5, ys = [];
        for (let y = top + Math.max(0, Math.ceil((y0 - top) / sp)) * sp; y <= y1; y += sp) ys.push(y);
        hLines(ys, col, lw);
        if (paper.margin) drawMargin(ctx, paper, H, lw);
        break;
      }
      case 'fourline': drawFourLine(ctx, paper, W, H, x0, y0, x1, y1, lw, compact); break;
      default: break;
    }
    ctx.restore();
  }

  function drawMargin(ctx, paper, H, lw) {
    const mx = 76;
    ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, H);
    ctx.strokeStyle = isDark(paper) ? 'rgba(240,128,140,.55)' : 'rgba(225,85,95,.55)';
    ctx.lineWidth = lw * 1.3; ctx.setLineDash([]); ctx.stroke();
  }

  /**
   * Four-line (primary handwriting) format, repeated down the whole page:
   *   ── ascender / capital line   (solid)
   *   ┄┄ x-height midline           (dotted) — tall letters' bowls stop here
   *   ── baseline                   (solid, optionally red & heavier)
   *   ── descender line             (solid, lighter) — g j p q y reach this
   * The x-height band can be lightly shaded to help children place small letters.
   */
  function fourLineMetrics(paper) {
    const u = Math.max(4, paper.spacing), gap = Math.max(0, paper.gap);
    const lines = paper.descender ? 3 : 2; // intervals inside one group
    return { u, gap, row: u * lines + gap, top: Math.max(gap, u * 1.6) };
  }
  function drawFourLine(ctx, paper, W, H, x0, y0, x1, y1, lw, compact) {
    const m = fourLineMetrics(paper), dark = isDark(paper);
    if (compact) m.top = Math.max(4, m.gap * 0.5);
    const solid = G.rgba(paper.line, paper.opacity);
    const light = G.rgba(paper.line, paper.opacity * 0.55);
    const baseCol = paper.redBase ? (dark ? 'rgba(244,125,135,.9)' : 'rgba(214,64,74,.85)') : solid;
    const asc = new Path2D(), mid = new Path2D(), base = new Path2D(), desc = new Path2D();
    const first = Math.max(0, Math.floor((y0 - m.top - m.row) / m.row));
    for (let k = first; ; k++) {
      const yTop = m.top + k * m.row, yMid = yTop + m.u, yBase = yTop + 2 * m.u, yDesc = yTop + 3 * m.u;
      if (yTop > y1) break;
      if (!compact && (paper.descender ? yDesc : yBase) > H - 4) break;
      if (paper.shade) {
        ctx.fillStyle = G.rgba(paper.line, dark ? 0.1 : 0.075);
        ctx.fillRect(x0, yMid, x1 - x0, m.u);
      }
      asc.moveTo(x0, yTop); asc.lineTo(x1, yTop);
      mid.moveTo(x0, yMid); mid.lineTo(x1, yMid);
      base.moveTo(x0, yBase); base.lineTo(x1, yBase);
      if (paper.descender) { desc.moveTo(x0, yDesc); desc.lineTo(x1, yDesc); }
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = solid; ctx.lineWidth = lw * 1.1; ctx.stroke(asc);
    ctx.strokeStyle = light; ctx.lineWidth = lw; ctx.stroke(desc);
    ctx.strokeStyle = baseCol; ctx.lineWidth = lw * 1.6; ctx.stroke(base);
    const dot = Math.max(1.2, m.u * 0.09);
    ctx.setLineDash([dot, dot * 2.2]);
    ctx.lineCap = 'round';
    ctx.strokeStyle = solid; ctx.lineWidth = lw * 1.25; ctx.stroke(mid);
    ctx.setLineDash([]);
    ctx.lineCap = 'butt';
    if (paper.margin) drawMargin(ctx, paper, H, lw);
  }

  function drawAxes(ctx, paper, W, H, sp, ox, oy, lw) {
    const cx = ox + Math.round((W / 2 - ox) / sp) * sp, cy = oy + Math.round((H / 2 - oy) / sp) * sp;
    const ink = isDark(paper) ? 'rgba(235,240,250,.8)' : 'rgba(40,52,78,.78)';
    ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = lw * 1.6; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(W, cy); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();
    const ah = 8;
    ctx.beginPath();
    ctx.moveTo(W - 2, cy); ctx.lineTo(W - 2 - ah * 1.4, cy - ah * 0.7); ctx.lineTo(W - 2 - ah * 1.4, cy + ah * 0.7);
    ctx.moveTo(cx, 2); ctx.lineTo(cx - ah * 0.7, 2 + ah * 1.4); ctx.lineTo(cx + ah * 0.7, 2 + ah * 1.4);
    ctx.fill();
    const fs = Math.max(8, Math.min(13, sp * 0.42));
    ctx.font = `${fs}px Inter, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let i = -Math.floor(cx / sp); cx + i * sp < W - sp; i++) if (i && i % 1 === 0) ctx.fillText(String(i), cx + i * sp, cy + 3);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let j = -Math.floor(cy / sp); cy + j * sp < H; j++) if (j && cy + j * sp > sp) ctx.fillText(String(-j), cx - 4, cy + j * sp);
    ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.fillText('0', cx - 4, cy + 3);
  }

  /** Render a small preview of a template into a canvas (true relative scale). */
  function preview(canvas, paper, scale) {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const cw = canvas.clientWidth || canvas.width, ch = canvas.clientHeight || canvas.height;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    const ctx = canvas.getContext('2d');
    const s = scale || 0.5;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);
    const W = cw / s, H = ch / s;
    // Offset so ruled/four-line templates show their first rows.
    draw(ctx, paper, W, H, null, Math.max(1, 0.7 / s), true);
  }

  G.paper = { SIZES, AGES, TEMPLATES, byId, fromTemplate, pageSize, isDark, draw, preview, fourLineMetrics };
})(window.G);
