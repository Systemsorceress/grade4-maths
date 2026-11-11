/* =========================================================
   SUBTRACTION MASTER – Year 4
   Vanilla JS. Sections:
   1. Subtraction engine (pure, testable)
   2. Helpers, progress store, badges, toasts, confetti
   3. Notebook component (watch + try modes)
   4. Activities (take away, number line, difference, place value,
      blocks, inverse check, find the mistake, keywords,
      word-problem detective, practice levels, assessment, certificate)
   5. Deck navigation + init
   ========================================================= */
'use strict';

/* ---------- 1. ENGINE ---------- */
const PV = ['ones', 'tens', 'hundreds', 'thousands'];
const PVCAP = ['Ones', 'Tens', 'Hundreds', 'Thousands'];
const PVS = ['O', 'T', 'H', 'Th'];
const ONE = ['one', 'ten', 'hundred', 'thousand'];
const fmt = n => Number(n).toLocaleString('en-GB');

function digitsOf(n, len) {
  return String(n).padStart(len, '0').split('').reverse().map(Number); // index 0 = ones
}

/**
 * Solve a − b with the written column method (exchanging).
 * Returns a per-column plan (used by "Try it") and a list of
 * snapshot steps (used by "Watch"). hist[col] is the stack of
 * values written in that column: all but the last are crossed out.
 */
function solveSubtraction(a, b) {
  if (!(a >= b && b >= 0)) throw new Error('a must be >= b');
  const n = String(a).length, bl = String(b).length;
  const top = digitsOf(a, n), bot = digitsOf(b, n);
  const hist = top.map(d => [d]);
  const cur = k => hist[k][hist[k].length - 1];
  const result = a - b, rl = String(result).length;
  const ans = Array(n).fill(null);
  const steps = [], plan = [];
  const snap = (msg, o = {}) => steps.push(Object.assign({ hist: hist.map(h => h.slice()), ans: ans.slice(), msg }, o));

  snap(`Write <b>${fmt(a)}</b> on top and <b>${fmt(b)}</b> underneath, with every digit in its place-value column. Always start with the <b>ones</b>!`, { active: 0 });

  for (let i = 0; i < n; i++) {
    const col = { i, bot: bot[i], noBot: i >= bl, needs: false, lender: null, zero: false, chain: [], blank: i >= rl };
    if (cur(i) < bot[i]) {
      col.needs = true;
      snap(`<b>${PVCAP[i]}:</b> ${cur(i)} − ${bot[i]}. We can't take ${bot[i]} ${PV[i]} away from ${cur(i)} ${PV[i]}! We need to <b>exchange</b>.`, { active: i, warn: true });
      let j = i + 1;
      while (cur(j) === 0) j++;
      col.lender = j;
      col.zero = j > i + 1;
      if (col.zero) {
        snap(`Look next door at the ${PV[i + 1]}: there are <b>0 ${PV[i + 1]}</b>, so there is nothing to exchange there. Keep looking left to the <b>${PV[j]}</b>.`, { active: i, look: j, warn: true });
      }
      const from = cur(j);
      hist[j].push(from - 1);
      let m = `Exchange 1 ${ONE[j]} from the ${PV[j]}. Cross out <b>${from}</b> and write <b class="c-ex">${from - 1}</b> above it.`;
      col.chain.push({ col: j, to: from - 1, msg: m });
      snap(m, { active: i, look: j });
      for (let k = j - 1; k > i; k--) {
        hist[k].push(10);
        m = `1 ${ONE[k + 1]} = 10 ${PV[k]}. Cross out the <b>0</b> and write <b class="c-ex">10</b>.`;
        col.chain.push({ col: k, to: 10, msg: m });
        snap(m, { active: i, look: k });
        hist[k].push(9);
        m = `Now exchange 1 ${ONE[k]} from these 10 ${PV[k]}. Cross out <b>10</b> and write <b class="c-ex">9</b>.`;
        col.chain.push({ col: k, to: 9, msg: m });
        snap(m, { active: i, look: k });
      }
      const old = cur(i);
      hist[i].push(old + 10);
      m = `1 ${ONE[i + 1]} = 10 ${PV[i]}, so ${old} ${PV[i]} become <b>${old + 10} ${PV[i]}</b>. Cross out ${old} and write <b class="c-ex">${old + 10}</b>.`;
      col.chain.push({ col: i, to: old + 10, msg: m });
      snap(m, { active: i, look: i });
    }
    col.top = cur(i);
    col.digit = col.top - bot[i];
    ans[i] = col.blank ? '' : col.digit;
    if (col.blank) col.msg = `<b>${PVCAP[i]}:</b> ${col.top}${col.noBot ? ' and nothing to take away' : ' − ' + bot[i]} leaves 0. We don't write a 0 at the front of a number, so this space stays empty.`;
    else if (col.noBot) col.msg = `<b>${PVCAP[i]}:</b> there is nothing to take away, so the <b>${col.top}</b> comes straight down.`;
    else col.msg = `<b>${PVCAP[i]}:</b> ${col.top} − ${bot[i]} = <b class="c-ans">${col.digit}</b>. Write ${col.digit} in the ${PV[i]} column.`;
    snap(col.msg, { active: i, wrote: i });
    plan.push(col);
  }
  snap(`🎉 Finished! <b>${fmt(a)} − ${fmt(b)} = ${fmt(result)}</b>. Check: ${fmt(result)} + ${fmt(b)} = ${fmt(a)} ✓`, { done: true });
  return { a, b, n, bl, top, bot, result, plan, steps, finalHist: hist };
}

if (typeof module !== 'undefined') module.exports = { solveSubtraction, digitsOf };

/* ---------- 2. HELPERS / STORE ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const PRAISE = ['Brilliant!', 'Super!', 'Great work!', 'Fantastic!', 'Well done!', 'Excellent!', 'Amazing!'];
const parseNum = s => { const t = String(s).replace(/[,\s]/g, ''); return /^\d+$/.test(t) ? Number(t) : NaN; };
const isTouch = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

const STORE_KEY = 'subtraction-master-y4-v1';
const S = { name: '', stars: {}, acts: {}, badges: [], levels: {}, unlocked: {}, assess: null, seen: {} };
function loadStore() { try { const d = JSON.parse(localStorage.getItem(STORE_KEY)); if (d && typeof d === 'object') Object.assign(S, d); } catch (e) { /* storage unavailable */ } }
function saveStore() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
const totalStars = () => Object.values(S.stars).reduce((a, b) => a + b, 0);
const totalPoints = () => totalStars() * 10 + Object.values(S.acts).reduce((a, b) => a + b, 0);

function giveStars(key, n) {
  if (!key || !(n > (S.stars[key] || 0))) return;
  S.stars[key] = n; saveStore(); hud(true);
}
function giveAct(key, pts) {
  if (S.acts[key]) return false;
  S.acts[key] = pts; saveStore(); hud(true);
  return true;
}

const BADGES = {
  first: { icon: '✏️', name: 'First Sum', desc: 'Solved your first notebook sum' },
  exchange: { icon: '🔁', name: 'Exchange Expert', desc: 'Solved a sum with exchanging' },
  zero: { icon: '🦸', name: 'Zero Hero', desc: 'Exchanged across a zero' },
  thousands: { icon: '🏔️', name: 'Thousands Champion', desc: 'Solved a four-digit subtraction' },
  perfect: { icon: '🌟', name: 'Perfect!', desc: '3 stars: no hints, no mistakes' },
  explorer: { icon: '🧭', name: 'Explorer', desc: 'Finished the warm-up activities' },
  spotter: { icon: '🔍', name: 'Mistake Spotter', desc: 'Found all 4 mistakes' },
  detective: { icon: '🕵️', name: 'Word Detective', desc: 'Solved 3 word problems' },
  superdetective: { icon: '🧠', name: 'Super Detective', desc: 'Solved all 12 word problems' },
  levels: { icon: '🏆', name: 'Level Master', desc: 'Completed all 5 practice levels' },
  master: { icon: '🎓', name: 'Subtraction Master', desc: 'Finished the final assessment' }
};
function badge(id) {
  if (S.badges.includes(id)) return;
  S.badges.push(id); saveStore(); hud(true);
  const B = BADGES[id];
  toast(`${B.icon} New badge: <b>${B.name}</b>`);
  confetti(90);
}
function notebookDone(r) {
  if (r.revealed) return;
  giveStars(r.key, r.stars);
  badge('first');
  if (r.needs) badge('exchange');
  if (r.zero) badge('zero');
  if (r.n >= 4) badge('thousands');
  if (r.stars === 3) badge('perfect');
}

function hud(bump) {
  const p = $('#hudPoints'), s = $('#hudStars'), b = $('#hudBadges');
  if (!p) return;
  p.textContent = totalPoints(); s.textContent = totalStars(); b.textContent = S.badges.length;
  if (bump) [p, s, b].forEach(x => { const pill = x.parentElement; pill.classList.remove('bump'); void pill.offsetWidth; pill.classList.add('bump'); });
}
function toast(html) {
  const t = el('div', 'toast', html);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 3800);
}

