/* Glide whiteboard — bootstrap and model → view wiring. */
(function (G) {
  'use strict';
  const R = G.render;
  const stage = document.getElementById('stage');

  function sizeKey(p) { const s = G.paper.pageSize(p); return s.w + 'x' + s.h; }
  let lastSize = null;

  /** Keep ink readable when switching between light and dark paper. */
  function adaptInk(paper) {
    const dark = G.paper.isDark(paper);
    let changed = false;
    ['pen', 'pencil', 'brush', 'line', 'arrow', 'shape', 'text'].forEach((k) => {
      const c = G.settings.tools[k];
      if (dark && G.luminance(c.color) < 0.04) { c.color = '#ffffff'; changed = true; }
      else if (!dark && G.luminance(c.color) > 0.9) { c.color = '#1f2433'; changed = true; }
    });
    if (changed) {
      G.saveSettings(); G.ui.updateAll();
      G.toast(dark ? 'Dark paper — ink switched to white' : 'Light paper — ink switched to black', { ms: 1800 });
    }
  }

  function onPaperChanged() {
    const page = G.model.page();
    G.settings.lastPaper = G.clone(page.paper); G.saveSettings();
    const k = sizeKey(page.paper);
    if (k !== lastSize) { lastSize = k; R.fit('page'); } else R.invalidate('all');
    G.ui.updatePaperChip();
    adaptInk(page.paper);
  }

  G.on('change', (e) => {
    if (e.paper) onPaperChanged();
    else if (!e.quiet) R.invalidate('ink');
    G.tools.select.refresh();
  });
  G.on('paperlive', () => {
    const k = sizeKey(G.model.page().paper);
    if (k !== lastSize) { lastSize = k; R.fit('page'); } else R.invalidate('bg');
  });
  G.on('page', () => {
    G.ui.commitText(); G.ui.commitPaper();
    G.tools.select.clear();
    R.hidden.clear(); R.live.laser = []; R.live.item = null;
    const k = sizeKey(G.model.page().paper);
    if (k !== lastSize) { lastSize = k; R.fit('page'); } else R.invalidate('all');
    if (!document.getElementById('paperPanel').hidden) G.ui.closePopovers();
  });
  G.on('doc', () => {
    lastSize = sizeKey(G.model.page().paper);
    R.fit('page');
    G.ui.updateAll();
  });

  async function boot() {
    R.init(stage);
    G.input.init(stage);
    G.ui.init();
    // If the user already started drawing while storage was loading, keep their work.
    const restored = G.history.undoStack.length ? false : await G.storage.restore();
    lastSize = sizeKey(G.model.page().paper);
    if (!restored) { R.fit('page'); G.ui.updateAll(); }
    if (restored) G.toast('Welcome back — your previous session was restored', { ms: 2400 });
    G.storage.schedule();
  }
  boot();
})(window.G);
