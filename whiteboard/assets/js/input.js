/* Glide whiteboard — pointer input router with software palm rejection.
 *
 * Rules (in order):
 *  1. Exactly ONE pointer may draw at a time (tracked by pointerId). Every move/up
 *     event from any other pointer is ignored for drawing.
 *  2. Pen beats touch: if a pen goes down while a touch stroke is in progress
 *     (palm landed first), the touch stroke is discarded. A touch stroke committed
 *     a moment before the pen arrived is retracted too.
 *  3. While a pen is drawing, hovering (in range) or was lifted < penGuardMs ago,
 *     every new touch is rejected.
 *  4. Touch contacts larger than palmSize (from PointerEvent width/height, where
 *     the hardware reports it) are rejected as palms.
 *  5. Input mode: auto (pen-first: touch draws until a stylus is detected, then
 *     touch pans/zooms), pen (stylus only), touch (finger & stylus), mouse (mouse only).
 *  6. Two fingers = pinch-zoom / pan. A young touch stroke turning into a pinch is
 *     discarded; fingers left down after a pinch never start drawing.
 *  7. pointercancel discards touch strokes (browser/OS took over) but keeps pen /
 *     mouse strokes; lostpointercapture always finishes the stroke cleanly.
 */
(function (G) {
  'use strict';
  const I = {
    active: null,           // {id, type, tool, t0, dist}
    touches: new Map(),     // touch id -> {x,y}
    rejected: new Map(),    // pointer id -> reason
    gesture: null, pan: null,
    lastPenT: -1e9, penSeen: false,
    spaceDown: false,
    lastTouchCommit: null,  // {op, t} for retroactive palm rejection
    log: [], logOn: false,
    stats: {},              // per pointer id: event rate
  };
  let stage;

  function logEvent(e, verdict) {
    if (!I.logOn) return;
    const s = I.stats[e.pointerId] || (I.stats[e.pointerId] = { n: 0, t0: e.timeStamp });
    I.log.unshift({
      t: e.type.replace('pointer', ''), type: e.pointerType, id: e.pointerId,
      p: +(e.pressure || 0).toFixed(2), w: Math.round(e.width || 0), h: Math.round(e.height || 0),
      tilt: `${e.tiltX | 0}/${e.tiltY | 0}`, btn: e.buttons, verdict, n: s.n,
      hz: s.n > 5 ? Math.round((s.n * 1000) / Math.max(1, e.timeStamp - s.t0)) : 0,
    });
    if (I.log.length > 40) I.log.length = 40;
    G.emit('inputlog');
  }

  function pos(e) {
    const r = G.render.stageRect;
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  }
  function makePt(e, type) {
    const { sx, sy } = pos(e);
    let p = e.pressure;
    if (type !== 'pen' || !(p > 0)) p = 0.5; // mouse & touch pressure is not meaningful
    return { sx, sy, p, t: e.timeStamp / 1000, type, tiltX: e.tiltX || 0, tiltY: e.tiltY || 0 };
  }

  /** Which pointer types may draw under the current input mode. */
  function mayDraw(type) {
    const m = G.settings.inputMode;
    if (m === 'mouse') return type === 'mouse';
    if (m === 'pen') return type === 'pen' || type === 'mouse';
    if (m === 'touch') return true;
    // auto / pen-first
    if (type === 'touch') return !I.penSeen;
    return true;
  }

  function capture(e) { try { stage.setPointerCapture(e.pointerId); } catch (err) { /* synthetic or gone */ } }
  function release(id) { try { if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id); } catch (err) { /* ignore */ } }

  function currentToolFor(e) {
    if (I.spaceDown || G.settings.tool === 'hand') return 'hand';
    // Pen eraser end (buttons bit 32) or eraser button → temporary eraser.
    if (e.pointerType === 'pen' && G.settings.stylusEraser && (e.buttons & 32 || e.button === 5)) return 'eraser';
    return G.settings.tool;
  }

  function cancelActive(reason) {
    if (!I.active) return;
    const a = I.active;
    G.tools.get(a.tool).cancel && G.tools.get(a.tool).cancel();
    release(a.id);
    I.rejected.set(a.id, reason);
    I.active = null;
  }

  function startGesture() {
    const [a, b] = [...I.touches.values()];
    I.pan = null;
    I.gesture = {
      d0: Math.max(10, Math.hypot(b.x - a.x, b.y - a.y)), m0: [(a.x + b.x) / 2, (a.y + b.y) / 2],
      v0: Object.assign({}, G.render.view),
    };
  }
  function updateGesture() {
    const t = [...I.touches.values()];
    if (t.length < 2 || !I.gesture) return;
    const [a, b] = t, g = I.gesture;
    const d = Math.max(10, Math.hypot(b.x - a.x, b.y - a.y)), m = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    const z = G.clamp(g.v0.zoom * (d / g.d0), G.render.MIN_ZOOM, G.render.MAX_ZOOM);
    const px = (g.m0[0] - g.v0.x) / g.v0.zoom, py = (g.m0[1] - g.v0.y) / g.v0.zoom;
    G.render.setView(z, m[0] - px * z, m[1] - py * z);
  }

  function onDown(e) {
    const type = e.pointerType || 'mouse', now = G.now();
    if (type === 'pen') { I.lastPenT = now; noteStylus(); }
    // A tap that closes a menu / finishes a text box must not also draw a dot.
    if (!I.active && G.ui && G.ui.interceptStageDown && G.ui.interceptStageDown(e)) {
      I.rejected.set(e.pointerId, 'ui'); logEvent(e, 'closed menu'); return;
    }

    // Middle mouse / Space → pan
    if (type === 'mouse' && (e.button === 1 || (I.spaceDown && e.button === 0))) {
      e.preventDefault(); capture(e);
      I.pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
      logEvent(e, 'pan'); return;
    }
    if (type === 'mouse' && e.button !== 0) { logEvent(e, 'ignored button'); return; }

    if (type === 'touch') {
      const thr = G.settings.palmSize;
      if (thr > 0 && (e.width > thr || e.height > thr)) { I.rejected.set(e.pointerId, 'palm size'); logEvent(e, 'REJECT palm (large contact)'); return; }
      if (I.active && I.active.type === 'pen') { I.rejected.set(e.pointerId, 'pen active'); logEvent(e, 'REJECT touch while pen writes'); return; }
      if (now - I.lastPenT < G.settings.penGuardMs) { I.rejected.set(e.pointerId, 'pen near'); logEvent(e, 'REJECT pen hovering / just lifted'); return; }
      I.touches.set(e.pointerId, pos2(e));
      capture(e);
      if (I.touches.size >= 2) {
        if (I.active && I.active.type === 'touch') {
          const young = now - I.active.t0 < 350 || I.active.dist < 24;
          if (young) { cancelActive('became pinch'); }
          else { I.touches.delete(e.pointerId); I.rejected.set(e.pointerId, 'extra finger'); logEvent(e, 'REJECT extra finger while writing'); return; }
        }
        if (I.touches.size === 2) startGesture();
        logEvent(e, 'pinch/pan'); return;
      }
      if (!mayDraw('touch') || currentToolFor(e) === 'hand') {
        I.pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
        logEvent(e, 'pan (touch navigates)'); return;
      }
    }

    if (type === 'pen') {
      if (I.active && I.active.type === 'touch') {
        cancelActive('palm (pen arrived)');
        logEvent(e, 'palm stroke discarded');
      }
      // A palm stroke committed just before the pen touched down is retracted.
      if (I.lastTouchCommit && now - I.lastTouchCommit.t < 500) {
        G.history.retract(I.lastTouchCommit.op);
        I.lastTouchCommit = null;
      }
      I.pan = null; I.gesture = null;
      I.touches.forEach((_, id) => I.rejected.set(id, 'pen arrived'));
      I.touches.clear();
    }
    if (I.active) { I.rejected.set(e.pointerId, 'another pointer drawing'); logEvent(e, 'REJECT second pointer'); return; }
    if (!mayDraw(type)) {
      if (type === 'pen') { logEvent(e, 'ignored (mouse-only mode)'); return; }
      I.pan = { id: e.pointerId, x: e.clientX, y: e.clientY }; logEvent(e, 'pan'); return;
    }

    const toolName = currentToolFor(e);
    if (toolName === 'hand') {
      e.preventDefault(); capture(e);
      I.pan = { id: e.pointerId, x: e.clientX, y: e.clientY }; logEvent(e, 'pan'); return;
    }
    e.preventDefault();
    capture(e);
    const pt = makePt(e, type);
    I.active = { id: e.pointerId, type, tool: toolName, t0: now, dist: 0, last: pt };
    logEvent(e, `DRAW (${toolName})`);
    G.tools.get(toolName).down(pt, e);
  }

  function pos2(e) { return { x: e.clientX - G.render.stageRect.left, y: e.clientY - G.render.stageRect.top }; }

  function onMove(e) {
    const type = e.pointerType || 'mouse';
    if (type === 'pen') I.lastPenT = G.now();
    if (I.rejected.has(e.pointerId)) return;
    if (I.touches.has(e.pointerId)) {
      I.touches.set(e.pointerId, pos2(e));
      if (I.gesture) { updateGesture(); return; }
    }
    if (I.pan && I.pan.id === e.pointerId) {
      G.render.panBy(e.clientX - I.pan.x, e.clientY - I.pan.y);
      I.pan.x = e.clientX; I.pan.y = e.clientY;
      return;
    }
    const a = I.active;
    if (a && a.id === e.pointerId) {
      e.preventDefault();
      const tool = G.tools.get(a.tool);
      let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
      if (!evs || !evs.length) evs = [e];
      if (I.logOn) { const s = I.stats[e.pointerId] || (I.stats[e.pointerId] = { n: 0, t0: e.timeStamp }); s.n += evs.length; }
      for (const ce of evs) {
        const pt = makePt(ce, type);
        a.dist += Math.hypot(pt.sx - a.last.sx, pt.sy - a.last.sy);
        a.last = pt;
        tool.move(pt, ce);
      }
      if (tool.predict && G.settings.prediction && type === 'pen' && e.getPredictedEvents) {
        tool.predict(e.getPredictedEvents().map((pe) => makePt(pe, type)));
      }
      return;
    }
    // Hover (mouse / pen in range): tool cursors such as the eraser ring.
    if (!a && (type === 'mouse' || type === 'pen')) {
      const t = G.tools.get(currentToolFor(e));
      if (t.hover) t.hover(makePt(e, type));
    }
  }

  function finish(e, cancelled) {
    const type = e.pointerType || 'mouse';
    if (type === 'pen') I.lastPenT = G.now();
    I.touches.delete(e.pointerId);
    if (I.gesture && I.touches.size < 2) {
      I.gesture = null;
      // Remaining finger must not start drawing or jump the view.
      I.touches.forEach((_, id) => I.rejected.set(id, 'after pinch'));
      I.touches.clear();
    }
    if (I.pan && I.pan.id === e.pointerId) { I.pan = null; release(e.pointerId); }
    if (I.rejected.has(e.pointerId)) { I.rejected.delete(e.pointerId); logEvent(e, 'rejected pointer ended'); return; }
    const a = I.active;
    if (!a || a.id !== e.pointerId) return;
    I.active = null;
    release(e.pointerId);
    const tool = G.tools.get(a.tool);
    if (cancelled && type === 'touch') { tool.cancel && tool.cancel(); logEvent(e, 'cancel → discarded'); return; }
    // cancel / blur events may carry bogus (0,0) coordinates — never add them as points
    const op = tool.up(cancelled || e.synthetic ? null : makePt(e, type), e);
    if (type === 'touch' && op) I.lastTouchCommit = { op, t: G.now() };
    logEvent(e, cancelled ? 'cancel → kept' : 'commit');
  }

  function onLeave(e) {
    if (!I.active && (e.pointerType === 'mouse' || e.pointerType === 'pen')) {
      const t = G.tools.get(G.settings.tool);
      if (t.leave) t.leave();
    }
  }

  let stylusToastShown = false;
  function noteStylus() {
    if (I.penSeen) return;
    I.penSeen = true;
    G.emit('stylus');
    if (G.settings.inputMode === 'auto' && !stylusToastShown) {
      stylusToastShown = true;
      G.toast('Stylus detected — pen-first mode: fingers now pan & zoom instead of drawing', { ms: 4200 });
    }
  }

  I.init = function (stageEl) {
    stage = stageEl;
    const opt = { passive: false };
    stage.addEventListener('pointerdown', onDown, opt);
    stage.addEventListener('pointermove', onMove, opt);
    stage.addEventListener('pointerup', (e) => finish(e, false), opt);
    stage.addEventListener('pointercancel', (e) => { logEvent(e, 'cancel'); finish(e, true); }, opt);
    stage.addEventListener('lostpointercapture', (e) => { if (I.active && I.active.id === e.pointerId) finish(e, false); });
    stage.addEventListener('pointerleave', onLeave);
    // Pen hover entering range counts as "pen nearby" for palm rejection.
    stage.addEventListener('pointerover', (e) => { if (e.pointerType === 'pen') { I.lastPenT = G.now(); noteStylus(); } });
    // Block browser gestures, long-press menus, text selection and drag images on the board.
    ['contextmenu', 'selectstart', 'dragstart', 'gesturestart', 'gesturechange'].forEach((t) => stage.addEventListener(t, (e) => e.preventDefault(), opt));
    stage.addEventListener('touchstart', (e) => e.preventDefault(), opt);
    stage.addEventListener('touchmove', (e) => e.preventDefault(), opt);
    stage.addEventListener('wheel', onWheel, opt);
    window.addEventListener('blur', () => { if (I.active) finish({ pointerId: I.active.id, pointerType: I.active.type, timeStamp: performance.now(), synthetic: true }, true); });
  };

  function onWheel(e) {
    e.preventDefault();
    const { sx, sy } = pos(e);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    if (e.ctrlKey || e.metaKey) G.render.zoomAt(Math.exp(-e.deltaY * unit * 0.0022), sx, sy);
    else if (e.shiftKey) G.render.panBy(-e.deltaY * unit, -e.deltaX * unit);
    else G.render.panBy(-e.deltaX * unit, -e.deltaY * unit);
  }

  I.resetPenDetection = () => { I.penSeen = false; stylusToastShown = false; };
  G.input = I;
})(window.G);