/* confetti */
let confettiParts = [], confettiRunning = false;
function confetti(count = 70) {
  const cv = $('#confetti'); if (!cv) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = cv.getContext('2d');
  cv.width = innerWidth; cv.height = innerHeight;
  const colors = ['#6d4aff', '#ff7a59', '#facc15', '#22c55e', '#38bdf8', '#f472b6'];
  for (let i = 0; i < count; i++) confettiParts.push({ x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .45, vx: (Math.random() - .5) * 14, vy: -Math.random() * 13 - 4, s: Math.random() * 7 + 5, c: pick(colors), r: Math.random() * 6, life: 0 });
  if (confettiRunning) return;
  confettiRunning = true;
  (function frame() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    confettiParts.forEach(p => { p.vy += .35; p.x += p.vx; p.y += p.vy; p.r += .15; p.life++; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
    confettiParts = confettiParts.filter(p => p.y < cv.height + 30 && p.life < 240);
    if (confettiParts.length) requestAnimationFrame(frame); else { confettiRunning = false; ctx.clearRect(0, 0, cv.width, cv.height); }
  })();
}

const MASCOT = `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M22 44 L30 14 L50 34Z M98 44 L90 14 L70 34Z" fill="#5b3fe0"/><ellipse cx="60" cy="70" rx="44" ry="45" fill="#6d4aff"/><ellipse cx="60" cy="84" rx="27" ry="27" fill="#c4b5fd"/><circle cx="43" cy="54" r="17" fill="#fff" stroke="#1e1b4b" stroke-width="3"/><circle cx="77" cy="54" r="17" fill="#fff" stroke="#1e1b4b" stroke-width="3"/><path d="M60 52 L60 54" stroke="#1e1b4b" stroke-width="3"/><circle cx="45" cy="56" r="7" fill="#1e1b4b"/><circle cx="75" cy="56" r="7" fill="#1e1b4b"/><circle cx="47" cy="53" r="2.5" fill="#fff"/><circle cx="77" cy="53" r="2.5" fill="#fff"/><path d="M54 68 L60 77 L66 68Z" fill="#f59e0b"/><rect x="45" y="88" width="30" height="8" rx="4" fill="#fff"/><path d="M30 108 q-4 6 4 6 M90 108 q4 6 -4 6" stroke="#f59e0b" stroke-width="4" fill="none" stroke-linecap="round"/></svg>`;

/* ---------- 3. NOTEBOOK ---------- */
function buildSheet(host, { n, top, bot, botLen, topLen = n, sign = '−' }) {
  host.innerHTML = '';
  const sheet = el('div', 'sheet');
  const sc = el('div', 'scol sign-col');
  sc.innerHTML = `<div class="cell hd"></div><div class="cell carry"></div><div class="cell top"></div><div class="cell bot sign">${sign}</div><div class="cell ans"></div>`;
  sheet.append(sc);
  const cols = [];
  for (let i = n - 1; i >= 0; i--) {
    const c = el('div', `scol pv${i}`);
    c.dataset.col = i;
    c.setAttribute('aria-label', `${PVCAP[i]} column`);
    c.innerHTML = `<div class="cell hd"><span>${PVS[i]}</span></div><div class="cell carry"></div><div class="cell top">${i < topLen ? `<span class="dg">${top[i]}</span>` : ''}</div><div class="cell bot">${i < botLen ? bot[i] : ''}</div><div class="cell ans"></div>`;
    sheet.append(c);
    cols[i] = { el: c, carry: $('.carry', c), top: $('.top', c), bot: $('.bot', c), ans: $('.ans', c) };
  }
  host.append(sheet);
  return { el: sheet, cols };
}

/* Paint the crossed-out / exchanged values. Only newly crossed or
   newly written values animate (prev = previous stack lengths). */
function paintHist(sheet, hist, prev) {
  hist.forEach((h, i) => {
    const pl = prev ? prev[i] : h.length;
    if (prev && pl === h.length) return;
    const c = sheet.cols[i];
    const cls = p => {
      const crossed = p < h.length - 1, wasCrossed = p < pl - 1;
      return (crossed ? ' x' + (wasCrossed ? '' : ' anim') : '') + (p >= pl ? ' new' : '');
    };
    c.top.innerHTML = `<span class="dg${cls(0)}">${h[0]}</span>`;
    c.carry.innerHTML = h.slice(1).map((v, k) => `<span class="cv${cls(k + 1)}">${v}</span>`).join('');
  });
  return hist.map(h => h.length);
}

function flashCol(sheet, k, label) {
  const c = sheet.cols[k]; if (!c) return;
  c.el.classList.remove('flash'); void c.el.offsetWidth; c.el.classList.add('flash');
  if (label) { const t = el('span', 'tip', label); c.el.append(t); setTimeout(() => t.remove(), 1300); }
}

class Notebook {
  constructor(host, o) {
    this.host = host;
    this.o = Object.assign({ mode: 'watch', toggle: true, hints: true, reveal: true, working: true, keypad: true, key: null, onComplete: null, onSkip: null }, o);
    this.mode = this.o.mode;
    this.tok = 0;
    this.build();
    if (this.o.a != null) this.load(this.o.a, this.o.b);
  }
  build() {
    const o = this.o;
    const root = el('div', 'nb');
    root.innerHTML = `
      <div class="nb-tabs" hidden></div>
      <div class="nb-head">
        <div class="nb-sum"></div>
        ${o.toggle ? '<div class="nb-toggle" role="group" aria-label="Notebook mode"><button type="button" data-m="watch">👀 Watch</button><button type="button" data-m="try">✏️ Try it</button></div>' : ''}
      </div>
      <div class="nb-paper"><div class="nb-sheet"></div></div>
      <div class="nb-msg" aria-live="polite"></div>
      <div class="nb-ctrl watch-ctrl">
        <button type="button" class="btn ghost" data-a="back">◀ Back</button>
        <button type="button" class="btn" data-a="next">Next step ▶</button>
        <button type="button" class="btn ghost" data-a="play">⏵ Play</button>
        <button type="button" class="btn ghost" data-a="restart">⟲ Restart</button>
        <span class="nb-count"></span>
      </div>
      <div class="nb-ctrl try-ctrl">
        ${o.hints ? '<button type="button" class="btn ghost" data-a="hint">💡 Hint</button>' : ''}
        ${o.working ? '<button type="button" class="btn ghost" data-a="working">👀 Show working</button>' : ''}
        <button type="button" class="btn ghost" data-a="check">✔ Check</button>
        <button type="button" class="btn ghost" data-a="again">⟲ Try again</button>
        ${o.reveal ? '<button type="button" class="btn ghost" data-a="reveal">🔓 Reveal</button>' : ''}
        ${o.onSkip ? '<button type="button" class="btn ghost" data-a="skip">⏭ Skip</button>' : ''}
      </div>
      ${o.keypad ? `<div class="keypad" aria-label="Number pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(d => `<button type="button" data-k="${d}">${d}</button>`).join('')}<button type="button" data-k="del" aria-label="Delete">⌫</button></div>` : ''}`;
    this.host.innerHTML = '';
    this.host.append(root);
    this.root = root;
    this.sheetHost = $('.nb-sheet', root);
    this.msgEl = $('.nb-msg', root);
    root.addEventListener('click', e => this.onClick(e));
  }
  /* optional tabs of sums above the notebook */
  setTabs(sums) {
    const t = $('.nb-tabs', this.root);
    t.hidden = false;
    t.innerHTML = sums.map(([a, b], i) => `<button type="button" data-tab="${i}">${fmt(a)} − ${fmt(b)}</button>`).join('');
    this.tabs = sums;
    this.loadTab(0);
  }
  loadTab(i) {
    $$('.nb-tabs button', this.root).forEach((b, k) => b.classList.toggle('on', k === i));
    const [a, b] = this.tabs[i];
    this.o.key = `demo-${a}-${b}`;
    this.load(a, b);
  }
  onClick(e) {
    const b = e.target.closest('button');
    if (b && b.dataset.tab != null) return this.loadTab(+b.dataset.tab);
    if (b && b.dataset.m) return this.setMode(b.dataset.m);
    if (b && b.dataset.a) return this.action(b.dataset.a);
    if (b && b.dataset.k != null) return this.keypad(b.dataset.k);
    const c = e.target.closest('.scol[data-col]');
    if (c && !e.target.closest('input')) this.colClick(+c.dataset.col);
  }
  load(a, b) {
    this.a = a; this.b = b;
    this.sol = solveSubtraction(a, b);
    this.helped = false;
    $('.nb-sum', this.root).textContent = `${fmt(a)} − ${fmt(b)}`;
    this.setMode(this.mode, true);
  }
  setMode(m, fresh) {
    if (!fresh && m === 'watch' && this.mode === 'try' && !this.finished) this.helped = true;
    this.stopPlay(); this.tok++;
    this.mode = m;
    this.root.classList.toggle('watching', m === 'watch');
    this.root.classList.toggle('trying', m === 'try');
    $$('.nb-toggle button', this.root).forEach(x => x.classList.toggle('on', x.dataset.m === m));
    if (m === 'watch') this.startWatch(); else this.startTry();
  }
  newSheet() {
    const s = this.sol;
    this.sheet = buildSheet(this.sheetHost, { n: s.n, top: s.top, bot: s.bot, botLen: s.bl });
    this.lens = null;
  }
  paint(hist) { this.lens = paintHist(this.sheet, hist, this.lens); }
  highlight(active, look) {
    this.sheet.cols.forEach((c, i) => { c.el.classList.toggle('active', i === active); c.el.classList.toggle('look', i === look && i !== active); });
  }
  say(html, tone = '') { this.msgEl.className = 'nb-msg ' + tone; this.msgEl.innerHTML = html; }
  isVisible() { return !!this.root.closest('.slide.active'); }

  /* ----- watch mode ----- */
  startWatch() { this.newSheet(); this.si = 0; this.finished = false; this.renderStep(); }
  renderStep() {
    const steps = this.sol.steps, st = steps[this.si];
    this.paint(st.hist);
    this.sheet.cols.forEach((c, i) => {
      const v = st.ans[i];
      const had = c.ans.textContent !== '';
      c.ans.innerHTML = (v === null || v === '') ? '' : `<span class="ad${!had ? ' new' : ''}">${v}</span>`;
    });
    this.highlight(st.done ? -1 : st.active, st.look);
    this.say(st.msg, st.warn ? 'warn' : st.done ? 'good' : '');
    $('.nb-count', this.root).textContent = `Step ${this.si + 1} of ${steps.length}`;
    $('[data-a="back"]', this.root).disabled = this.si === 0;
    $('[data-a="next"]', this.root).disabled = this.si === steps.length - 1;
    if (st.done && this.isVisible()) confetti(40);
  }
  stopPlay() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    const p = $('[data-a="play"]', this.root); if (p) p.textContent = '⏵ Play';
  }
  togglePlay() {
    if (this.timer) return this.stopPlay();
    if (this.si >= this.sol.steps.length - 1) { this.si = 0; this.lens = null; this.newSheet(); this.renderStep(); }
    $('[data-a="play"]', this.root).textContent = '⏸ Pause';
    this.timer = setInterval(() => {
      if (!this.isVisible() || this.si >= this.sol.steps.length - 1) return this.stopPlay();
      this.si++; this.renderStep();
      if (this.si >= this.sol.steps.length - 1) this.stopPlay();
    }, 2600);
  }

  /* ----- try mode ----- */
  startTry() {
    this.newSheet();
    const s = this.sol;
    this.hist = s.top.map(d => [d]);
    this.paint(this.hist);
    Object.assign(this, { ci: 0, exchanged: false, mistakes: 0, hints: 0, colWrong: 0, hintLv: 0, revealed: false, finished: false, busy: false, praise: '' });
    this.inputs = [];
    this.sheet.cols.forEach((c, i) => {
      if (s.plan[i].blank) return;
      const inp = el('input', 'digit');
      Object.assign(inp, { type: 'text', inputMode: 'numeric', maxLength: 2, autocomplete: 'off', disabled: true });
      inp.setAttribute('aria-label', `${PVCAP[i]} answer digit`);
      inp.addEventListener('input', () => this.onInput(i));
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') this.onInput(i); });
      c.ans.append(inp);
      this.inputs[i] = inp;
    });
    this.enterColumn(0);
  }
  curTop(i) { const h = this.hist[i]; return h[h.length - 1]; }
  enterColumn(i) {
    this.ci = i; this.exchanged = false; this.colWrong = 0; this.hintLv = 0;
    const p = this.sol.plan[i];
    if (!p) return this.finish();
    if (p.blank) return this.enterColumn(i + 1);
    this.highlight(i);
    const t = this.curTop(i), pre = this.praise ? `<b>${this.praise}</b> ` : '';
    this.praise = '';
    if (p.needs) {
      this.say(`${pre}<b>${PVCAP[i]}:</b> ${t} − ${p.bot}. Can you take ${p.bot} away from ${t}? <b>No!</b> You need to exchange. 👉 <b>Click the digit you will exchange from.</b>`, 'warn');
    } else {
      this.say(`${pre}<b>${PVCAP[i]}:</b> ${p.noBot ? `nothing to take away, so bring the ${t} down.` : `work out ${t} − ${p.bot}.`} Type the answer in the ${PV[i]} box.`);
      this.enableInput(i);
    }
  }
  enableInput(i) {
    const inp = this.inputs[i];
    inp.disabled = false; inp.classList.add('current');
    if (!isTouch && this.isVisible()) inp.focus({ preventScroll: true });
  }
  colClick(k) {
    const label = `${PVCAP[k]} column`;
    if (this.mode === 'watch' || this.finished || this.busy) return flashCol(this.sheet, k, label);
    const p = this.sol.plan[this.ci], i = this.ci;
    if (!p || !p.needs || this.exchanged) return flashCol(this.sheet, k, label);
    if (k === p.lender) return this.doExchange();
    this.mistakes++;
    if (k === i) return this.say(`You need to exchange <b>from</b> a column to the <b>left</b> of the ${PV[i]}.`, 'warn');
    if (k < i) return this.say(`That column is on the right. Exchange from a column on the <b>left</b>.`, 'warn');
    if (this.curTop(k) === 0) { flashCol(this.sheet, k, '0 – nothing to give!'); return this.say(`The ${PV[k]} column has <b>0</b>. There's nothing to exchange there! Look further left.`, 'warn'); }
    return this.say(`Too far! Exchange from the <b>nearest</b> column on the left that isn't 0.`, 'warn');
  }
  async doExchange() {
    const tok = this.tok, p = this.sol.plan[this.ci];
    this.busy = true; this.exchanged = true;
    for (const it of p.chain) {
      if (tok !== this.tok) return;
      this.hist[it.col].push(it.to);
      this.paint(this.hist);
      this.highlight(this.ci, it.col);
      this.say(it.msg, 'info');
      await sleep(1300);
    }
    if (tok !== this.tok) return;
    this.busy = false;
    this.highlight(this.ci);
    this.say(`<b>${PVCAP[this.ci]}:</b> now work out <b>${this.curTop(this.ci)} − ${p.bot}</b> and type the answer.`);
    this.enableInput(this.ci);
  }
  onInput(i) {
    const inp = this.inputs[i];
    const v = inp.value.replace(/\D/g, '').slice(-1);
    inp.value = v;
    if (v === '' || i !== this.ci || this.busy || this.finished) return;
    const p = this.sol.plan[i];
    if (+v === p.digit) {
      inp.classList.remove('current', 'bad'); inp.classList.add('good'); inp.disabled = true;
      this.praise = pick(PRAISE);
      this.enterColumn(i + 1);
    } else {
      this.mistakes++; this.colWrong++;
      inp.classList.remove('bad'); void inp.offsetWidth; inp.classList.add('bad');
      const t = this.curTop(i);
      let m = 'Not quite. Have another go! ';
      if (p.noBot) m += `There is nothing to take away, so the ${t} just comes straight down.`;
      else if (this.colWrong >= 2) m += `Count on from ${p.bot} up to ${t}. How many jumps is that?`;
      else m += `Remember: <b>top</b> take away <b>bottom</b>: ${t} − ${p.bot}.`;
      this.say(m, 'bad');
      setTimeout(() => { if (inp.value === v && !inp.disabled) inp.value = ''; inp.classList.remove('bad'); }, 750);
    }
  }
  keypad(k) {
    if (this.mode !== 'try' || this.finished) return;
    const inp = this.inputs[this.ci];
    if (!inp || inp.disabled) {
      const p = this.sol.plan[this.ci];
      if (p && p.needs && !this.exchanged) this.say('First, <b>click the digit you will exchange from</b>!', 'warn');
      return;
    }
    if (k === 'del') { inp.value = ''; return; }
    inp.value = k; this.onInput(this.ci);
  }
  action(a) {
    switch (a) {
      case 'back': if (this.si > 0) { this.stopPlay(); this.si--; this.renderStep(); } break;
      case 'next': if (this.si < this.sol.steps.length - 1) { this.stopPlay(); this.si++; this.renderStep(); } break;
      case 'play': this.togglePlay(); break;
      case 'restart': this.stopPlay(); this.startWatch(); break;
      case 'hint': this.hint(); break;
      case 'working': this.setMode('watch'); break;
      case 'again': this.helped = false; this.tok++; this.startTry(); break;
      case 'reveal': this.reveal(); break;
      case 'check': this.check(); break;
      case 'skip': if (!this.finished) { this.tok++; this.finished = true; this.o.onSkip(); } break;
    }
  }
  check() {
    if (this.finished) return this.say('All done! Press <b>Try again</b> to do it once more.', 'good');
    const inp = this.inputs[this.ci];
    if (this.busy) return;
    if (inp && !inp.disabled && inp.value !== '') return this.onInput(this.ci);
    const done = this.sol.plan.filter((p, i) => !p.blank && i < this.ci).length;
    const total = this.sol.plan.filter(p => !p.blank).length;
    this.say(`So far ${done} of ${total} answer digits are correct ✓. Keep going with the <b>${PV[this.ci]}</b> column.`, 'info');
  }
  hint() {
    if (this.finished || this.busy) return;
    this.hints++;
    const p = this.sol.plan[this.ci], i = this.ci, t = this.curTop(i);
    let m;
    if (p.needs && !this.exchanged) {
      if (this.hintLv === 0) m = `${t} is smaller than ${p.bot}, so we must exchange from the column on the left.`;
      else { m = `${p.zero ? `The ${PV[i + 1]} column is 0, so go further left. ` : ''}Click the <b>${PV[p.lender]}</b> digit (${this.curTop(p.lender)}).`; this.highlight(i, p.lender); }
    } else if (p.noBot) {
      m = `There is nothing underneath, so the answer is the same as the top digit.`;
    } else {
      if (this.hintLv === 0) m = `Look at the ${PV[i]} column. Top: <b>${t}</b>. Bottom: <b>${p.bot}</b>. Work out ${t} − ${p.bot}.`;
      else m = `Start at ${p.bot} and count up to ${t}. Or think: ${p.bot} + ? = ${t}`;
    }
    this.hintLv++;
    this.say('💡 ' + m, 'info');
  }
  reveal() {
    if (this.finished) return;
    this.tok++; this.busy = false; this.revealed = true;
    const s = this.sol;
    this.hist = s.finalHist.map(h => h.slice());
    this.paint(this.hist);
    s.plan.forEach((p, i) => {
      const inp = this.inputs[i]; if (!inp) return;
      if (!inp.classList.contains('good')) { inp.value = p.digit; inp.classList.add('shown'); }
      inp.disabled = true; inp.classList.remove('current', 'bad');
    });
    this.finish();
  }
  finish() {
    this.finished = true;
    this.highlight(-1);
    this.inputs.forEach(x => x && (x.disabled = true, x.classList.remove('current')));
    const s = this.sol, help = this.hints + this.mistakes + (this.helped ? 1 : 0);
    const stars = this.revealed ? 0 : help === 0 ? 3 : help <= 2 ? 2 : 1;
    const blankNote = s.plan.some(p => p.blank) ? '<br><small>Notice: we leave the front space empty, with no 0 at the front of a number.</small>' : '';
    if (this.revealed) this.say(`Here is the full working: ${fmt(s.a)} − ${fmt(s.b)} = <b>${fmt(s.result)}</b>. Press <b>⟲ Try again</b> to have a go yourself!${blankNote}`, 'info');
    else {
      this.say(`🎉 <b>${pick(PRAISE)}</b> ${fmt(s.a)} − ${fmt(s.b)} = <b>${fmt(s.result)}</b> <span aria-label="${stars} stars">${'⭐'.repeat(stars)}</span><br><small>Check: ${fmt(s.result)} + ${fmt(s.b)} = ${fmt(s.a)} ✓</small>${blankNote}`, 'good');
      if (this.isVisible()) confetti(60);
    }
    const r = { stars, mistakes: this.mistakes, hints: this.hints, revealed: this.revealed, needs: s.plan.some(p => p.needs), zero: s.plan.some(p => p.zero), n: s.n, key: this.o.key };
    if (this.o.onComplete) this.o.onComplete(r); else notebookDone(r);
  }
}

