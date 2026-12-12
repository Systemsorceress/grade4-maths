/* Glide whiteboard — autosave (IndexedDB, localStorage fallback) and project files. */
(function (G) {
  'use strict';
  const DB = 'glide-whiteboard', STORE = 'docs', KEY = 'current', LS_KEY = 'glide.doc.backup';
  let dbp = null;

  function db() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('no indexedDB'));
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }
  async function idbPut(value) {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, KEY);
      tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
    });
  }
  async function idbGet() {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction(STORE, 'readonly');
      const r = tx.objectStore(STORE).get(KEY);
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }

  const serialize = () => JSON.stringify(Object.assign({}, G.model.doc, { savedAt: Date.now() }), G.strip);

  const S = { status: 'saved' };
  function setStatus(s) { S.status = s; G.emit('savestatus', s); }

  S.saveNow = async function () {
    const json = serialize();
    try { await idbPut(json); }
    catch (e) {
      try { localStorage.setItem(LS_KEY, json); }
      catch (e2) { setStatus('error'); return; }
    }
    // Small documents are mirrored to localStorage as a second safety net.
    if (json.length < 1.5e6) { try { localStorage.setItem(LS_KEY, json); } catch (e) { /* quota */ } }
    setStatus('saved');
  };
  const debounced = G.debounce(() => S.saveNow(), 700);
  S.schedule = () => { setStatus('saving'); debounced(); };

  S.restore = async function () {
    let json = null;
    try { json = await idbGet(); } catch (e) { json = null; }
    if (!json) { try { json = localStorage.getItem(LS_KEY); } catch (e) { json = null; } }
    if (!json || G.history.undoStack.length) return false;
    try {
      const doc = JSON.parse(json);
      // prefer whichever copy is newer
      try {
        const ls = localStorage.getItem(LS_KEY);
        if (ls) { const d2 = JSON.parse(ls); if ((d2.savedAt || 0) > (doc.savedAt || 0)) return G.model.load(d2); }
      } catch (e) { /* ignore */ }
      return G.model.load(doc);
    } catch (e) { return false; }
  };

  S.downloadProject = function () {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    G.download(new Blob([serialize()], { type: 'application/json' }), `whiteboard-${stamp}.glide.json`);
    G.toast('Project file saved — open it later with “Open”');
  };
  S.openProject = function (file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const doc = JSON.parse(r.result);
        if (!G.model.load(doc)) throw new Error('bad file');
        S.schedule();
        G.toast(`Opened “${file.name}” · ${doc.pages.length} page${doc.pages.length > 1 ? 's' : ''}`);
      } catch (e) { G.toast('That file is not a Glide whiteboard project'); }
    };
    r.readAsText(file);
  };

  // Save on every model change; flush when the tab is hidden or closed.
  G.on('change', () => S.schedule());
  G.on('page', () => S.schedule());
  G.on('doc', () => S.schedule());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') debounced.flush(); });
  window.addEventListener('pagehide', () => {
    try { localStorage.setItem(LS_KEY, serialize()); } catch (e) { /* quota */ }
  });

  G.storage = S;
})(window.G);
