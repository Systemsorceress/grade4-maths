/* Glide whiteboard — user interface: toolbars, contextual options, panels, menus,
 * text editor, keyboard shortcuts, present mode and input diagnostics. */
(function (G) {
  'use strict';
  const $ = G.$, $$ = G.$$;
  const S = () => G.settings;
  const R = () => G.render;
  const U = {};

  const TOOLS = [
    { id: 'select', icon: 'select', name: 'Select', key: 'V' },
    { id: 'hand', icon: 'hand', name: 'Pan', key: 'G / Space' },
    'sep',
    { id: 'pen', icon: 'pen', name: 'Pen', key: 'P', dot: true },
    { id: 'pencil', icon: 'pencil', name: 'Pencil', key: 'N', dot: true },
    { id: 'brush', icon: 'brush', name: 'Brush', key: 'B', dot: true },
    { id: 'highlighter', icon: 'highlighter', name: 'Highlighter', key: 'H', dot: true },
    { id: 'eraser', icon: 'eraser', name: 'Eraser', key: 'E' },
    'sep',
    { id: 'line', icon: 'line', name: 'Straight line', key: 'L' },
    { id: 'arrow', icon: 'arrow', name: 'Arrow', key: 'A' },
    { id: 'shape', icon: 'rect', name: 'Shapes', key: 'S', menu: true },
    { id: 'text', icon: 'text', name: 'Text', key: 'T' },
    'sep',
    { id: 'laser', icon: 'laser', name: 'Laser pointer', key: 'K' },
  ];
  const COLORS = [
    ['#1f2433', 'Black'], ['#2563eb', 'Blue'], ['#dc2626', 'Red'], ['#16a34a', 'Green'], ['#7c3aed', 'Purple'],
    ['#ea580c', 'Orange'], ['#db2777', 'Pink'], ['#92400e', 'Brown'], ['#ffffff', 'White'],
  ];
  const HIGHLIGHT = [['#facc15', 'Yellow'], ['#4ade80', 'Green'], ['#60a5fa', 'Blue'], ['#f472b6', 'Pink'], ['#fb923c', 'Orange'], ['#c084fc', 'Purple']];
  const LASER = [['#ef4444', 'Red'], ['#22c55e', 'Green'], ['#3b82f6', 'Blue']];
  const RANGES = {
    pen: [0.5, 24, 0.5], pencil: [0.5, 12, 0.5], brush: [2, 60, 1], highlighter: [6, 64, 1],
    line: [1, 24, 0.5], arrow: [1, 24, 0.5], shape: [1, 24, 0.5],
  };
  const NAMES = Object.fromEntries(TOOLS.filter((t) => t !== 'sep').map((t) => [t.id, t.name]));

  /* ---------------------------------------------------------- helpers */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => { if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c)); });
    return el;
  }
  const iconEl = (name) => { const s = document.createElement('span'); s.style.display = 'contents'; s.innerHTML = G.icon(name); return s.firstChild; };
  function setFill(r) { const p = ((r.value - r.min) / (r.max - r.min)) * 100; r.style.setProperty('--fill', p + '%'); }

  function slider({ label, min, max, step, value, fmt, onInput, onChange, title }) {
    const out = h('output', null, fmt ? fmt(value) : value);
    const r = h('input', { type: 'range', min, max, step, value, 'aria-label': label, title });
    setFill(r);
    r.addEventListener('input', () => { setFill(r); out.textContent = fmt ? fmt(+r.value) : r.value; onInput && onInput(+r.value); });
    r.addEventListener('change', () => onChange && onChange(+r.value));
    const wrap = h('div', { class: 'slider' }, label ? h('label', null, label) : null, r, out);
    wrap.input = r; wrap.out = out;
    return wrap;
  }
  function seg(options, value, onPick) {
    const el = h('div', { class: 'seg', role: 'radiogroup' });
    options.forEach((o) => {
      const b = h('button', { class: o.v === value ? 'on' : '', role: 'radio', 'aria-checked': o.v === value ? 'true' : 'false', 'data-tip': o.tip || null },
        o.icon ? iconEl(o.icon) : null, o.label || null);
      b.onclick = () => { $$('button', el).forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-checked', 'false'); }); b.classList.add('on'); b.setAttribute('aria-checked', 'true'); onPick(o.v); };
      el.append(b);
    });
    return el;
  }
  function toggle(label, checked, onChange) {
    const i = h('input', { type: 'checkbox' }); i.checked = !!checked;
    i.onchange = () => onChange(i.checked);
    return h('label', { class: 'toggle' }, i, label);
  }
  function palette(colors, current, onPick) {
    const el = h('div', { class: 'palette' });
    let matched = false;
    colors.forEach(([c, n], idx) => {
      const on = current && current.toLowerCase() === c;
      matched = matched || on;
      const b = h('button', { class: `sw${on ? ' on' : ''}${G.luminance(c) > 0.8 ? ' light' : ''}`, style: `background:${c}`, 'data-tip': n, 'data-key': idx < 9 ? String(idx + 1) : null, 'aria-label': n });
      b.onclick = () => { $$('.sw, .sw-custom', el).forEach((x) => x.classList.remove('on')); b.classList.add('on'); onPick(c); };
      el.append(b);
    });
    const inp = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(current || '') ? current : '#1f2433', 'aria-label': 'Custom colour' });
    const cust = h('label', { class: `sw-custom${!matched && current ? ' on' : ''}`, 'data-tip': 'Custom colour' }, inp, h('i', { style: `background:${current || '#000'}` }));
    inp.addEventListener('input', () => { $$('.sw', el).forEach((x) => x.classList.remove('on')); cust.classList.add('on'); cust.querySelector('i').style.background = inp.value; onPick(inp.value, true); });
    inp.addEventListener('change', () => onPick(inp.value, false));
    el.append(cust);
    return el;
  }
  const sep = () => h('div', { class: 'cb-sep' });

  /* ------------------------------------------------------------ tools */
  U.setTool = function (id) {
    U.commitText();
    if (S().tool === 'select' && id !== 'select') G.tools.select.clear();
    if (G.input.active) return; // never switch mid-stroke
    S().tool = id; G.saveSettings();
    R().live.cursor = null; R().invalidate('live');
    renderRail(); renderContext(); updateCursor();
    if (G.ui.dockSync) G.ui.dockSync();
  };
  function updateCursor() {
    const t = S().tool;
    $('#stage').dataset.cursor = G.tools.get(t).cursor || 'pen';
  }

  function renderRail() {
    const rail = $('#toolrail');
    rail.innerHTML = '';
    TOOLS.forEach((t) => {
      if (t === 'sep') { rail.append(h('div', { class: 'rail-sep' })); return; }
      const icon = t.id === 'shape' ? S().tools.shape.kind : t.icon;
      const b = h('button', { class: `rbtn${S().tool === t.id ? ' on' : ''}`, 'data-tip': t.name, 'data-key': t.key, 'data-tool': t.id, 'aria-label': t.name, 'aria-pressed': S().tool === t.id ? 'true' : 'false' }, iconEl(icon));
      if (t.dot) b.append(h('i', { class: 'swatch-dot', style: `background:${S().tools[t.id].color}` }));
      if (t.menu) b.append(h('i', { class: 'caret' }));
      b.onclick = () => {
        if (t.menu && S().tool === t.id) { togglePopover('shapeMenu', b); return; }
        U.setTool(t.id);
        if (t.menu && !U._shapeHinted) { U._shapeHinted = true; }
      };
      rail.append(b);
    });
  }

  /* ------------------------------------------------------- context bar */
  function widthPreview(color, w, op) {
    const d = G.clamp(w, 1.5, 30);
    return h('div', { class: 'preview-dot' }, h('i', { style: `width:${d}px;height:${d}px;background:${color};opacity:${op == null ? 1 : Math.max(0.25, op)}` }));
  }
  function colorPick(toolKey) {
    return (c, live) => {
      S().tools[toolKey].color = c; G.saveSettings();
      const dot = $(`.rbtn[data-tool="${toolKey}"] .swatch-dot`); if (dot) dot.style.background = c;
      const pv = $('#contextBar .preview-dot i'); if (pv) pv.style.background = c;
      if (!live && G.ui.dockSync) G.ui.dockSync();
    };
  }
  function strokeControls(key, opts = {}) {
    const c = S().tools[key], rg = RANGES[key];
    const pv = widthPreview(c.color, c.w, c.op);
    const parts = [
      palette(opts.colors || COLORS, c.color, colorPick(key)), sep(), pv,
      slider({ label: 'Size', min: rg[0], max: rg[1], step: rg[2], value: c.w, fmt: (v) => v + '', onInput: (v) => { c.w = v; G.saveSettings(); pv.firstChild.style.width = pv.firstChild.style.height = G.clamp(v, 1.5, 30) + 'px'; } }),
    ];
    if (opts.opacity) {
      parts.push(slider({ label: 'Opacity', min: 0.1, max: 1, step: 0.05, value: c.op, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => { c.op = v; G.saveSettings(); pv.firstChild.style.opacity = Math.max(0.25, v); } }));
    }
    return parts;
  }

  function renderContext() {
    const bar = $('#contextBar'), t = S().tool;
    bar.innerHTML = '';
    const title = h('div', { class: 'cb-title' }, NAMES[t] || '');
    const add = (...els) => els.flat().forEach((e) => e && bar.append(e));
    add(title);
    switch (t) {
      case 'pen':
        add(strokeControls('pen'), sep(), h('button', {
          class: `chip${S().penPressure ? ' on' : ''}`, 'data-tip': 'Vary thickness with stylus pressure',
          onclick: (e) => { S().penPressure = !S().penPressure; G.saveSettings(); e.currentTarget.classList.toggle('on', S().penPressure); },
        }, iconEl('stylus'), 'Pressure'));
        break;
      case 'pencil': add(strokeControls('pencil', { opacity: true })); break;
      case 'brush': add(strokeControls('brush', { opacity: true })); break;
      case 'highlighter': add(strokeControls('highlighter', { colors: HIGHLIGHT, opacity: true })); break;
      case 'line': case 'arrow': add(strokeControls(t, { opacity: true })); break;
      case 'shape': {
        const c = S().tools.shape;
        add(seg([{ v: 'rect', icon: 'rect', tip: 'Rectangle (R)' }, { v: 'ellipse', icon: 'ellipse', tip: 'Circle / ellipse (O)' }, { v: 'triangle', icon: 'triangle', tip: 'Triangle' }], c.kind, (v) => { c.kind = v; G.saveSettings(); renderRail(); }), sep(),
          strokeControls('shape', { opacity: true }), sep(),
          h('button', { class: `chip${c.fill ? ' on' : ''}`, 'data-tip': 'Fill with a light tint', onclick: (e) => { c.fill = !c.fill; G.saveSettings(); e.currentTarget.classList.toggle('on', c.fill); } }, iconEl('fill'), 'Fill'),
          h('div', { class: 'cb-hint' }, 'Hold Shift for a perfect square / circle'));
        break;
      }
      case 'text': {
        const c = S().tools.text;
        const fontSel = h('select', { class: 'sel', 'aria-label': 'Font' });
        [['school', 'School print'], ['hand', 'Handwriting'], ['sans', 'Clean sans'], ['serif', 'Serif'], ['mono', 'Monospace']].forEach(([v, n]) => fontSel.append(h('option', { value: v, selected: c.font === v }, n)));
        fontSel.onchange = () => { c.font = fontSel.value; G.saveSettings(); };
        add(palette(COLORS, c.color, (v) => { c.color = v; G.saveSettings(); }), sep(),
          slider({ label: 'Size', min: 12, max: 140, step: 1, value: c.size, onInput: (v) => { c.size = v; G.saveSettings(); } }), fontSel,
          h('div', { class: 'cb-hint' }, 'Tap the page to type · double-tap text with Select to edit'));
        break;
      }
      case 'eraser': {
        const c = S().tools.eraser;
        add(seg([{ v: 'pixel', icon: 'pixelErase', label: 'Pixel', tip: 'Erase only what the eraser touches' }, { v: 'stroke', icon: 'strokeErase', label: 'Whole stroke', tip: 'Remove entire strokes you touch' }], c.mode, (v) => { c.mode = v; G.saveSettings(); }),
          sep(), slider({ label: 'Size', min: 6, max: 140, step: 1, value: c.size, fmt: (v) => v + 'px', onInput: (v) => { c.size = v; G.saveSettings(); } }),
          sep(), h('button', { class: 'chip danger', onclick: () => U.confirmClear() }, iconEl('trash'), 'Clear page'),
          h('div', { class: 'cb-hint' }, 'Only ink is erased — the paper is never touched'));
        break;
      }
      case 'laser':
        add(palette(LASER, S().tools.laser.color, (v) => { S().tools.laser.color = v; G.saveSettings(); }), h('div', { class: 'cb-hint' }, 'Point and explain — the trail fades away and is never saved'));
        break;
      case 'select': {
        const n = G.tools.select.ids.size;
        if (!n) add(h('div', { class: 'cb-hint' }, 'Draw a loop around ink to select it · tap an item · drag a corner to resize'));
        else {
          add(h('div', { class: 'cb-hint' }, `${n} selected`), sep(),
            palette(COLORS, null, (c, live) => { if (!live) G.tools.select.applyStyle({ color: c }); }), sep(),
            h('button', { class: 'chip', onclick: () => G.tools.select.duplicate() }, iconEl('copy'), 'Duplicate'),
            h('button', { class: 'chip danger', onclick: () => G.tools.select.remove() }, iconEl('trash'), 'Delete'));
        }
        break;
      }
      case 'hand': add(h('div', { class: 'cb-hint' }, 'Drag to move around · pinch or Ctrl + scroll to zoom · hold Space with any tool to pan')); break;
    }
  }
  U.renderContext = renderContext;

  /* ---------------------------------------------------------- popovers */
  const POPS = ['paperPanel', 'pagesPanel', 'exportMenu', 'zoomMenu', 'shapeMenu', 'settingsPanel'];
  let anchorEl = null;
  function anyOpen() { return POPS.some((id) => !$('#' + id).hidden); }
  U.closePopovers = function () {
    let closed = false;
    POPS.forEach((id) => { const el = $('#' + id); if (!el.hidden) { el.hidden = true; closed = true; } });
    $$('.tbtn.on[data-pop]').forEach((b) => b.classList.remove('on'));
    if (closed) commitPaperPending();
    anchorEl = null;
    return closed;
  };
  function togglePopover(id, anchor) {
    const el = $('#' + id), wasOpen = !el.hidden;
    U.closePopovers();
    if (wasOpen) return;
    const builders = { paperPanel: buildPaperPanel, pagesPanel: buildPagesPanel, exportMenu: buildExportMenu, zoomMenu: buildZoomMenu, shapeMenu: buildShapeMenu, settingsPanel: buildSettings };
    builders[id](el);
    el.hidden = false;
    anchorEl = anchor;
    if (anchor) { anchor.classList.add('on'); anchor.dataset.pop = id; }
    if (el.classList.contains('menu') && anchor) {
      const r = anchor.getBoundingClientRect(), W = window.innerWidth;
      if (id === 'shapeMenu') { el.style.left = r.right + 10 + 'px'; el.style.top = Math.max(8, r.top - 8) + 'px'; }
      else {
        el.style.top = r.bottom + 8 + 'px';
        el.style.left = G.clamp(r.left + r.width / 2 - el.offsetWidth / 2, 8, W - el.offsetWidth - 8) + 'px';
      }
    }
  }
  U.togglePopover = togglePopover;
  /** Called by the input router for every board pointerdown. true → swallow it. */
  U.interceptStageDown = function () {
    if (U.textOpen()) { U.commitText(); return true; }
    if (!$('#modal').hidden) return true;
    return U.closePopovers();
  };
  document.addEventListener('pointerdown', (e) => {
    if (!anyOpen()) return;
    if (e.target.closest('.popover') || (anchorEl && anchorEl.contains(e.target)) || e.target.closest('#stage')) return;
    U.closePopovers();
  }, true);

  /* -------------------------------------------------------- paper panel */
  let paperPending = null;
  function paperLive(mut) {
    const page = G.model.page();
    if (!paperPending || paperPending.pageId !== page.id) { commitPaperPending(); paperPending = { pageId: page.id, before: G.clone(page.paper) }; }
    mut(page.paper);
    G.emit('paperlive');
  }
  function commitPaperPending() {
    if (!paperPending) return;
    const page = G.model.pageById(paperPending.pageId), p = paperPending; paperPending = null;
    if (!page) return;
    const after = G.clone(page.paper);
    if (JSON.stringify(after) === JSON.stringify(p.before)) return;
    G.history.run({ t: 'paper', pageId: page.id, before: p.before, after });
  }
  U.commitPaper = commitPaperPending;
  function setPaper(mut, rebuild) {
    paperLive(mut); commitPaperPending();
    if (rebuild) buildPaperPanel($('#paperPanel'));
  }

  function buildPaperPanel(el) {
    const page = G.model.page(), p = page.paper;
    el.innerHTML = '';
    const head = h('div', { class: 'pop-head' },
      h('div', null, h('h2', null, 'Page style'), h('p', null, 'Choose paper for this page. Your writing is never affected.')),
      h('button', { class: 'tbtn x', 'aria-label': 'Close', onclick: () => U.closePopovers() }, iconEl('close')));
    const body = h('div', { class: 'pop-body' });
    const groups = {};
    G.paper.TEMPLATES.forEach((t) => { (groups[t.group] = groups[t.group] || []).push(t); });
    const canvases = [];
    Object.keys(groups).forEach((g) => {
      const grid = h('div', { class: 'tpl-grid' });
      groups[g].forEach((t) => {
        const cv = h('canvas');
        const card = h('button', { class: `tpl${p.template === t.id ? ' on' : ''}`, 'aria-label': t.name }, cv, h('b', null, t.name), h('span', null, t.hint));
        card.onclick = () => {
          setPaper((pp) => { const keep = { size: pp.size, orientation: pp.orientation }; Object.assign(pp, G.paper.fromTemplate(t.id, keep)); }, true);
        };
        grid.append(card);
        canvases.push([cv, G.paper.fromTemplate(t.id)]);
      });
      body.append(h('div', { class: 'tpl-group' }, h('h3', null, g), grid));
    });
    body.append(buildCustomise(p));
    el.append(head, body);
    requestAnimationFrame(() => canvases.forEach(([cv, pp]) => G.paper.preview(cv, pp, 0.62)));
  }

  function buildCustomise(p) {
    const box = h('div', { class: 'custom' });
    const field = (label, ...kids) => h('div', { class: 'field' }, h('label', null, label), h('div', { class: 'row' }, ...kids));
    const live = (k) => (v) => paperLive((pp) => { pp[k] = v; });
    const commit = () => commitPaperPending();

    if (p.kind === 'fourline') {
      const ages = h('div', { class: 'age-grid' });
      const cvs = [];
      Object.entries(G.paper.AGES).forEach(([k, a]) => {
        const cv = h('canvas');
        const b = h('button', { class: `age${p.age === k ? ' on' : ''}` }, h('b', null, a.name), h('span', null, a.note), cv);
        b.onclick = () => setPaper((pp) => { pp.age = k; pp.spacing = a.unit; pp.gap = a.gap; }, true);
        ages.append(b);
        cvs.push([cv, Object.assign({}, p, { spacing: a.unit, gap: a.gap, margin: false })]);
      });
      requestAnimationFrame(() => cvs.forEach(([cv, pp]) => G.paper.preview(cv, pp, 0.42))); // same scale for all ages so sizes compare honestly
      box.append(h('div', { class: 'field wide' }, h('label', null, 'Handwriting size by age'), ages));
      box.append(field('Line gap (letter x-height)', slider({ min: 6, max: 40, step: 0.5, value: p.spacing, fmt: (v) => v + 'px', onInput: live('spacing'), onChange: commit })));
      box.append(field('Gap between rows', slider({ min: 0, max: 60, step: 1, value: p.gap, fmt: (v) => v + 'px', onInput: live('gap'), onChange: commit })));
      box.append(h('div', { class: 'field' }, h('label', null, 'Guides'),
        h('div', { class: 'row' }, toggle('Shade middle zone', p.shade, (v) => setPaper((pp) => { pp.shade = v; })), toggle('Red baseline', p.redBase, (v) => setPaper((pp) => { pp.redBase = v; }))),
        h('div', { class: 'row' }, toggle('Descender line', p.descender, (v) => setPaper((pp) => { pp.descender = v; })), toggle('Margin', p.margin, (v) => setPaper((pp) => { pp.margin = v; })))));
    } else if (p.kind !== 'plain') {
      const lbl = p.kind === 'ruled' ? 'Line spacing' : p.kind === 'dots' ? 'Dot spacing' : 'Square size';
      box.append(field(lbl, slider({ min: 8, max: 90, step: 1, value: p.spacing, fmt: (v) => v + 'px', onInput: live('spacing'), onChange: commit })));
      if (p.kind === 'grid') box.append(h('div', { class: 'field' }, h('label', null, 'Guides'), h('div', { class: 'row' }, toggle('Bold every 5th line', p.major === 5, (v) => setPaper((pp) => { pp.major = v ? 5 : 0; })))));
      if (p.kind === 'ruled') box.append(h('div', { class: 'field' }, h('label', null, 'Guides'), h('div', { class: 'row' }, toggle('Red margin line', p.margin, (v) => setPaper((pp) => { pp.margin = v; })))));
    }
    const colorIn = (k) => {
      const i = h('input', { type: 'color', class: 'color-input', value: p[k] });
      i.oninput = () => paperLive((pp) => { pp[k] = i.value; });
      i.onchange = () => { commitPaperPending(); };
      return i;
    };
    box.append(field('Colours', h('span', { class: 'cb-hint' }, 'Paper'), colorIn('bg'), p.kind !== 'plain' ? h('span', { class: 'cb-hint' }, 'Lines') : null, p.kind !== 'plain' ? colorIn('line') : null));
    if (p.kind !== 'plain') box.append(field('Line opacity', slider({ min: 0.05, max: 1, step: 0.05, value: p.opacity, fmt: (v) => Math.round(v * 100) + '%', onInput: live('opacity'), onChange: commit })));
    const sizeSel = h('select', { class: 'sel', 'aria-label': 'Page size' });
    Object.entries(G.paper.SIZES).forEach(([k, s]) => sizeSel.append(h('option', { value: k, selected: p.size === k }, s.name)));
    sizeSel.onchange = () => setPaper((pp) => { pp.size = sizeSel.value; });
    box.append(field('Page', sizeSel, seg([{ v: 'portrait', label: 'Portrait' }, { v: 'landscape', label: 'Landscape' }], p.orientation, (v) => setPaper((pp) => { pp.orientation = v; }))));
    box.append(h('div', { class: 'panel-actions' },
      h('button', { class: 'btn', onclick: () => setPaper((pp) => Object.assign(pp, G.paper.fromTemplate(pp.template, pp)), true) }, 'Reset to template defaults'),
      h('button', { class: 'btn primary', onclick: () => applyPaperToAll() }, 'Apply to all pages')));
    return box;
  }

  function applyPaperToAll() {
    commitPaperPending();
    const cur = G.model.page(), ops = [];
    G.model.doc.pages.forEach((pg) => {
      if (pg === cur) return;
      ops.push({ t: 'paper', pageId: pg.id, before: G.clone(pg.paper), after: G.clone(cur.paper) });
    });
    if (ops.length) G.history.run({ t: 'batch', ops });
    G.toast(`Paper applied to all ${G.model.doc.pages.length} pages`);
  }

  /* --------------------------------------------------------- pages panel */
  function buildPagesPanel(el) {
    const d = G.model.doc;
    el.innerHTML = '';
    const head = h('div', { class: 'pop-head' },
      h('div', null, h('h2', null, 'Pages'), h('p', null, `${d.pages.length} page${d.pages.length > 1 ? 's' : ''} · tap a page to open it`)),
      h('button', { class: 'tbtn x', 'aria-label': 'Close', onclick: () => U.closePopovers() }, iconEl('close')));
    const cur = d.current;
    const actions = h('div', { class: 'row', style: 'display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px' },
      h('button', { class: 'chip', onclick: () => { U.addPage(); buildPagesPanel(el); } }, iconEl('plus'), 'New page'),
      h('button', { class: 'chip', onclick: () => { U.duplicatePage(); buildPagesPanel(el); } }, iconEl('copy'), 'Duplicate page'),
      h('button', { class: 'chip', disabled: cur === 0, onclick: () => { G.history.run({ t: 'pageMove', from: cur, to: cur - 1 }); buildPagesPanel(el); } }, iconEl('prev'), 'Move earlier'),
      h('button', { class: 'chip', disabled: cur === d.pages.length - 1, onclick: () => { G.history.run({ t: 'pageMove', from: cur, to: cur + 1 }); buildPagesPanel(el); } }, iconEl('next'), 'Move later'),
      h('button', { class: 'chip danger', onclick: () => { U.deletePage(); buildPagesPanel(el); } }, iconEl('trash'), 'Delete page'));
    const grid = h('div', { class: 'thumbs' });
    d.pages.forEach((pg, i) => {
      const tw = h('div', { class: 'tw' });
      const b = h('button', { class: `thumb${i === cur ? ' on' : ''}`, 'aria-label': `Page ${i + 1}` }, tw, h('small', null, `Page ${i + 1}`));
      b.onclick = () => { G.model.goto(i); U.closePopovers(); };
      grid.append(b);
      requestAnimationFrame(() => {
        const { w } = G.paper.pageSize(pg.paper);
        const c = G.render.renderPage(pg, 300 / w);
        c.style.width = '100%'; c.style.height = 'auto';
        tw.append(c);
      });
    });
    grid.append(h('button', { class: 'thumb add', onclick: () => { U.addPage(); U.closePopovers(); } }, h('div', { class: 'tw' }, iconEl('plus')), h('small', null, 'Add page')));
    el.append(head, h('div', { class: 'pop-body' }, actions, grid));
  }

  U.addPage = function () {
    const d = G.model.doc, page = G.model.newPage(G.model.page().paper);
    G.history.run({ t: 'pageAdd', page, index: d.current + 1, prev: d.current });
    G.toast(`Page ${d.current + 1} added`);
  };
  U.duplicatePage = function () {
    const d = G.model.doc, src = G.model.page(), page = G.clone(src);
    page.id = G.uid(); page.items.forEach((it) => { it.id = G.uid(); });
    G.history.run({ t: 'pageAdd', page, index: d.current + 1, prev: d.current });
    G.toast('Page duplicated');
  };
  U.deletePage = function () {
    const d = G.model.doc;
    if (d.pages.length === 1) { G.toast('This is the only page — use Clear page instead'); return; }
    const page = G.model.page();
    G.history.run({ t: 'pageRemove', page, index: d.current });
    G.toast('Page deleted', { action: { label: 'Undo', run: () => G.history.undo() }, ms: 4500 });
  };

  /* ---------------------------------------------------------- menus */
  function mi(icon, label, run, small, on) {
    return h('button', { class: `mi${on ? ' on' : ''}`, onclick: () => { U.closePopovers(); run(); } }, iconEl(icon), label, small ? h('small', null, small) : null);
  }
  function buildExportMenu(el) {
    el.innerHTML = '';
    el.append(
      h('div', { class: 'mh' }, 'Export'),
      mi('image', 'PNG image — this page', () => G.exporter.exportPNG()),
      mi('pdf', 'PDF — this page', () => G.exporter.exportPDF(false)),
      mi('pdf', 'PDF — all pages', () => G.exporter.exportPDF(true), `${G.model.doc.pages.length}`),
      h('hr'),
      mi('print', 'Print this page', () => G.exporter.print(false), 'Ctrl+P'),
      mi('print', 'Print all pages', () => G.exporter.print(true)),
      h('hr'),
      h('div', { class: 'mh' }, 'Project'),
      mi('save', 'Save project file', () => G.storage.downloadProject(), 'Ctrl+S'),
      mi('open', 'Open project file', () => $('#openFile').click(), 'Ctrl+O'));
  }
  function buildZoomMenu(el) {
    el.innerHTML = '';
    el.append(mi('fit', 'Fit page to screen', () => R().fit('page'), 'Ctrl+0'), mi('fit', 'Fit width', () => R().fit('width')));
    el.append(h('hr'));
    [0.5, 0.75, 1, 1.5, 2, 3, 4].forEach((z) => el.append(mi('zoomIn', `${z * 100}%`, () => zoomTo(z), z === 1 ? 'Ctrl+1' : null, Math.abs(R().view.zoom - z) < 0.01)));
  }
  function zoomTo(z) { R().zoomAt(z / R().view.zoom, R().cssW / 2, R().cssH / 2); }
  function buildShapeMenu(el) {
    el.innerHTML = '';
    const c = S().tools.shape;
    [['rect', 'Rectangle', 'R'], ['ellipse', 'Circle / ellipse', 'O'], ['triangle', 'Triangle', '']].forEach(([k, n, key]) =>
      el.append(mi(k, n, () => { c.kind = k; G.saveSettings(); U.setTool('shape'); renderRail(); }, key, c.kind === k)));
  }

  /* ------------------------------------------------------------ settings */
  function buildSettings(el) {
    const st = S();
    el.innerHTML = '';
    const head = h('div', { class: 'pop-head' },
      h('div', null, h('h2', null, 'Input & writing'), h('p', null, 'Tune palm rejection and ink for your device')),
      h('button', { class: 'tbtn x', 'aria-label': 'Close', onclick: () => U.closePopovers() }, iconEl('close')));
    const body = h('div', { class: 'pop-body' });
    const detected = G.input.penSeen;
    body.append(h('div', { class: 'set-row' }, h('div', null, 'Stylus', h('span', { class: 'sub' }, detected ? 'A pen/stylus has been used on this board.' : 'Touch the board with your pen to detect it.')),
      h('span', { class: `status-pill${detected ? ' ok' : ''}` }, detected ? 'Detected ✓' : 'Not detected yet')));
    body.append(h('div', { class: 'set-sec' }, 'Who can draw'));
    const modes = [
      ['auto', 'Pen first', 'Fingers draw until a stylus is detected, then fingers only pan & zoom. Best for touchscreen laptops.', true],
      ['pen', 'Stylus only', 'Only the pen (and mouse) draws. Fingers and palms never draw — they pan & zoom.'],
      ['touch', 'Finger & stylus', 'Fingers draw too. Touches are still ignored while the pen is writing or hovering.'],
      ['mouse', 'Mouse only', 'Only a mouse or touchpad draws. Touch and pen input are ignored.'],
    ];
    modes.forEach(([v, n, d, rec]) => {
      const r = h('input', { type: 'radio', name: 'inputMode', value: v }); r.checked = st.inputMode === v;
      const opt = h('label', { class: `opt${st.inputMode === v ? ' on' : ''}` }, r, h('div', null, h('b', null, n, rec ? h('span', { class: 'rec' }, 'Recommended') : null), h('span', null, d)));
      r.onchange = () => { st.inputMode = v; G.saveSettings(); $$('.opt', body).forEach((o) => o.classList.toggle('on', o.contains(r) && r.checked)); };
      body.append(opt);
    });
    body.append(h('div', { class: 'set-sec' }, 'Palm rejection'));
    const row = (title, sub, ctrl) => h('div', { class: 'set-row' }, h('div', null, title, h('span', { class: 'sub' }, sub)), ctrl);
    body.append(row('Ignore large contacts', 'Touches wider than this are treated as a palm (if your screen reports contact size)',
      slider({ min: 0, max: 140, step: 2, value: st.palmSize, fmt: (v) => (v ? v + 'px' : 'Off'), onInput: (v) => { st.palmSize = v; G.saveSettings(); } })));
    body.append(row('Pen guard time', 'Ignore touches while the pen hovers and for this long after lifting it',
      slider({ min: 0, max: 1500, step: 50, value: st.penGuardMs, fmt: (v) => (v ? v + 'ms' : 'Off'), onInput: (v) => { st.penGuardMs = v; G.saveSettings(); } })));
    body.append(h('div', { class: 'set-sec' }, 'Ink'));
    body.append(row('Smoothing', 'Removes hand jitter; higher is smoother but slightly softer corners',
      slider({ min: 0, max: 1, step: 0.05, value: st.smoothing, fmt: (v) => (v ? Math.round(v * 100) + '%' : 'Off'), onInput: (v) => { st.smoothing = v; G.saveSettings(); } })));
    body.append(row('Pen pressure', 'Vary pen thickness with stylus pressure', toggle('', st.penPressure, (v) => { st.penPressure = v; G.saveSettings(); renderContext(); })));
    body.append(row('Low-latency ink', 'Draw a short predicted tip ahead of the pen (Chrome/Edge)', toggle('', st.prediction, (v) => { st.prediction = v; G.saveSettings(); })));
    body.append(row('Stylus eraser', 'Flip the pen or hold its eraser button to erase', toggle('', st.stylusEraser, (v) => { st.stylusEraser = v; G.saveSettings(); })));
    body.append(h('div', { class: 'set-sec' }, 'Test your device'));
    body.append(h('div', { class: 'set-row' }, h('div', null, 'Input diagnostics', h('span', { class: 'sub' }, 'Shows exactly what your browser reports for pen, touch and palm contacts, and why each was accepted or rejected.')),
      h('button', { class: 'chip', onclick: () => { U.closePopovers(); U.toggleDiag(true); } }, iconEl('activity'), 'Open')));
    body.append(h('div', { class: 'set-sec' }, 'Keyboard shortcuts'));
    const keys = [['Pen / Pencil / Brush', 'P N B'], ['Highlighter', 'H'], ['Eraser (press again: switch mode)', 'E'], ['Select / Pan', 'V G'], ['Line / Arrow / Shapes', 'L A S'], ['Rectangle / Ellipse', 'R O'], ['Text / Laser', 'T K'], ['Colours', '1 – 9'], ['Thinner / thicker', '[ ]'], ['Undo / Redo', 'Ctrl+Z  Ctrl+Y'], ['Delete / Duplicate selection', 'Del  Ctrl+D'], ['Previous / next page', 'PgUp PgDn'], ['Zoom', 'Ctrl+ Ctrl− Ctrl+0'], ['Present mode', 'F · Esc to exit']];
    const kl = h('div', { class: 'kbd-list' });
    keys.forEach(([a, b]) => kl.append(h('span', null, a), h('span', null, ...b.split(/\s{2}|\s(?=[^+−])/).map((k) => h('kbd', { style: 'margin-left:4px' }, k)))));
    body.append(kl);
    el.append(head, body);
  }

  /* ---------------------------------------------------------- diagnostics */
  let diagRaf = 0;
  U.toggleDiag = function (on) {
    const el = $('#diag');
    on = on == null ? el.hidden : on;
    el.hidden = !on;
    G.input.logOn = on;
    if (on) { G.input.log = []; G.input.stats = {}; renderDiag(); }
  };
  function renderDiag() {
    const el = $('#diag');
    if (el.hidden) return;
    const L = G.input.log;
    const types = new Set(L.map((r) => r.type));
    el.innerHTML = '';
    const close = h('button', { onclick: () => U.toggleDiag(false) }, 'Close');
    const clear = h('button', { onclick: () => { G.input.log = []; G.input.stats = {}; renderDiag(); } }, 'Clear');
    el.append(h('header', null, h('b', null, 'Input diagnostics'), h('span', null, `mode: ${S().inputMode} · stylus ${G.input.penSeen ? 'detected' : 'not detected'}`), clear, close));
    const tb = h('table');
    tb.append(h('tr', null, ...['event', 'type', 'id', 'pressure', 'size w×h', 'tilt', 'btn', 'Hz', 'decision'].map((t) => h('th', null, t))));
    L.forEach((r) => tb.append(h('tr', null, h('td', null, r.t), h('td', null, r.type), h('td', null, r.id), h('td', null, r.p), h('td', null, `${r.w}×${r.h}`), h('td', null, r.tilt), h('td', null, r.btn), h('td', null, r.hz || ''),
      h('td', { class: /REJECT|discard/.test(r.verdict) ? 'rej' : /DRAW|commit/.test(r.verdict) ? 'draw' : '' }, r.verdict))));
    el.append(h('div', { class: 'rows' }, L.length ? tb : h('div', { style: 'padding:14px;color:#9aa0b4' }, 'Write, touch or rest your palm on the board — every pointer event and the palm-rejection decision appears here.')));
    let tip = 'Tip: rest your palm while writing. If palm contacts show as “touch” with a large size, lower “Ignore large contacts” below that size.';
    if (types.has('touch') && !types.has('pen') && G.input.penSeen === false) tip = 'Only touch input seen so far. If your stylus also shows as “touch”, the browser cannot tell pen from finger — use “Stylus only” mode only if the pen reports as “pen”.';
    if (types.has('pen')) tip = 'Your stylus reports as a real pen ✓ — Pen-first / Stylus-only modes will reliably ignore palms and fingers.';
    el.append(h('div', { class: 'summary' }, tip));
  }
  G.on('inputlog', () => { if (!diagRaf) diagRaf = requestAnimationFrame(() => { diagRaf = 0; renderDiag(); }); });

  /* ------------------------------------------------------------- modal */
  U.confirm = function ({ title, text, actions }) {
    const m = $('#modal'), box = $('.modal', m);
    box.innerHTML = '';
    const close = () => { m.hidden = true; };
    const acts = h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: close }, 'Cancel'));
    actions.forEach((a) => acts.append(h('button', { class: `btn ${a.cls || ''}`, onclick: () => { close(); a.run(); } }, a.label)));
    box.append(h('h3', null, title), h('p', null, text), acts);
    m.hidden = false;
    m.onclick = (e) => { if (e.target === m) close(); };
    setTimeout(() => { const b = acts.lastChild; b && b.focus(); }, 30);
  };
  U.confirmClear = function () {
    const page = G.model.page(), multi = G.model.doc.pages.length > 1;
    if (!page.items.length && !multi) { G.toast('This page is already empty'); return; }
    const acts = [];
    if (multi) acts.push({ label: 'Clear all pages', cls: '', run: () => clearPages(G.model.doc.pages) });
    if (page.items.length) acts.push({ label: 'Clear this page', cls: 'danger', run: () => clearPages([page]) });
    U.confirm({ title: 'Clear drawings?', text: 'All ink, shapes and text will be removed. The paper style stays. You can undo this.', actions: acts });
  };
  function clearPages(pages) {
    const ops = pages.filter((p) => p.items.length).map((p) => ({ t: 'remove', pageId: p.id, items: p.items.map((item, index) => ({ item, index })) }));
    if (!ops.length) return;
    G.history.run(ops.length === 1 ? ops[0] : { t: 'batch', ops });
    G.tools.select.clear();
    G.toast(pages.length > 1 ? 'All pages cleared' : 'Page cleared', { action: { label: 'Undo', run: () => G.history.undo() }, ms: 4500 });
  }

  /* --------------------------------------------------------- text editor */
  let textState = null;
  U.textOpen = () => !!textState;
  U.editText = function (item, x, y) {
    U.commitText();
    const c = S().tools.text;
    const ed = $('#textEditor');
    textState = item
      ? { item, x: item.x, y: item.y, size: item.size, font: item.font, color: item.color, orig: item.text }
      : { item: null, x, y, size: c.size, font: c.font, color: c.color, orig: '' };
    if (item) { R().hidden.add(item.id); R().invalidate('ink'); }
    ed.value = textState.orig;
    ed.hidden = false;
    positionEditor();
    setTimeout(() => { ed.focus(); ed.setSelectionRange(ed.value.length, ed.value.length); }, 0);
  };
  function positionEditor() {
    if (!textState) return;
    const ed = $('#textEditor'), z = R().view.zoom, t = textState;
    const [sx, sy] = R().toScreen(t.x, t.y);
    ed.style.left = sx - 3 + 'px'; ed.style.top = sy - 2 + 'px';
    ed.style.font = G.geom.textFont({ size: t.size * z, font: t.font });
    ed.style.lineHeight = '1.28';
    ed.style.color = t.color;
    const lines = ed.value.split('\n');
    const m = G.geom.textLayout({ text: ed.value || 'M', size: t.size, font: t.font });
    ed.style.width = Math.max(60, m.w * z + 24) + 'px';
    ed.style.height = Math.max(1, lines.length) * t.size * 1.28 * z + 6 + 'px';
  }
  U.commitText = function (cancel) {
    if (!textState) return;
    const ed = $('#textEditor'), t = textState; textState = null;
    const text = ed.value.replace(/\s+$/, '');
    ed.hidden = true; ed.blur();
    const page = G.model.page();
    if (t.item) {
      R().hidden.delete(t.item.id);
      if (cancel || text === t.orig) { R().invalidate('ink'); return; }
      if (!text) {
        const index = page.items.indexOf(t.item);
        if (index >= 0) G.history.run({ t: 'remove', pageId: page.id, items: [{ item: t.item, index }] });
      } else {
        const before = G.clone(t.item), after = G.clone(t.item); after.text = text;
        G.history.run({ t: 'modify', pageId: page.id, before: [before], after: [after] });
      }
      R().invalidate('ink');
      return;
    }
    if (cancel || !text) return;
    const item = { id: G.uid(), type: 'text', x: Math.round(t.x * 100) / 100, y: Math.round(t.y * 100) / 100, text, color: t.color, size: t.size, font: t.font, masks: [] };
    G.history.run({ t: 'add', pageId: page.id, items: [{ item, index: page.items.length }] });
  };

  /* --------------------------------------------------------- selection bar */
  function updateSelBar() {
    const bar = $('#selBar'), sel = G.tools.select;
    if (S().tool !== 'select' || !sel.box || R().drag) { bar.hidden = true; return; }
    const b = sel.box, [x0, y0] = R().toScreen(b.x0, b.y0), [x1, y1] = R().toScreen(b.x1, b.y1);
    bar.innerHTML = '';
    bar.append(
      h('button', { 'data-tip': 'Duplicate', 'data-key': 'Ctrl+D', onclick: () => sel.duplicate() }, iconEl('copy')),
      h('button', { class: 'danger', 'data-tip': 'Delete', 'data-key': 'Del', onclick: () => sel.remove() }, iconEl('trash')),
      h('button', { 'data-tip': 'Deselect', 'data-key': 'Esc', onclick: () => sel.clear() }, iconEl('close')));
    bar.hidden = false;
    let top = y0 - 16;
    if (top < 120) top = y1 + 16 + 44;
    bar.style.left = G.clamp((x0 + x1) / 2, 80, R().cssW - 80) + 'px';
    bar.style.top = top + 'px';
  }
  G.on('selection', () => { updateSelBar(); if (S().tool === 'select') renderContext(); });
  G.on('view', () => { updateSelBar(); positionEditor(); updateZoomLabel(); });

  /* ----------------------------------------------------------- top bar */
  function updateHistoryBtns() {
    $('#undoBtn').disabled = !G.history.undoStack.length;
    $('#redoBtn').disabled = !G.history.redoStack.length;
  }
  function updatePageNav() {
    const d = G.model.doc;
    $('#pageLabel').textContent = `${d.current + 1} / ${d.pages.length}`;
    $('#prevPage').disabled = d.current === 0;
    $('#nextPage').disabled = d.current === d.pages.length - 1;
    updatePaperChip();
    if (U.dockSync) U.dockSync();
  }
  function updatePaperChip() {
    const p = G.model.page().paper, t = G.paper.byId[p.template];
    $('#paperName').textContent = t ? t.name : 'Paper';
    const chip = $('#paperChip');
    let cv = chip.querySelector('canvas');
    if (!cv) { cv = document.createElement('canvas'); chip.append(cv); }
    G.paper.preview(cv, p, p.kind === 'fourline' ? 0.3 : 0.45);
  }
  function updateZoomLabel() { $('#zoomLabel').textContent = Math.round(R().view.zoom * 100) + '%'; }
  U.updateAll = function () { updateHistoryBtns(); updatePageNav(); updateZoomLabel(); renderRail(); renderContext(); updateCursor(); };
  U.updatePaperChip = updatePaperChip;

  G.on('history', updateHistoryBtns);
  G.on('page', updatePageNav);
  G.on('doc', updatePageNav);
  G.on('paperlive', updatePaperChip);
  G.on('savestatus', (s) => {
    const el = $('#saveState');
    el.className = `save-state ${s}`;
    el.querySelector('span').textContent = s === 'saving' ? 'Saving…' : s === 'error' ? 'Not saved' : 'Saved';
  });

  /* ------------------------------------------------------------ present */
  U.present = function (on) {
    on = on == null ? !document.body.classList.contains('present') : on;
    document.body.classList.toggle('present', on);
    U.closePopovers();
    if (on) {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      U.dockSync();
      fadeDockSoon();
    } else if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    setTimeout(() => R().fit('page'), 320);
  };
  let fadeT;
  function fadeDockSoon() { document.body.classList.remove('dock-faded'); clearTimeout(fadeT); fadeT = setTimeout(() => document.body.classList.add('dock-faded'), 3500); }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('present')) U.present(false); });
  U.dockSync = function () {
    const dock = $('#presentDock');
    if (!document.body.classList.contains('present')) return;
    dock.innerHTML = '';
    const tb = (id, icon, name) => h('button', { class: `rbtn${S().tool === id ? ' on' : ''}`, 'data-tip': name, onclick: () => { U.setTool(id); fadeDockSoon(); } }, iconEl(icon));
    dock.append(tb('pen', 'pen', 'Pen'), tb('highlighter', 'highlighter', 'Highlighter'), tb('eraser', 'eraser', 'Eraser'), tb('laser', 'laser', 'Laser'), tb('hand', 'hand', 'Pan'));
    dock.append(h('div', { class: 'dsep' }));
    ['#1f2433', '#2563eb', '#dc2626', '#16a34a'].forEach((c) => {
      const t = ['pen', 'pencil', 'brush'].includes(S().tool) ? S().tool : 'pen';
      dock.append(h('button', { class: `sw${S().tools[t].color === c ? ' on' : ''}`, style: `background:${c}`, onclick: () => { S().tools[t].color = c; G.saveSettings(); if (S().tool !== t) U.setTool(t); else U.dockSync(); fadeDockSoon(); } }));
    });
    dock.append(h('div', { class: 'dsep' }));
    const d = G.model.doc;
    dock.append(
      h('button', { class: 'rbtn', 'data-tip': 'Undo', onclick: () => G.history.undo() }, iconEl('undo')),
      h('button', { class: 'rbtn', 'data-tip': 'Previous page', disabled: d.current === 0, onclick: () => G.model.goto(d.current - 1) }, iconEl('prev')),
      h('span', { class: 'cb-hint', style: 'min-width:38px;text-align:center' }, `${d.current + 1}/${d.pages.length}`),
      h('button', { class: 'rbtn', 'data-tip': 'Next page (adds one at the end)', onclick: () => { if (d.current === d.pages.length - 1) U.addPage(); else G.model.goto(d.current + 1); } }, iconEl('next')),
      h('div', { class: 'dsep' }),
      h('button', { class: 'rbtn', 'data-tip': 'Exit present mode (Esc)', onclick: () => U.present(false) }, iconEl('exitPresent')));
  };
  $('#presentDock').addEventListener('pointerenter', fadeDockSoon);

  /* ------------------------------------------------------------ tooltips */
  const tipEl = $('#tooltip');
  let tipT;
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest && e.target.closest('[data-tip]');
    clearTimeout(tipT);
    if (!t || e.pointerType === 'touch') { tipEl.hidden = true; return; }
    tipT = setTimeout(() => {
      tipEl.innerHTML = '';
      tipEl.append(t.dataset.tip);
      if (t.dataset.key) tipEl.append(h('kbd', null, t.dataset.key));
      tipEl.hidden = false;
      const r = t.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
      const inRail = t.closest('.toolrail') && W > 860;
      let x, y;
      if (inRail) { x = r.right + 10; y = r.top + r.height / 2 - tipEl.offsetHeight / 2; }
      else if (t.closest('.contextbar, .present-dock, .toolrail')) { x = r.left + r.width / 2 - tipEl.offsetWidth / 2; y = r.top - tipEl.offsetHeight - 8; }
      else { x = r.left + r.width / 2 - tipEl.offsetWidth / 2; y = r.bottom + 8; }
      tipEl.style.left = G.clamp(x, 6, W - tipEl.offsetWidth - 6) + 'px';
      tipEl.style.top = G.clamp(y, 6, H - tipEl.offsetHeight - 6) + 'px';
    }, 380);
  });
  document.addEventListener('pointerdown', () => { clearTimeout(tipT); tipEl.hidden = true; }, true);

  /* ------------------------------------------------------------ keyboard */
  function onKey(e) {
    const tag = (e.target.tagName || '').toLowerCase();
    if (e.target.id === 'textEditor') {
      if (e.key === 'Escape') { e.preventDefault(); U.commitText(true); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); U.commitText(); }
      return;
    }
    if (tag === 'input' && !['range', 'checkbox', 'radio', 'color'].includes(e.target.type)) return;
    if (tag === 'textarea' || tag === 'select') return;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod) {
      if (k === 'z') { e.preventDefault(); e.shiftKey ? G.history.redo() : G.history.undo(); }
      else if (k === 'y') { e.preventDefault(); G.history.redo(); }
      else if (k === 's') { e.preventDefault(); G.storage.downloadProject(); }
      else if (k === 'o') { e.preventDefault(); $('#openFile').click(); }
      else if (k === 'p') { e.preventDefault(); G.exporter.print(false); }
      else if (k === 'd') { e.preventDefault(); G.tools.select.duplicate(); }
      else if (k === 'a') { e.preventDefault(); U.setTool('select'); G.tools.select.set(G.model.page().items.map((i) => i.id)); }
      else if (k === '=' || k === '+') { e.preventDefault(); R().zoomAt(1.2, R().cssW / 2, R().cssH / 2); }
      else if (k === '-') { e.preventDefault(); R().zoomAt(1 / 1.2, R().cssW / 2, R().cssH / 2); }
      else if (k === '0') { e.preventDefault(); R().fit('page'); }
      else if (k === '1') { e.preventDefault(); zoomTo(1); }
      return;
    }
    if (e.altKey) {
      if (k === 'arrowright') { e.preventDefault(); G.model.goto(G.model.doc.current + 1); }
      if (k === 'arrowleft') { e.preventDefault(); G.model.goto(G.model.doc.current - 1); }
      return;
    }
    if (e.key === ' ' && !e.repeat) { G.input.spaceDown = true; $('#stage').dataset.cursor = 'grab'; e.preventDefault(); return; }
    const map = { v: 'select', g: 'hand', p: 'pen', n: 'pencil', b: 'brush', h: 'highlighter', l: 'line', a: 'arrow', s: 'shape', t: 'text', k: 'laser' };
    if (map[k]) { U.setTool(map[k]); return; }
    if (k === 'e') {
      if (S().tool === 'eraser') { const c = S().tools.eraser; c.mode = c.mode === 'pixel' ? 'stroke' : 'pixel'; G.saveSettings(); renderContext(); G.toast(c.mode === 'pixel' ? 'Pixel eraser' : 'Whole-stroke eraser', { ms: 1000 }); }
      else U.setTool('eraser');
      return;
    }
    if (k === 'r' || k === 'o') { S().tools.shape.kind = k === 'r' ? 'rect' : 'ellipse'; U.setTool('shape'); return; }
    if (k === 'f') { U.present(); return; }
    if (e.key === 'Escape') {
      if (!$('#modal').hidden) { $('#modal').hidden = true; return; }
      if (U.closePopovers()) return;
      if (!$('#diag').hidden) { U.toggleDiag(false); return; }
      if (G.tools.select.ids.size) { G.tools.select.clear(); return; }
      if (document.body.classList.contains('present')) U.present(false);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') { if (G.tools.select.ids.size) { e.preventDefault(); G.tools.select.remove(); } return; }
    if (e.key === 'PageDown') { e.preventDefault(); G.model.goto(G.model.doc.current + 1); return; }
    if (e.key === 'PageUp') { e.preventDefault(); G.model.goto(G.model.doc.current - 1); return; }
    if (e.key === '[' || e.key === ']') {
      const t = S().tool, c = S().tools[t === 'eraser' ? 'eraser' : t];
      if (!c) return;
      const key = t === 'eraser' ? 'size' : t === 'text' ? 'size' : 'w';
      if (c[key] == null) return;
      const f = e.key === ']' ? 1.2 : 1 / 1.2, rg = RANGES[t] || [4, 140];
      c[key] = Math.round(G.clamp(c[key] * f, rg[0], rg[1]) * 2) / 2;
      G.saveSettings(); renderContext();
      return;
    }
    if (/^[1-9]$/.test(e.key)) {
      const t = S().tool, c = S().tools[t];
      if (t === 'select') { G.tools.select.applyStyle({ color: COLORS[+e.key - 1][0] }); return; }
      const list = t === 'highlighter' ? HIGHLIGHT : t === 'laser' ? LASER : COLORS;
      const col = list[+e.key - 1];
      if (c && c.color != null && col) { c.color = col[0]; G.saveSettings(); renderContext(); renderRail(); }
    }
  }
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', (e) => { if (e.key === ' ') { G.input.spaceDown = false; updateCursor(); } });

  /* ------------------------------------------------------------- wiring */
  U.init = function () {
    const ic = (id, name) => { const b = $('#' + id); b.insertBefore(iconEl(name), b.firstChild); };
    ic('undoBtn', 'undo'); ic('redoBtn', 'redo'); ic('prevPage', 'prev'); ic('nextPage', 'next'); ic('addPage', 'plus');
    ic('orientBtn', 'orient'); ic('zoomOut', 'zoomOut'); ic('zoomIn', 'zoomIn'); ic('fitBtn', 'fit');
    ic('openBtn', 'open'); ic('saveBtn', 'save'); ic('clearBtn', 'trash'); ic('presentBtn', 'present'); ic('settingsBtn', 'settings');
    $('#exportBtn .ic-slot').replaceWith(iconEl('export'));
    $('#pagesBtn').insertBefore(iconEl('pages'), $('#pagesBtn').firstChild);

    $('#undoBtn').onclick = () => G.history.undo();
    $('#redoBtn').onclick = () => G.history.redo();
    $('#prevPage').onclick = () => G.model.goto(G.model.doc.current - 1);
    $('#nextPage').onclick = () => G.model.goto(G.model.doc.current + 1);
    $('#addPage').onclick = () => U.addPage();
    $('#pagesBtn').onclick = (e) => togglePopover('pagesPanel', e.currentTarget);
    $('#paperBtn').onclick = (e) => togglePopover('paperPanel', e.currentTarget);
    $('#orientBtn').onclick = () => {
      const p = G.model.page().paper;
      setPaper((pp) => { pp.orientation = p.orientation === 'portrait' ? 'landscape' : 'portrait'; });
      G.toast(G.model.page().paper.orientation === 'portrait' ? 'Portrait page' : 'Landscape page', { ms: 1200 });
    };
    $('#zoomIn').onclick = () => R().zoomAt(1.25, R().cssW / 2, R().cssH / 2);
    $('#zoomOut').onclick = () => R().zoomAt(1 / 1.25, R().cssW / 2, R().cssH / 2);
    $('#zoomBtn').onclick = (e) => togglePopover('zoomMenu', e.currentTarget);
    $('#fitBtn').onclick = () => R().fit('page');
    $('#exportBtn').onclick = (e) => togglePopover('exportMenu', e.currentTarget);
    $('#saveBtn').onclick = () => G.storage.downloadProject();
    $('#openBtn').onclick = () => $('#openFile').click();
    $('#openFile').onchange = (e) => { const f = e.target.files[0]; if (f) G.storage.openProject(f); e.target.value = ''; };
    $('#clearBtn').onclick = () => U.confirmClear();
    $('#presentBtn').onclick = () => U.present(true);
    $('#settingsBtn').onclick = (e) => togglePopover('settingsPanel', e.currentTarget);
    $('#textEditor').addEventListener('input', positionEditor);
    $('#textEditor').addEventListener('blur', () => setTimeout(() => { if (textState && document.activeElement !== $('#textEditor')) U.commitText(); }, 0));
    U.updateAll();
  };

  U.COLORS = COLORS;
  G.ui = U;
})(window.G);