/* ---------- 4. ACTIVITIES ---------- */

/* warm-up badge after the three slide-2 activities + place value */
function warmupCheck() {
  if (['ta', 'nl', 'diff', 'pv'].every(k => Object.keys(S.acts).some(a => a.startsWith(k + '-')))) badge('explorer');
}

function setupTakeAway(host) {
  const P = [
    { n: 12, k: 5, e: '🍎', s: 'Tom has <b>12</b> apples. He eats <b>5</b>.', q: 'apples are left' },
    { n: 9, k: 4, e: '🍪', s: 'There are <b>9</b> cookies. Jerry takes <b>4</b>.', q: 'cookies are left' },
    { n: 15, k: 7, e: '🎈', s: 'A clown has <b>15</b> balloons. <b>7</b> float away.', q: 'balloons are left' },
    { n: 10, k: 3, e: '⭐', s: 'Ana has <b>10</b> stickers. She gives away <b>3</b>.', q: 'stickers are left' }
  ];
  let i = 0;
  function render() {
    const p = P[i]; let taken = 0;
    host.innerHTML = `<p class="story">${p.s} Click ${p.k} to take them away.</p>
      <div class="ta-items">${Array.from({ length: p.n }, (_, k) => `<button type="button" aria-label="${p.e} ${k + 1}">${p.e}</button>`).join('')}</div>
      <p>Taken away: <span class="counter">0 / ${p.k}</span></p>
      <div class="ta-q" hidden><label>How many ${p.q}? <input class="num-in" inputmode="numeric" maxlength="3"></label> <button type="button" class="btn" data-c>Check</button></div>
      <div class="fb"></div>
      <button type="button" class="btn ghost" data-next hidden>Next ▶</button>`;
    const fb = $('.fb', host), inp = $('.num-in', host);
    $$('.ta-items button', host).forEach(b => b.addEventListener('click', () => {
      if (b.classList.contains('gone') || taken >= p.k) return;
      b.classList.add('gone'); taken++;
      $('.counter', host).textContent = `${taken} / ${p.k}`;
      if (taken === p.k) { $$('.ta-items button', host).forEach(x => x.disabled = true); $('.ta-q', host).hidden = false; inp.focus({ preventScroll: true }); }
    }));
    const check = () => {
      if (parseNum(inp.value) === p.n - p.k) {
        fb.className = 'fb good'; fb.innerHTML = `✅ Yes! <span class="eq">${p.n} − ${p.k} = ${p.n - p.k}</span>`;
        giveAct(`ta-${i}`, 5); warmupCheck();
        $('[data-next]', host).hidden = false;
      } else { fb.className = 'fb bad'; fb.textContent = 'Count the ones that are NOT crossed out.'; }
    };
    $('[data-c]', host).addEventListener('click', check);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
    $('[data-next]', host).addEventListener('click', () => { i = (i + 1) % P.length; render(); });
  }
  render();
}

