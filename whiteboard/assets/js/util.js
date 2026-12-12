/* Glide whiteboard — shared utilities, event bus and icon set.
 * All modules attach to the single global namespace `G` (classic scripts, so the
 * app also works when opened directly from disk via file://). */
window.G = window.G || {};
(function (G) {
  'use strict';

  G.uid = () => Math.random().toString(36).slice(2, 9) + (Date.now() % 1e6).toString(36);
  G.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.now = () => performance.now();
  G.$ = (s, root) => (root || document).querySelector(s);
  G.$$ = (s, root) => Array.from((root || document).querySelectorAll(s));

  /** Deep clone that drops runtime caches (keys beginning with "_"). */
  G.strip = (k, v) => (k && k[0] === '_' ? undefined : v);
  G.clone = (o) => JSON.parse(JSON.stringify(o, G.strip));

  G.debounce = (fn, ms) => {
    let t;
    const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
    d.flush = (...a) => { clearTimeout(t); fn(...a); };
    return d;
  };

  /* ---------- tiny event bus ---------- */
  const handlers = {};
  G.on = (evt, fn) => { (handlers[evt] = handlers[evt] || []).push(fn); };
  G.emit = (evt, data) => { (handlers[evt] || []).forEach((fn) => fn(data)); };

  /* ---------- colour helpers ---------- */
  G.hexToRgb = (hex) => {
    let h = String(hex || '#000').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  G.luminance = (hex) => {
    const [r, g, b] = G.hexToRgb(hex).map((c) => {
      c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  G.isDark = (hex) => G.luminance(hex) < 0.18;
  G.rgba = (hex, a) => { const [r, g, b] = G.hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };

  /* ---------- toast ---------- */
  let toastTimer;
  G.toast = (msg, opts = {}) => {
    const el = document.getElementById('toast');
    if (!el) return;
    el.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = msg;
    el.appendChild(span);
    if (opts.action) {
      const b = document.createElement('button');
      b.textContent = opts.action.label;
      b.onclick = () => { opts.action.run(); el.classList.remove('show'); };
      el.appendChild(b);
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), opts.ms || 2200);
  };

  /* ---------- file download helper ---------- */
  G.download = (blob, name) => {
    const a = document.createElement('a');
    a.download = name;
    a.href = URL.createObjectURL(blob);
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };

  /* ---------- icons (24×24, stroke based) ---------- */
  G.icons = {
    select: '<path d="M5 3.5 18.5 10l-6 1.6L9.8 18 5 3.5Z"/><path d="m13 12.5 5 5"/>',
    hand: '<path d="M7 11.5V6.8a1.6 1.6 0 0 1 3.2 0V11"/><path d="M10.2 10.5V5.2a1.6 1.6 0 0 1 3.2 0v5.3"/><path d="M13.4 10.5V6.4a1.6 1.6 0 0 1 3.2 0v6.2"/><path d="M16.6 9.8a1.6 1.6 0 0 1 3.2 0v4.4a7 7 0 0 1-7 7h-1.1a6.4 6.4 0 0 1-5.2-2.7L3.6 14.7a1.6 1.6 0 0 1 2.5-2l.9 1"/>',
    pen: '<path d="m4 20 4.5-1 11-11a2.1 2.1 0 0 0-3-3l-11 11L4 20Z"/><path d="m14.5 6.5 3 3"/>',
    pencil: '<path d="M15.5 4.5 19.5 8.5 9 19l-5 1 1-5L15.5 4.5Z"/><path d="m13.5 6.5 4 4"/><path d="M5 15l4 4"/>',
    brush: '<path d="M9.5 14.5c-2.4 0-4 1.8-4 4 0 .9-.6 1.5-1.5 1.5 1.2 1.1 2.6 1.5 4 1.5 2.5 0 4-1.8 4-4.2"/><path d="m11 15 9-9.5a1.9 1.9 0 0 0-2.7-2.7L8.5 12.5"/><path d="m8.5 12.5 2.5 2.5"/>',
    highlighter: '<path d="m9 11-5 5v3h6l3-3"/><path d="m21 7.5-8 8.5-5-5 8.5-8a2.1 2.1 0 0 1 3 0l1.5 1.5a2.1 2.1 0 0 1 0 3Z"/>',
    eraser: '<path d="m7 21-4.3-4.3a1.5 1.5 0 0 1 0-2.1L13.6 3.7a1.5 1.5 0 0 1 2.1 0l4.6 4.6a1.5 1.5 0 0 1 0 2.1L10 21Z"/><path d="M21 21H7"/><path d="m5 12 7 7"/>',
    line: '<path d="M5 19 19 5"/>',
    arrow: '<path d="M5 19 19 5"/><path d="M10 5h9v9"/>',
    rect: '<rect x="4" y="5.5" width="16" height="13" rx="1.5"/>',
    ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="7"/>',
    triangle: '<path d="M12 4.5 20.5 19h-17L12 4.5Z"/>',
    shapes: '<rect x="3.5" y="12" width="8" height="8" rx="1"/><circle cx="16.5" cy="7.5" r="4"/><path d="m16.5 13.5 4 6.5h-8l4-6.5Z"/>',
    text: '<path d="M5 6.5V5h14v1.5"/><path d="M12 5v14"/><path d="M9 19h6"/>',
    laser: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    paper: '<path d="M6 3h9l4 4v14H6V3Z"/><path d="M15 3v4h4"/><path d="M9 11h7M9 14.5h7M9 18h4"/>',
    orient: '<rect x="3" y="7" width="12" height="14" rx="1.5"/><path d="M14 3h3a4 4 0 0 1 4 4v3"/><path d="m19 8 2 2 2-2"/>',
    save: '<path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M7 3v5h8V3"/><path d="M7 21v-7h10v7"/>',
    open: '<path d="M3 7V5a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v1"/><path d="M3 7h18l-2 12H5L3 7Z"/>',
    export: '<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 10.5v6M14 10.5v6"/>',
    present: '<rect x="2.5" y="4" width="19" height="12.5" rx="1.5"/><path d="M12 16.5V21M8 21h8"/><path d="m10 8.2 4.5 2.1L10 12.4V8.2Z"/>',
    exitPresent: '<path d="M9 3H5a2 2 0 0 0-2 2v4M21 9V5a2 2 0 0 0-2-2h-4M15 21h4a2 2 0 0 0 2-2v-4M3 15v4a2 2 0 0 0 2 2h4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
    zoomIn: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5M11 8v6M8 11h6"/>',
    zoomOut: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5M8 11h6"/>',
    fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3"/>',
    prev: '<path d="m15 18-6-6 6-6"/>',
    next: '<path d="m9 18 6-6-6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    pages: '<rect x="7" y="3" width="13" height="16" rx="1.5"/><path d="M4 7v12.5A1.5 1.5 0 0 0 5.5 21H16"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
    pdf: '<path d="M6 3h9l4 4v14H6V3Z"/><path d="M15 3v4h4"/><path d="M9 13h1.5a1.5 1.5 0 0 1 0 3H9v-3Zm0 3v2"/><path d="M13.5 13v5h1a2 2 0 0 0 2-2v-1a2 2 0 0 0-2-2h-1Z"/>',
    print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6v-7Z"/>',
    strokeErase: '<path d="M4 17c3-6 5-9 8-9s2 7 5 7 2.5-3 3-4"/><path d="m4 4 16 16" stroke-dasharray="2 3"/>',
    pixelErase: '<circle cx="12" cy="12" r="7" stroke-dasharray="2.4 2.4"/><circle cx="12" cy="12" r="1.2"/>',
    stylus: '<path d="m14 4 6 6-9.5 9.5L4 21l1.5-6.5L14 4Z"/><path d="m12 6 6 6"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    fill: '<path d="m19 11-8-8-8.5 8.5a2.1 2.1 0 0 0 0 3L7 19a2.1 2.1 0 0 0 3 0L19 11Z"/><path d="m5 2 5 5"/><path d="M2 13h15"/><path d="M22 20a2 2 0 1 1-4 0c0-1.6 2-3 2-3s2 1.4 2 3Z"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  };
  G.icon = (name, cls) =>
    `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${G.icons[name] || ''}</svg>`;
})(window.G);
