/* Glide whiteboard — document model, command-based history and settings.
 *
 * History stores small reversible COMMANDS (add / remove / mask / modify / paper /
 * page ops), never canvas snapshots, so undo/redo stays fast regardless of how
 * much is drawn. Every document mutation goes through G.history.run(op). */
(function (G) {
  'use strict';

  /* ------------------------------------------------------------ settings */
  const DEFAULT_SETTINGS = {
    inputMode: 'auto',      // auto (pen-first) | pen | touch | mouse
    palmSize: 46,           // touch contacts wider/taller than this (CSS px) are palms; 0 = off
    penGuardMs: 450,        // ignore touches this long after pen hover / lift
    smoothing: 0.5,         // 0..1
    prediction: true,       // draw predicted pen points (live preview only)
    penPressure: false,     // pen tool: constant width by default
    stylusEraser: true,     // pen's eraser end / eraser button erases
    tool: 'pen',
    tools: {
      pen: { color: '#1f2433', w: 3 },
      pencil: { color: '#3f4452', w: 2.2, op: 0.88 },
      brush: { color: '#2563eb', w: 9, op: 1 },
      highlighter: { color: '#facc15', w: 20, op: 0.38 },
      line: { color: '#1f2433', w: 3, op: 1 },
      arrow: { color: '#dc2626', w: 3, op: 1 },
      shape: { color: '#2563eb', w: 3, op: 1, kind: 'rect', fill: false },
      text: { color: '#1f2433', size: 28, font: 'school' },
      eraser: { mode: 'pixel', size: 26 },
      laser: { color: '#ef4444' },
    },
    lastPaper: null,
  };
  const SKEY = 'glide.settings.v2';
  function loadSettings() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch (e) { s = {}; }
    const out = G.clone(DEFAULT_SETTINGS);
    Object.keys(s).forEach((k) => { if (k !== 'tools') out[k] = s[k]; });
    if (s.tools) Object.keys(out.tools).forEach((t) => Object.assign(out.tools[t], s.tools[t] || {}));
    return out;
  }
  G.settings = loadSettings();
  G.saveSettings = G.debounce(() => {
    try { localStorage.setItem(SKEY, JSON.stringify(G.settings)); } catch (e) { /* storage blocked */ }
  }, 300);

  /* ---------------------------------------------------------------- doc */
  function newPage(paper) {
    return { id: G.uid(), paper: G.clone(paper || G.settings.lastPaper || G.paper.fromTemplate('grid-m')), items: [] };
  }
  G.model = {
    doc: { version: 2, pages: [newPage()], current: 0 },
    newPage,
    page() { return this.doc.pages[this.doc.current]; },
    pageById(id) { return this.doc.pages.find((p) => p.id === id); },
    pageIndex(id) { return this.doc.pages.findIndex((p) => p.id === id); },
    item(page, id) { return page.items.find((i) => i.id === id); },
    load(doc) {
      if (!doc || !Array.isArray(doc.pages) || !doc.pages.length) return false;
      doc.pages.forEach((p) => {
        p.id = p.id || G.uid(); p.items = p.items || [];
        p.paper = Object.assign(G.paper.fromTemplate(p.paper && p.paper.template), p.paper || {});
      });
      doc.current = G.clamp(doc.current | 0, 0, doc.pages.length - 1);
      this.doc = doc;
      G.history.clear();
      G.emit('doc');
      return true;
    },
    goto(i) {
      i = G.clamp(i, 0, this.doc.pages.length - 1);
      if (i === this.doc.current) return;
      this.doc.current = i;
      G.emit('page');
    },
  };

  /* ------------------------------------------------------------ history */
  function insertSorted(page, entries) {
    entries.slice().sort((a, b) => a.index - b.index).forEach((e) => {
      page.items.splice(Math.min(e.index, page.items.length), 0, e.item);
    });
  }
  function removeIds(page, ids) {
    const set = new Set(ids);
    page.items = page.items.filter((i) => !set.has(i.id));
  }
  function replaceItems(page, snaps) {
    snaps.forEach((s) => {
      const idx = page.items.findIndex((i) => i.id === s.id);
      if (idx >= 0) page.items[idx] = G.clone(s);
    });
  }

  const OPS = {
    add: {
      apply(op, page) { insertSorted(page, op.items); },
      revert(op, page) { removeIds(page, op.items.map((e) => e.item.id)); },
    },
    remove: {
      apply(op, page) { removeIds(page, op.items.map((e) => e.item.id)); },
      revert(op, page) { insertSorted(page, op.items); },
    },
    mask: {
      apply(op, page) {
        op.entries.forEach((e) => { const it = G.model.item(page, e.id); if (it) { (it.masks = it.masks || []).push(e.mask); G.geom.invalidate(it); } });
      },
      revert(op, page) {
        op.entries.forEach((e) => {
          const it = G.model.item(page, e.id);
          if (it && it.masks) { it.masks = it.masks.filter((m) => m.id !== e.mask.id); G.geom.invalidate(it); }
        });
      },
    },
    modify: {
      apply(op, page) { replaceItems(page, op.after); },
      revert(op, page) { replaceItems(page, op.before); },
    },
    paper: {
      apply(op, page) { page.paper = G.clone(op.after); },
      revert(op, page) { page.paper = G.clone(op.before); },
    },
    pageAdd: {
      apply(op) { G.model.doc.pages.splice(op.index, 0, op.page); G.model.doc.current = op.index; },
      revert(op) {
        const d = G.model.doc; d.pages.splice(G.model.pageIndex(op.page.id), 1);
        d.current = G.clamp(op.prev, 0, d.pages.length - 1);
      },
    },
    pageRemove: {
      apply(op) {
        const d = G.model.doc; d.pages.splice(G.model.pageIndex(op.page.id), 1);
        d.current = G.clamp(op.index, 0, d.pages.length - 1);
      },
      revert(op) { G.model.doc.pages.splice(op.index, 0, op.page); G.model.doc.current = op.index; },
    },
    pageMove: {
      apply(op) { const d = G.model.doc; const [p] = d.pages.splice(op.from, 1); d.pages.splice(op.to, 0, p); d.current = op.to; },
      revert(op) { const d = G.model.doc; const [p] = d.pages.splice(op.to, 1); d.pages.splice(op.from, 0, p); d.current = op.from; },
    },
    batch: {
      apply(op) { op.ops.forEach((o) => exec(o, 'apply')); },
      revert(op) { op.ops.slice().reverse().forEach((o) => exec(o, 'revert')); },
    },
  };

  function exec(op, dir) {
    const page = op.pageId ? G.model.pageById(op.pageId) : null;
    if (op.pageId && !page) return;
    OPS[op.t][dir](op, page);
  }
  const isPageOp = (op) => op.t.startsWith('page') || (op.t === 'batch' && op.ops.some(isPageOp));

  const MAX = 400;
  G.history = {
    undoStack: [], redoStack: [],
    /** Apply a command and record it. opts.quiet → caller already updated the ink layer. */
    run(op, opts = {}) {
      exec(op, 'apply');
      this.undoStack.push(op);
      if (this.undoStack.length > MAX) this.undoStack.shift();
      this.redoStack.length = 0;
      this._changed(op, opts);
      return op;
    },
    undo() {
      const op = this.undoStack.pop();
      if (!op) return;
      this._focus(op);
      exec(op, 'revert');
      this.redoStack.push(op);
      this._changed(op, {});
    },
    redo() {
      const op = this.redoStack.pop();
      if (!op) return;
      this._focus(op);
      exec(op, 'apply');
      this.undoStack.push(op);
      this._changed(op, {});
    },
    /** Silently retract an op if it is still the latest (retroactive palm rejection). */
    retract(op) {
      if (this.undoStack[this.undoStack.length - 1] !== op) return false;
      this.undoStack.pop();
      exec(op, 'revert');
      this._changed(op, {});
      return true;
    },
    clear() { this.undoStack.length = 0; this.redoStack.length = 0; G.emit('history'); },
    _focus(op) {
      // Undoing something on another page brings that page into view first.
      const pid = op.pageId || (op.t === 'batch' && op.ops[0] && op.ops[0].pageId);
      if (pid && !isPageOp(op)) {
        const idx = G.model.pageIndex(pid);
        if (idx >= 0 && idx !== G.model.doc.current) G.model.goto(idx);
      }
    },
    _changed(op, opts) {
      G.emit('history');
      if (isPageOp(op)) G.emit('page');
      else G.emit('change', { op, quiet: !!opts.quiet, paper: op.t === 'paper' || (op.t === 'batch' && op.ops.some((o) => o.t === 'paper')) });
    },
  };
})(window.G);