function setupNumberLine(host) {
  const P = [[15, 6], [18, 9], [13, 5], [20, 7], [16, 8]];
  let i = 0;
  const X = v => 30 + v * 38;
  function render() {
    const [s, k] = P[i]; let pos = s;
    let ticks = '';
    for (let v = 0; v <= 20; v++) ticks += `<line x1="${X(v)}" y1="100" x2="${X(v)}" y2="${v % 5 ? 110 : 116}" stroke="#334155" stroke-width="2"/><text x="${X(v)}" y="134" text-anchor="middle" font-size="16" font-family="Nunito" font-weight="${v % 5 ? 500 : 800}" fill="#334155">${v}</text>`;
    host.innerHTML = `<p class="story">Start at <b>${s}</b>. Take away <b>${k}</b> by jumping back ${k} times.</p>
      <svg class="nl-svg" viewBox="0 0 820 145" role="img" aria-label="Number line from 0 to 20">
        <line x1="20" y1="100" x2="800" y2="100" stroke="#334155" stroke-width="3"/>${ticks}
        <g class="arcs"></g>
        <g class="frog" style="transform:translate(${X(s)}px,0)"><text x="0" y="92" text-anchor="middle" font-size="34">🐸</text></g>
      </svg>
      <div class="row"><button type="button" class="btn" data-j>⬅ Jump back 1</button><span>Jumps: <span class="counter">0 / ${k}</span></span></div>
      <div class="nl-q" hidden style="margin-top:8px"><label>Where did the frog land? <input class="num-in" inputmode="numeric" maxlength="3"></label> <button type="button" class="btn" data-c>Check</button></div>
      <div class="fb"></div>
      <button type="button" class="btn ghost" data-next hidden>Next ▶</button>`;
    const frog = $('.frog', host), arcs = $('.arcs', host), fb = $('.fb', host), inp = $('.num-in', host);
    $('[data-j]', host).addEventListener('click', e => {
      if (pos <= s - k) return;
      const x1 = X(pos), x2 = X(pos - 1);
      arcs.insertAdjacentHTML('beforeend', `<path class="arc" d="M${x1} 98 Q${(x1 + x2) / 2} 48 ${x2} 98"/>`);
      pos--; frog.style.transform = `translate(${X(pos)}px,0)`;
      $('.counter', host).textContent = `${s - pos} / ${k}`;
      if (pos === s - k) { e.currentTarget.disabled = true; $('.nl-q', host).hidden = false; inp.focus({ preventScroll: true }); }
    });
    const check = () => {
      if (parseNum(inp.value) === s - k) {
        fb.className = 'fb good'; fb.innerHTML = `✅ Correct! <span class="eq">${s} − ${k} = ${s - k}</span>`;
        giveAct(`nl-${i}`, 5); warmupCheck(); $('[data-next]', host).hidden = false;
      } else { fb.className = 'fb bad'; fb.textContent = 'Look at the number under the frog.'; }
    };
    $('[data-c]', host).addEventListener('click', check);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
    $('[data-next]', host).addEventListener('click', () => { i = (i + 1) % P.length; render(); });
  }
  render();
}

function setupDifference(host) {
  const P = [[9, 5, 'Ali', 'Sara', 'marbles'], [11, 6, 'Zain', 'Mia', 'cards'], [8, 3, 'Omar', 'Lily', 'shells']];
  let i = 0;
  function render() {
    const [a, b, n1, n2, thing] = P[i];
    const row = (cls, count, other) => Array.from({ length: count }, (_, k) => `<span class="dot ${cls} ${k < other ? 'match' : 'extra'}"></span>`).join('');
    host.innerHTML = `<p class="story">${n1} has <b>${a}</b> ${thing}. ${n2} has <b>${b}</b> ${thing}. How many more does ${n1} have?</p>
      <div class="diff-rows">
        <div class="diff-row"><span class="who">${n1}</span>${row('a', a, b)}</div>
        <div class="diff-row"><span class="who">${n2}</span>${row('b', b, b)}</div>
      </div>
      <button type="button" class="btn" data-cmp>Line up and compare</button>
      <div class="diff-q" hidden style="margin-top:8px"><label>The difference is <input class="num-in" inputmode="numeric" maxlength="3"></label> <button type="button" class="btn" data-c>Check</button></div>
      <div class="fb"></div>
      <button type="button" class="btn ghost" data-next hidden>Next ▶</button>`;
    const fb = $('.fb', host), inp = $('.num-in', host);
    $('[data-cmp]', host).addEventListener('click', e => {
      $('.diff-rows', host).classList.add('compared'); e.currentTarget.hidden = true; $('.diff-q', host).hidden = false;
      fb.className = 'fb info'; fb.textContent = 'The faded dots are matched in pairs. Count the extra dots!';
      inp.focus({ preventScroll: true });
    });
    const check = () => {
      if (parseNum(inp.value) === a - b) {
        fb.className = 'fb good'; fb.innerHTML = `✅ Yes! The difference is ${a - b}. <span class="eq">${a} − ${b} = ${a - b}</span>`;
        giveAct(`diff-${i}`, 5); warmupCheck(); $('[data-next]', host).hidden = false;
      } else { fb.className = 'fb bad'; fb.textContent = 'Count only the bright dots that have no partner.'; }
    };
    $('[data-c]', host).addEventListener('click', check);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
    $('[data-next]', host).addEventListener('click', () => { i = (i + 1) % P.length; render(); });
  }
  render();
}

function setupPlaceValue(host) {
  const LBL = ['Ones', 'Tens', 'Hundreds', 'Thousands'], BG = ['bg-o', 'bg-t', 'bg-h', 'bg-th'];
  let correct = 0;
  function render() {
    let digits;
    do { digits = Array.from({ length: 4 }, (_, k) => k === 3 ? 1 + Math.floor(Math.random() * 9) : Math.floor(Math.random() * 10)); } while (new Set(digits).size < 4 || digits.includes(0));
    const p = Math.floor(Math.random() * 4), d = digits[p];
    const num = digits.slice().reverse().join('');
    host.innerHTML = `<p>Look at the number <b class="eq">${fmt(+num)}</b>. Which column is the <b>highlighted</b> digit <b>${d}</b> in?</p>
      <div class="pv-tiles hidelbl">${[3, 2, 1, 0].map(k => `<div class="pv-tile ${k === p ? 'hl' : ''}"><div class="lbl ${BG[k]}">${PVS[k]}</div><div class="d">${digits[k]}</div></div>`).join('')}</div>
      <div class="opt-row q1">${[3, 2, 1, 0].map(k => `<button type="button" class="opt" data-k="${k}">${LBL[k]}</button>`).join('')}</div>
      <div class="q2" hidden><p>What is the ${d} worth?</p><div class="opt-row">${shuffle([0, 1, 2, 3]).map(k => `<button type="button" class="opt" data-v="${k}">${fmt(d * 10 ** k)}</button>`).join('')}</div></div>
      <div class="fb"></div>
      <button type="button" class="btn ghost" data-next hidden>New number ▶</button>`;
    const fb = $('.fb', host);
    $$('.q1 .opt', host).forEach(b => b.addEventListener('click', () => {
      if (+b.dataset.k === p) {
        b.classList.add('right'); $$('.q1 .opt', host).forEach(x => x.disabled = true);
        $('.pv-tiles', host).classList.remove('hidelbl'); $('.q2', host).hidden = false;
        fb.className = 'fb good'; fb.textContent = `✅ Yes, the ${d} is in the ${LBL[p].toLowerCase()} column.`;
      } else { b.classList.add('wrong'); fb.className = 'fb bad'; fb.textContent = 'Count the columns from the right: ones, tens, hundreds, thousands.'; }
    }));
    $$('.q2 .opt', host).forEach(b => b.addEventListener('click', () => {
      if (+b.dataset.v === p) {
        b.classList.add('right'); $$('.q2 .opt', host).forEach(x => x.disabled = true);
        correct++;
        fb.className = 'fb good'; fb.textContent = `✅ Correct! ${d} ${LBL[p].toLowerCase()} = ${fmt(d * 10 ** p)}.`;
        if (correct >= 3) { giveAct('pv-1', 15); warmupCheck(); }
        $('[data-next]', host).hidden = false;
      } else { b.classList.add('wrong'); fb.className = 'fb bad'; fb.textContent = `In the ${LBL[p].toLowerCase()} column, each 1 is worth ${fmt(10 ** p)}.`; }
    }));
    $('[data-next]', host).addEventListener('click', render);
  }
  render();
}

function setupBlocks(host) {
  let tens, ones, stage;
  function render() {
    tens = 5; ones = 2; stage = 0;
    host.innerHTML = `<p class="story"><b>52</b> = 5 tens and 2 ones. Take away <b>28</b> (2 tens and 8 ones).</p>
      <div class="blocks-area">
        <div class="blk-group tens-g"><div class="blk-label c-t">Tens</div></div>
        <div class="blk-group ones-g"><div class="blk-label c-o">Ones</div><div class="cubes"></div></div>
      </div>
      <div class="blk-steps">
        <button type="button" class="btn" data-s="0">1. Exchange 1 ten</button>
        <button type="button" class="btn" data-s="1" disabled>2. Take away 8 ones</button>
        <button type="button" class="btn" data-s="2" disabled>3. Take away 2 tens</button>
        <button type="button" class="btn ghost" data-r>⟲ Reset</button>
      </div>
      <div class="fb info">Can we take 8 ones from 2 ones? No! Click <b>Exchange 1 ten</b>.</div>`;
    const tg = $('.tens-g', host), cubes = $('.cubes', host);
    for (let k = 0; k < tens; k++) tg.insertAdjacentHTML('beforeend', `<div class="rod">${'<i></i>'.repeat(10)}</div>`);
    for (let k = 0; k < ones; k++) cubes.insertAdjacentHTML('beforeend', '<div class="cube"></div>');
    const fb = $('.fb', host);
    $$('[data-s]', host).forEach(b => b.addEventListener('click', async () => {
      const s = +b.dataset.s;
      if (s !== stage) return;
      b.disabled = true;
      if (s === 0) {
        const rods = $$('.rod', tg); const r = rods[rods.length - 1];
        r.classList.add('away'); await sleep(450); r.remove();
        for (let k = 0; k < 10; k++) { cubes.insertAdjacentHTML('beforeend', '<div class="cube new"></div>'); await sleep(60); }
        fb.innerHTML = '🔁 1 ten became 10 ones. Now we have <b>4 tens</b> and <b>12 ones</b>. 52 is still 52!';
      } else if (s === 1) {
        const cs = $$('.cube', cubes);
        for (let k = 0; k < 8; k++) { cs[cs.length - 1 - k].classList.add('away'); await sleep(90); }
        fb.innerHTML = '✅ 12 − 8 = <b>4 ones</b> left.';
      } else {
        const rs = $$('.rod', tg);
        for (let k = 0; k < 2; k++) { rs[rs.length - 1 - k].classList.add('away'); await sleep(150); }
        fb.className = 'fb good';
        fb.innerHTML = '🎉 4 − 2 = <b>2 tens</b>. We have 2 tens and 4 ones = <b>24</b>. So 52 − 28 = 24!';
        giveAct('blocks-1', 10);
      }
      stage++;
      const nx = $(`[data-s="${stage}"]`, host); if (nx) nx.disabled = false;
    }));
    $('[data-r]', host).addEventListener('click', render);
  }
  render();
}

function setupInverse(host) {
  const P = [[624, 378], [52, 28], [503, 276], [7856, 3421], [6302, 2785]];
  let i = 0;
  function render() {
    const [a, b] = P[i], r = a - b, n = String(a).length;
    host.innerHTML = `<p class="eq" style="margin:.2em 0">${fmt(a)} − ${fmt(b)} = <span class="c-ans">${fmt(r)}</span></p>
      <p>Add <b>${fmt(r)} + ${fmt(b)}</b>. Fill in each answer box.</p>
      <div class="nb-paper"><div class="inv-sheet"></div></div>
      <div class="row" style="margin-top:10px"><button type="button" class="btn" data-c>✔ Check</button><button type="button" class="btn ghost" data-next>Next sum ▶</button></div>
      <div class="fb"></div>`;
    const sheet = buildSheet($('.inv-sheet', host), { n, top: digitsOf(r, n), topLen: String(r).length, bot: digitsOf(b, n), botLen: String(b).length, sign: '+' });
    const inputs = [];
    sheet.cols.forEach((c, k) => {
      const inp = el('input', 'digit'); Object.assign(inp, { type: 'text', inputMode: 'numeric', maxLength: 1, autocomplete: 'off' });
      inp.setAttribute('aria-label', `${PVCAP[k]} digit of the sum`);
      inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(-1); inp.classList.remove('bad', 'good'); if (inp.value && k < n - 1) inputs[k + 1].focus(); });
      c.ans.append(inp); inputs[k] = inp;
    });
    const fb = $('.fb', host);
    $('[data-c]', host).addEventListener('click', () => {
      const ad = digitsOf(a, n); let ok = true;
      inputs.forEach((inp, k) => { const good = parseNum(inp.value) === ad[k]; inp.classList.toggle('good', good); inp.classList.toggle('bad', !good); if (!good) ok = false; });
      if (ok) { fb.className = 'fb good'; fb.innerHTML = `✅ ${fmt(r)} + ${fmt(b)} = ${fmt(a)}: that's the number we started with, so the subtraction is correct!`; giveAct(`inv-${i}`, 10); }
      else { fb.className = 'fb bad'; fb.textContent = 'Not quite. Add each column starting with the ones, and remember to carry when a column makes 10 or more.'; }
    });
    $('[data-next]', host).addEventListener('click', () => { i = (i + 1) % P.length; render(); });
  }
  render();
}

function setupMistakes(host) {
  const P = [
    { a: 52, b: 28, hist: [[2], [5]], ans: [6, 3], wrong: 0, why: 'In the ones, 2 − 8 can\'t be done, so you must <b>exchange</b>. Instead, the digits were swapped round (8 − 2). The correct answer is <b>24</b>.' },
    { a: 7856, b: 3421, hist: [[6], [5], [8], [7]], ans: [5, 4, 4, 4], wrong: 1, why: 'In the tens, 5 − 2 = <b>3</b>, not 4. The correct answer is <b>4,435</b>.' },
    { a: 503, b: 276, hist: [[3, 13], [0, 10, 9], [5]], ans: [7, 2, 3], wrong: 2, why: 'After exchanging, the 5 hundreds should have been crossed out and changed to <b>4</b>. 4 − 2 = 2, so the correct answer is <b>227</b>.' },
    { a: 8004, b: 3678, hist: [[4, 14], [0, 10], [0, 10, 9], [8, 7]], ans: [6, 3, 3, 4], wrong: 1, why: 'The tens became 10, but then 1 ten was exchanged to the ones, so the 10 should be crossed out and changed to <b>9</b>. 9 − 7 = 2, so the correct answer is <b>4,326</b>.' }
  ];
  let i = 0;
  const found = new Set(Object.keys(S.acts).filter(k => k.startsWith('mk-')).map(k => +k.slice(3)));
  function render() {
    const p = P[i], n = String(p.a).length;
    host.innerHTML = `<div class="mk-chips">${P.map((q, k) => `<button type="button" class="chip ${k === i ? 'on' : ''} ${found.has(k) ? 'done' : ''}" data-i="${k}">Notebook ${k + 1}${found.has(k) ? ' ✓' : ''}</button>`).join('')}</div>
      <div class="mk-wrap">
        <div class="nb"><div class="nb-head"><div class="nb-sum">${fmt(p.a)} − ${fmt(p.b)} = ${fmt(+p.ans.slice().reverse().join(''))}?</div></div><div class="nb-paper"><div class="mk-sheet"></div></div></div>
        <div class="card"><h3>Where is the mistake?</h3><p>Click the column that has gone wrong.</p><div class="fb"></div><button type="button" class="btn" data-next hidden>Next notebook ▶</button></div>
      </div>`;
    const sheet = buildSheet($('.mk-sheet', host), { n, top: digitsOf(p.a, n), bot: digitsOf(p.b, n), botLen: String(p.b).length });
    paintHist(sheet, p.hist, null);
    sheet.cols.forEach((c, k) => { c.ans.innerHTML = `<span class="ad">${p.ans[k]}</span>`; });
    const fb = $('.fb', host);
    let solved = false;
    sheet.el.addEventListener('click', e => {
      const c = e.target.closest('.scol[data-col]'); if (!c || solved) return;
      const k = +c.dataset.col;
      if (k === p.wrong) {
        solved = true; c.classList.add('wrongcol');
        fb.className = 'fb good'; fb.innerHTML = `✅ Well spotted! The mistake is in the <b>${PV[k]}</b> column.<br>${p.why}`;
        found.add(i); giveAct(`mk-${i}`, 10);
        if (found.size === P.length) badge('spotter');
        $('[data-next]', host).hidden = false;
        $$('.mk-chips .chip', host)[i].classList.add('done');
      } else {
        c.classList.add('rightcol'); setTimeout(() => c.classList.remove('rightcol'), 900);
        fb.className = 'fb bad'; fb.innerHTML = `The ${PV[k]} column is correct. Check each column again, starting with the ones.`;
      }
    });
    $$('.mk-chips .chip', host).forEach(b => b.addEventListener('click', () => { i = +b.dataset.i; render(); }));
    $('[data-next]', host).addEventListener('click', () => { i = (i + 1) % P.length; render(); });
  }
  render();
}

function setupKeywords(host) {
  const W = [['how many are left', '−'], ['altogether', '+'], ['difference', '−'], ['how many more', '−'], ['total', '+'], ['remain', '−'], ['fewer', '−'], ['in all', '+'], ['spent', '−'], ['how much further', '−'], ['sum', '+'], ['take away', '−']];
  const done = new Set();
  host.innerHTML = `<div class="kw-grid">${W.map(([w], k) => `<div class="kw" data-i="${k}"><b>"${w}"</b><span><button type="button" class="kb" data-o="+" aria-label="add">➕</button> <button type="button" class="kb" data-o="−" aria-label="subtract">➖</button></span></div>`).join('')}</div><div class="fb"></div>`;
  const fb = $('.fb', host);
  $$('.kw', host).forEach(card => card.addEventListener('click', e => {
    const b = e.target.closest('.kb'); if (!b) return;
    const k = +card.dataset.i, [w, op] = W[k];
    if (done.has(k)) return;
    if (b.dataset.o === op) {
      done.add(k); card.classList.add('right'); $$('.kb', card).forEach(x => { x.disabled = true; if (x.dataset.o !== op) x.style.visibility = 'hidden'; });
      fb.className = 'fb good'; fb.textContent = `✅ "${w}" usually means ${op === '−' ? 'subtract' : 'add'}.`;
      if (done.size === W.length) { fb.textContent = '🎉 All clue words sorted! But always read the whole question; clue words are only a clue.'; giveAct('kw-1', 20); }
    } else {
      card.classList.remove('wrong'); void card.offsetWidth; card.classList.add('wrong');
      fb.className = 'fb bad'; fb.textContent = op === '−' ? `Think again: "${w}" means something is taken away or compared.` : `Think again: "${w}" means putting amounts together.`;
    }
  }));
}

/* ----- word-problem detective ----- */
const WP1 = [
  { id: 'library', emoji: '📚', story: 'A library has [856] books. Students borrow [327] books. How many books are left?', big: 856, small: 327, find: ['How many books are left in the library', 'How many books there are altogether', 'How many students borrowed books'], fi: 0, sentence: 'There are {} books left in the library.' },
  { id: 'pencils', emoji: '✏️', story: 'A shop had [1,250] pencils. It sold [685] pencils. How many pencils remain?', big: 1250, small: 685, find: ['How many pencils were sold', 'How many pencils are left in the shop', 'How much the pencils cost'], fi: 1, sentence: 'The shop has {} pencils left.' },
  { id: 'school', emoji: '🏫', story: 'A school has [2,450] students. If [1,875] are present, how many are absent?', big: 2450, small: 1875, find: ['How many students are present', 'How many students are absent', 'How many classes there are'], fi: 1, sentence: '{} students are absent.' },
  { id: 'train', emoji: '🚆', story: 'A train journey is [3,250] km long. The train has travelled [1,875] km. How far does it still have to travel?', big: 3250, small: 1875, find: ['How far the train still has to travel', 'How far the train has already travelled', 'How fast the train is going'], fi: 0, sentence: 'The train still has to travel {} km.' },
  { id: 'money', emoji: '💰', story: 'Sara saved Rs. [5,000]. She spent Rs. [2,785]. How much money does she have left?', big: 5000, small: 2785, find: ['How much Sara spent', 'How much money Sara has left', 'How much Sara saved'], fi: 1, sentence: 'Sara has Rs. {} left.' },
  { id: 'toys', emoji: '🧸', story: 'A factory produced [4,500] toys. It produced [2,875] toys on Monday. How many more toys were produced on the other days?', big: 4500, small: 2875, find: ['How many toys were made on Monday', 'How many toys were made altogether', 'How many toys were made on the other days'], fi: 2, sentence: '{} toys were produced on the other days.' }
];
const WP2 = [
  { id: 'stadium', emoji: '🏟️', story: 'A cricket stadium has [6,000] seats. At today\'s match, [4,268] seats are filled. How many seats are empty?', big: 6000, small: 4268, find: ['How many seats are filled', 'How many seats are empty', 'How many players there are'], fi: 1, sentence: '{} seats are empty.' },
  { id: 'stamps', emoji: '📮', story: 'Ali has collected [1,402] stamps. Bilal has collected [3,015] stamps. How many more stamps does Bilal have than Ali?', big: 3015, small: 1402, find: ['How many stamps they have altogether', 'How many more stamps Bilal has than Ali', 'How many stamps Ali gave away'], fi: 1, sentence: 'Bilal has {} more stamps than Ali.', tip: 'Careful! The bigger number comes second in this story.' },
  { id: 'plane', emoji: '✈️', story: 'A plane must fly [8,240] km and will stop [3] times on the way. So far it has flown [5,675] km. How much further must it fly?', big: 8240, small: 5675, find: ['How many stops the plane makes', 'How far the plane has flown', 'How much further the plane must fly'], fi: 2, sentence: 'The plane must fly {} km further.', tip: 'Not every number in the story is needed!' },
  { id: 'shop', emoji: '🛒', story: 'A shopkeeper had Rs. [9,000] at the start of the day. After paying her bills she had Rs. [4,375] left. How much did she spend?', big: 9000, small: 4375, find: ['How much money she spent', 'How much money she has now', 'How much money she had at the start'], fi: 0, sentence: 'She spent Rs. {}.', tip: 'This is a missing difference: start − end = amount spent.' },
  { id: 'cricket', emoji: '🏏', story: 'A cricket team wants to score [1,000] runs this season. After [7] matches they have scored [763] runs. How many more runs do they need?', big: 1000, small: 763, find: ['How many matches they played', 'How many more runs they need', 'How many runs they scored altogether'], fi: 1, sentence: 'They need {} more runs.' },
  { id: 'reading', emoji: '📖', story: 'Hina\'s book has [1,215] pages. She reads [25] pages every day and has read [879] pages so far. How many pages are left to read?', big: 1215, small: 879, find: ['How many pages she reads each day', 'How many pages are left to read', 'How many pages the book has'], fi: 1, sentence: 'Hina has {} pages left to read.' }
];

function wordSolved() {
  const n = Object.keys(S.acts).filter(k => k.startsWith('wp-')).length;
  if (n >= 3) badge('detective');
  if (n >= 12) badge('superdetective');
}

class Detective {
  constructor(host, problems) { this.host = host; this.P = problems; this.idx = 0; this.render(); }
  render() {
    const p = this.P[this.idx];
    this.found = new Set();
    const storyHTML = p.story.replace(/\[([\d,]+)\]/g, (_, v) => `<span class="ntag" data-v="${parseNum(v)}">${v}</span>`);
    this.host.innerHTML = `<div class="det">
      <div class="det-chips">${this.P.map((q, i) => `<button type="button" class="chip ${i === this.idx ? 'on' : ''} ${S.acts['wp-' + q.id] ? 'done' : ''}" data-i="${i}">${q.emoji} ${i + 1}${S.acts['wp-' + q.id] ? ' ✓' : ''}</button>`).join('')}</div>
      <div class="det-grid">
        <div class="card">
          <div class="det-card"><div class="det-pic" aria-hidden="true">${p.emoji}</div><p class="det-story">${storyHTML}</p></div>
          <ol class="det-steps">${['Read', 'Numbers', 'Find', 'Operation', 'Solve', 'Answer'].map((t, i) => `<li data-s="${i}">${i + 1}. ${t}</li>`).join('')}</ol>
          <div class="det-body"></div>
        </div>
        <div class="det-nb"></div>
      </div></div>`;
    this.root = $('.det', this.host);
    $$('.det-chips .chip', this.host).forEach(b => b.addEventListener('click', () => { this.idx = +b.dataset.i; this.render(); }));
    $$('.ntag', this.host).forEach(t => t.addEventListener('click', () => this.tagClick(t)));
    this.go(0);
  }
  go(s) {
    const p = this.P[this.idx];
    this.step = s;
    $$('.det-steps li', this.host).forEach((li, i) => { li.classList.toggle('done', i < s); li.classList.toggle('cur', i === s); });
    this.root.classList.toggle('pick', s === 1);
    const body = $('.det-body', this.host);
    const nbHost = $('.det-nb', this.host);
    if (s < 4) nbHost.innerHTML = `<div class="card center" style="text-align:center"><div class="mascot-big">${MASCOT}</div><p><b>Think first!</b> The notebook opens at step 5.</p></div>`;
    if (s === 0) {
      body.innerHTML = `<p class="det-q">📖 Read the story carefully. What is happening?</p><button type="button" class="btn">I've read it ✓</button>`;
      $('button', body).onclick = () => this.go(1);
    } else if (s === 1) {
      body.innerHTML = `<p class="det-q">🔢 Click the <b>important numbers</b> in the story.</p>${p.tip && p.tip.startsWith('Not') ? `<div class="tipbox">💡 ${p.tip}</div>` : ''}<div class="fb"></div>`;
    } else if (s === 2) {
      body.innerHTML = `<p class="det-q">🎯 What do we need to find?</p><div class="opt-row" style="flex-direction:column;align-items:stretch">${p.find.map((f, i) => `<button type="button" class="opt" data-i="${i}">${f}</button>`).join('')}</div><div class="fb"></div>`;
      $$('.opt', body).forEach(b => b.onclick = () => {
        const fb = $('.fb', body);
        if (+b.dataset.i === p.fi) { b.classList.add('right'); fb.className = 'fb good'; fb.textContent = '✅ Yes! That is what the question asks.'; setTimeout(() => this.go(3), 900); }
        else { b.classList.add('wrong'); fb.className = 'fb bad'; fb.textContent = 'Read the last sentence again. It tells you what to find.'; }
      });
    } else if (s === 3) {
      body.innerHTML = `<p class="det-q">➕➖✖️➗ Which operation should we use?</p><div class="opt-row">${['+', '−', '×', '÷'].map(o => `<button type="button" class="opt" style="font-size:1.4rem;min-width:56px" data-o="${o}">${o}</button>`).join('')}</div><div class="fb"></div>`;
      $$('.opt', body).forEach(b => b.onclick = () => {
        const fb = $('.fb', body), o = b.dataset.o;
        if (o === '−') { b.classList.add('right'); fb.className = 'fb good'; fb.textContent = '✅ Subtraction! We are finding what is left, or the difference.'; setTimeout(() => this.go(4), 900); }
        else { b.classList.add('wrong'); fb.className = 'fb bad'; fb.textContent = o === '+' ? 'Adding would make a bigger number. We want what is left or the difference.' : 'We are not making equal groups here. Think again!'; }
      });
    } else if (s === 4) {
      const opts = shuffle([p.big, p.small]);
      body.innerHTML = `<p class="det-q">📒 Which number goes on <b>top</b> in the notebook?</p>${p.tip && !p.tip.startsWith('Not') ? `<div class="tipbox">💡 ${p.tip}</div>` : ''}<div class="opt-row">${opts.map(v => `<button type="button" class="opt" data-v="${v}">${fmt(v)}</button>`).join('')}</div><div class="fb"></div>`;
      $$('.opt', body).forEach(b => b.onclick = () => {
        const fb = $('.fb', body);
        if (+b.dataset.v === p.big) {
          b.classList.add('right'); $$('.opt', body).forEach(x => x.disabled = true);
          fb.className = 'fb good'; fb.innerHTML = `✅ The bigger number goes on top. Now solve <b>${fmt(p.big)} − ${fmt(p.small)}</b> in the notebook!`;
          new Notebook(nbHost, { a: p.big, b: p.small, mode: 'try', toggle: false, key: `wpnb-${p.id}`, onComplete: r => { notebookDone(r); if (!r.revealed) setTimeout(() => this.go(5), 1500); } });
          if (nbHost.scrollIntoView && innerWidth < 880) nbHost.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else { b.classList.add('wrong'); fb.className = 'fb bad'; fb.textContent = 'In column subtraction the bigger number always goes on top.'; }
      });
    } else if (s === 5) {
      const res = p.big - p.small;
      body.innerHTML = `<p class="det-q">💬 Finish the answer sentence:</p><p class="sentence">${p.sentence.replace('{}', '<input class="num-in" inputmode="numeric" maxlength="6" aria-label="answer">')}</p><button type="button" class="btn green">Check my sentence</button><div class="fb"></div>`;
      const inp = $('.num-in', body), fb = $('.fb', body);
      const check = () => {
        if (parseNum(inp.value) === res) {
          fb.className = 'fb good'; fb.innerHTML = `🎉 Case solved! <i>${p.sentence.replace('{}', fmt(res))}</i>`;
          $$('.det-steps li', this.host).forEach(li => { li.classList.add('done'); li.classList.remove('cur'); });
          if (giveAct('wp-' + p.id, 20)) { const c = $$('.det-chips .chip', this.host)[this.idx]; c.classList.add('done'); c.textContent += ' ✓'; }
          wordSolved(); confetti(60);
          if (this.idx < this.P.length - 1) { const nx = el('button', 'btn', 'Next problem ▶'); nx.type = 'button'; nx.onclick = () => { this.idx++; this.render(); }; body.append(nx); }
        } else { fb.className = 'fb bad'; fb.textContent = 'Look at the answer in your notebook and write that number.'; }
      };
      body.querySelector('.btn').onclick = check;
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
      inp.focus({ preventScroll: true });
    }
  }
  tagClick(t) {
    if (this.step !== 1 || t.classList.contains('found')) return;
    const p = this.P[this.idx], v = +t.dataset.v, fb = $('.det-body .fb', this.host);
    if (v === p.big || v === p.small) {
      t.classList.add('found'); this.found.add(v);
      if (this.found.size === 2) { fb.className = 'fb good'; fb.textContent = '🕵️ Great detective work! You found both important numbers.'; setTimeout(() => this.go(2), 900); }
      else { fb.className = 'fb good'; fb.textContent = '✅ Good! Find the other important number.'; }
    } else {
      t.classList.remove('nope'); void t.offsetWidth; t.classList.add('nope');
      fb.className = 'fb bad'; fb.textContent = 'Hmm, does that number help answer the question? Read the question again.';
    }
  }
}

/* ----- practice levels ----- */
const LEVELS = [
  { name: 'Level 1 – Easy', qs: [[45, 12], [68, 25], [79, 36], [87, 42]] },
  { name: 'Level 2 – Exchanging', qs: [[52, 28], [63, 47], [81, 56], [74, 38]] },
  { name: 'Level 3 – Three digits', qs: [[486, 253], [624, 378], [735, 468], [902, 457]] },
  { name: 'Level 4 – Four digits', qs: [[7856, 3421], [6302, 2785], [8004, 3678], [9120, 4856]] },
  { name: 'Level 5 – Expert', qs: [[5000, 2746], [7003, 4589], [8010, 3675]] }
];
const levelDone = li => LEVELS[li].qs.every((_, q) => (S.stars[`L${li}-${q}`] || 0) > 0);
const levelOpen = li => li === 0 || levelDone(li - 1) || S.unlocked[li];
const levelRefresh = [];

function setupLevel(host, li) {
  const L = LEVELS[li];
  let qi = 0;
  host.innerHTML = `<div class="lvl-wrap">
    <div class="lvl-lock" hidden><div class="big">🔒</div><h3>This level is locked</h3><p>Finish <b>${li > 0 ? LEVELS[li - 1].name : ''}</b> to unlock it.</p><button type="button" class="btn" data-back>◀ Go to ${li > 0 ? LEVELS[li - 1].name : ''}</button><button type="button" class="linkish" data-unlock>Teacher: unlock this level</button></div>
    <div class="lvl-bar"><div class="lvl-chips"></div><div class="lvl-score"></div></div>
    <div class="lvl-nb"></div>
    <div class="lvl-next"></div>
  </div>`;
  const nb = new Notebook($('.lvl-nb', host), {
    mode: 'try', onComplete: r => {
      notebookDone(r);
      chips();
      const next = $('.lvl-next', host);
      next.innerHTML = '';
      if (r.revealed) return;
      if (levelDone(li) && !S.levels[li]) {
        S.levels[li] = true; saveStore();
        toast(`🏁 <b>${L.name}</b> complete!${li < 4 ? ` Level ${li + 2} unlocked!` : ''}`);
        if (LEVELS.every((_, k) => levelDone(k))) badge('levels');
        levelRefresh.forEach(f => f());
      }
      const nextQ = L.qs.findIndex((_, q) => q > qi && !(S.stars[`L${li}-${q}`] > 0));
      const anyLeft = L.qs.findIndex((_, q) => !(S.stars[`L${li}-${q}`] > 0));
      const target = nextQ >= 0 ? nextQ : anyLeft >= 0 ? anyLeft : (qi < L.qs.length - 1 ? qi + 1 : -1);
      if (target >= 0) {
        const b = el('button', 'btn big', 'Next question ▶'); b.type = 'button'; b.onclick = () => loadQ(target); next.append(b);
      } else {
        const b = el('button', 'btn big green', li < 4 ? `Go to Level ${li + 2} ▶` : 'Go to the Final Assessment ▶'); b.type = 'button';
        b.onclick = () => goSlide(currentSlide + 1); next.append(b);
      }
    }
  });
  function chips() {
    $('.lvl-chips', host).innerHTML = L.qs.map(([a, b], q) => {
      const st = S.stars[`L${li}-${q}`] || 0;
      return `<button type="button" class="chip ${q === qi ? 'on' : ''} ${st ? 'done' : ''}" data-q="${q}">Q${q + 1}<small>${st ? '★'.repeat(st) + '☆'.repeat(3 - st) : '☆☆☆'}</small></button>`;
    }).join('');
    $$('.lvl-chips .chip', host).forEach(b => b.onclick = () => loadQ(+b.dataset.q));
    const got = L.qs.reduce((s, _, q) => s + (S.stars[`L${li}-${q}`] || 0), 0);
    $('.lvl-score', host).textContent = `⭐ ${got} / ${L.qs.length * 3}`;
  }
  function loadQ(q) {
    qi = q; nb.o.key = `L${li}-${q}`; nb.mode = 'try';
    nb.load(...L.qs[q]);
    $('.lvl-next', host).innerHTML = '';
    chips();
  }
  function lock() { $('.lvl-lock', host).hidden = levelOpen(li); }
  $('[data-unlock]', host).onclick = () => { S.unlocked[li] = true; saveStore(); lock(); };
  $('[data-back]', host).onclick = () => goSlide(currentSlide - 1);
  levelRefresh.push(() => { lock(); chips(); });
  loadQ(0); lock();
}

/* ----- final assessment ----- */
function setupAssessment(host) {
  const ITEMS = [
    { a: 81, b: 56 },
    { a: 1500, b: 875, story: '🥚 A farm had <b>1,500</b> eggs. It sold <b>875</b> eggs. How many eggs are left?' },
    { a: 735, b: 468 },
    { a: 3040, b: 1265, story: '📚 A bookshop had <b>3,040</b> books. It sold <b>1,265</b> books. How many books are left?' },
    { a: 6302, b: 2785 },
    { a: 2600, b: 1948, story: '🚌 A bus trip is <b>2,600</b> km long. The bus has gone <b>1,948</b> km. How much further must it go?' },
    { a: 7003, b: 4589 },
    { a: 4000, b: 1358, story: '💰 Ali had Rs. <b>4,000</b>. He spent Rs. <b>1,358</b>. How much money is left?' }
  ];
  let idx, results, t0, timer;
  const clock = () => { const s = Math.floor((Date.now() - t0) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function intro() {
    clearInterval(timer);
    const prev = S.assess ? `<p class="small">Your best so far: ⭐ ${S.assess.stars} / ${ITEMS.length * 3} in ${S.assess.time}.</p>` : '';
    host.innerHTML = `<div class="card as-wrap" style="text-align:center">
      <div class="mascot-big">${MASCOT}</div>
      <h3>Ready for the final challenge?</h3>
      <p><b>${ITEMS.length} questions</b>: column subtraction and word problems. No hints this time, but you can try again if a digit is wrong.</p>
      <p class="small">⏱ The timer is just for fun. Take your time and be careful!</p>${prev}
      <button type="button" class="btn big">Start the assessment ▶</button></div>`;
    $('button', host).onclick = start;
  }
  function start() { idx = 0; results = []; t0 = Date.now(); clearInterval(timer); timer = setInterval(() => { const t = $('.timer', host); if (t) t.textContent = '⏱ ' + clock(); }, 1000); show(); }
  function show() {
    const it = ITEMS[idx];
    host.innerHTML = `<div class="as-wrap">
      <div class="as-head"><h3 style="margin:0">Question ${idx + 1} of ${ITEMS.length}</h3><div class="timer">⏱ ${clock()}</div></div>
      ${it.story ? `<div class="card as-story">${it.story}</div>` : ''}
      <div class="as-nb"></div><div class="lvl-next"></div></div>`;
    new Notebook($('.as-nb', host), {
      a: it.a, b: it.b, mode: 'try', toggle: false, hints: false, working: false, reveal: false, key: `A-${idx}`,
      onSkip: () => { results[idx] = 0; next(); },
      onComplete: r => { notebookDone(r); results[idx] = r.stars; const b = el('button', 'btn big', idx < ITEMS.length - 1 ? 'Next question ▶' : 'See my results 🎉'); b.type = 'button'; b.onclick = next; $('.lvl-next', host).append(b); }
    });
  }
  function next() { idx++; if (idx < ITEMS.length) show(); else summary(); }
  function summary() {
    clearInterval(timer);
    const stars = results.reduce((a, b) => a + (b || 0), 0), time = clock();
    if (!S.assess || stars > S.assess.stars) S.assess = { stars, time, of: ITEMS.length * 3 };
    saveStore(); badge('master');
    const msg = stars >= 20 ? 'Outstanding! You are a true Subtraction Master!' : stars >= 14 ? 'Great job! You really know your column subtraction.' : 'Well done for finishing! Keep practising the levels to grow even stronger.';
    host.innerHTML = `<div class="card as-wrap" style="text-align:center">
      <h3>🎉 Assessment complete!</h3>
      <div class="bigscore">⭐ ${stars} / ${ITEMS.length * 3}</div>
      <p>Time: <b>${time}</b></p><p>${msg}</p>
      <div class="as-results">${ITEMS.map((it, k) => `<div>${fmt(it.a)} − ${fmt(it.b)}<br>${results[k] ? '★'.repeat(results[k]) + '☆'.repeat(3 - results[k]) : '⏭ skipped'}</div>`).join('')}</div>
      <div class="row" style="justify-content:center"><button type="button" class="btn big green" data-cert>🎓 Get my certificate</button><button type="button" class="btn ghost" data-again>🔁 Try again</button></div></div>`;
    confetti(140);
    $('[data-cert]', host).onclick = () => goSlide(slides.length - 1);
    $('[data-again]', host).onclick = start;
  }
  intro();
}

/* ----- certificate ----- */
function renderCertificate() {
  const host = $('#certificate');
  const levels = LEVELS.filter((_, k) => levelDone(k)).length;
  const d = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  host.innerHTML = `<div class="cert" id="cert"><div class="cert-inner">
    <div class="mascot-c">${MASCOT}</div>
    <h2>Certificate of Achievement</h2>
    <p>This certificate is proudly awarded to</p>
    <div class="cname">${escapeHTML(S.name) || '&nbsp;'}</div>
    <p>for completing the Year 4 subtraction challenge and becoming a</p>
    <div class="ctitle">⭐ SUBTRACTION MASTER ⭐</div>
    <div class="cert-stats">
      <div><b>${totalPoints()}</b>points</div>
      <div><b>${totalStars()}</b>stars</div>
      <div><b>${levels} / 5</b>levels</div>
      <div><b>${S.assess ? `${S.assess.stars} / ${S.assess.of}` : '–'}</b>assessment</div>
    </div>
    <div class="cert-badges" title="Badges earned">${S.badges.map(b => BADGES[b] ? BADGES[b].icon : '').join(' ') || '<span class="small">Earn badges by solving sums!</span>'}</div>
    <div class="cert-foot"><div>Date: ${d}</div><div>Signed: Professor Minus 🦉</div><div>Teacher: ____________</div></div>
  </div></div>`;
  $('#certName').value = S.name;
}
function escapeHTML(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* ---------- 5. DECK ---------- */
let slides = [], currentSlide = 0;
const enterHooks = {};

function goSlide(i) {
  i = Math.max(0, Math.min(slides.length - 1, i));
  currentSlide = i;
  slides.forEach((s, k) => {
    s.classList.toggle('active', k === i);
    s.classList.toggle('before', k < i);
    s.setAttribute('aria-hidden', k !== i ? 'true' : 'false');
    s.inert = k !== i;
  });
  S.seen[i] = true; saveStore();
  $('#progressBar').style.width = `${(i / (slides.length - 1)) * 100}%`;
  $('#navTitle').textContent = `${i + 1}. ${slides[i].dataset.title}`;
  $$('#dots button').forEach((d, k) => { d.classList.toggle('on', k === i); d.classList.toggle('seen', !!S.seen[k]); d.setAttribute('aria-current', k === i ? 'step' : 'false'); });
  $('#prevBtn').disabled = i === 0;
  $('#nextBtn').disabled = i === slides.length - 1;
  try { history.replaceState(null, '', `#${i + 1}`); } catch (e) { /* file:// in some browsers */ }
  if (enterHooks[i]) enterHooks[i]();
}

function setupMap() {
  const M = [
    ['🍎', 'Understanding', 'Take away & difference', 1], ['🔢', 'Place value', 'Th, H, T, O', 2], ['📒', 'No exchanging', '76 − 34', 3],
    ['🔁', 'Exchanging', '52 − 28', 4], ['💯', 'Three digits', '624 − 378', 5], ['😮', 'Tricky zero', '503 − 276', 6],
    ['🏔️', 'Four digits', '6,302 − 2,785', 7], ['✅', 'Check & mistakes', 'Inverse addition', 8], ['🕵️', 'Word problems', 'Be a detective', 10],
    ['🎮', 'Practice levels', 'Easy → Expert', 13], ['🎯', 'Final assessment', 'Mixed challenge', 18], ['🎓', 'Certificate', 'Your award', 19]
  ];
  const host = $('#missionMap');
  const render = () => {
    host.innerHTML = M.map(([i, t, s, g]) => `<button type="button" data-goto="${g}" class="${S.seen[g] ? 'done' : ''}"><span class="mi">${i}</span><span class="mt">${t}</span><span class="ms">${s}</span></button>`).join('');
  };
  render();
  enterHooks[0] = render;
}

function init() {
  loadStore();
  $$('[data-mascot]').forEach(m => m.innerHTML = MASCOT);
  slides = $$('.slide');

  // dots
  const dots = $('#dots');
  slides.forEach((s, k) => { const b = el('button'); b.type = 'button'; b.title = `${k + 1}. ${s.dataset.title}`; b.setAttribute('aria-label', `Go to slide ${k + 1}: ${s.dataset.title}`); b.onclick = () => goSlide(k); dots.append(b); });
  $('#prevBtn').onclick = () => goSlide(currentSlide - 1);
  $('#nextBtn').onclick = () => goSlide(currentSlide + 1);
  document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) goSlide(+g.dataset.goto); });
  document.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea, select')) return;
    if (!$('#badgeDrawer').hidden) { if (e.key === 'Escape') closeDrawer(); return; }
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); goSlide(currentSlide + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); goSlide(currentSlide - 1); }
    else if (e.key === 'Home') goSlide(0);
    else if (e.key === 'End') goSlide(slides.length - 1);
  });

  // name
  const nameIn = $('#nameInput'), certName = $('#certName');
  nameIn.value = S.name;
  const setName = v => { S.name = v.trim().slice(0, 30); saveStore(); };
  nameIn.addEventListener('input', () => setName(nameIn.value));
  certName.addEventListener('input', () => { setName(certName.value); $('.cname') && ($('.cname').innerHTML = escapeHTML(S.name) || '&nbsp;'); nameIn.value = S.name; });

  // badges drawer
  const drawer = $('#badgeDrawer');
  const openDrawer = () => {
    $('#badgeList').innerHTML = Object.entries(BADGES).map(([id, B]) => `<div class="bdg ${S.badges.includes(id) ? '' : 'locked'}"><div class="bi">${B.icon}</div><b>${B.name}</b><span class="small">${B.desc}</span></div>`).join('');
    drawer.hidden = false; $('#closeDrawer').focus();
  };
  window.closeDrawer = () => { drawer.hidden = true; $('#badgeBtn').focus(); };
  $('#badgeBtn').onclick = openDrawer;
  $('#closeDrawer').onclick = closeDrawer;
  drawer.addEventListener('click', e => { if (e.target === drawer) closeDrawer(); });

  setupMap();
  setupTakeAway($('#takeAway'));
  setupNumberLine($('#numberLine'));
  setupDifference($('#difference'));
  setupPlaceValue($('#pvQuiz'));

  new Notebook($('#nb76'), { a: 76, b: 34, key: 'demo-76-34' });
  new Notebook($('#nb52'), { a: 52, b: 28, key: 'demo-52-28' });
  setupBlocks($('#blocks'));
  new Notebook($('#nb3')).setTabs([[486, 253], [624, 378], [735, 468]]);
  new Notebook($('#nbZero')).setTabs([[503, 276], [902, 457]]);
  new Notebook($('#nb4')).setTabs([[7856, 3421], [6302, 2785], [8004, 3678], [9120, 4856]]);

  setupInverse($('#inverse'));
  setupMistakes($('#mistakes'));
  setupKeywords($('#keywords'));
  new Detective($('#detective1'), WP1);
  new Detective($('#detective2'), WP2);
  $$('[data-level]').forEach(h => setupLevel(h, +h.dataset.level));
  setupAssessment($('#assessment'));

  const certIdx = slides.length - 1;
  enterHooks[certIdx] = renderCertificate;
  $('#printCert').onclick = () => { renderCertificate(); window.print(); };
  const reset = $('#resetAll');
  reset.onclick = () => {
    if (reset.dataset.armed) {
      try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
      location.hash = ''; location.reload();
    } else {
      reset.dataset.armed = '1'; reset.textContent = '⚠️ Click again to erase all progress';
      setTimeout(() => { delete reset.dataset.armed; reset.textContent = '🗑️ Start again'; }, 4000);
    }
  };

  hud();
  const h = parseInt(location.hash.slice(1), 10);
  goSlide(h >= 1 && h <= slides.length ? h - 1 : 0);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}
