// Page logic: builds the outcome grid, asks board-vs-board questions, draws boards.
import { COUNTRIES, TERR, base, label } from './map.js';
import { parsePosition, parseOrderSet, describeOrder } from './orders.js';
import { adjudicate, boardKey } from './adjudicator.js';
import { Judgments, eliminate } from './elimination.js';
import { SAMPLE } from './sample.js';
// MAP_PNG and NAMES_PNG are injected by scripts/build.mjs.

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = { England: '#7b2d8b', France: '#2b7bd4', Italy: '#2e8b3a', Germany: '#454545', Austria: '#c0392b', Turkey: '#c9a227', Russia: '#8a5a2b' };
const STORE = 'dip-equilibrium-v1';

let state = load() || clone(SAMPLE);
let undoStack = [];
let model = null;      // derived from state by compute()
let view = null;       // [i, j] of the board in the viewer

function clone(x) { return JSON.parse(JSON.stringify(x)); }
function load() { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } }
function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* storage unavailable */ } }

// ---------------------------------------------------------------- model
function compute() {
  const pos = parsePosition(state.position);
  const units = pos.units;
  const board = new Map(units.map(u => [base(u.loc), u]));
  const sideOf = c => state.sides[c] || null;
  const countries = { A: COUNTRIES.filter(c => sideOf(c) === 'A'), B: COUNTRIES.filter(c => sideOf(c) === 'B') };
  const neutralCountries = COUNTRIES.filter(c => !sideOf(c));
  const parsed = { A: [], B: [] };
  for (const s of ['A', 'B']) for (const set of state.sets[s]) parsed[s].push(parseOrderSet(set.text, board, countries[s]));
  const neutral = parseOrderSet(state.neutralOrders || '', board, neutralCountries);

  const cells = [], ids = new Map(), boards = new Map();
  parsed.A.forEach((a, i) => {
    cells.push(parsed.B.map((b, j) => {
      const orders = new Map([...neutral.orders, ...a.orders, ...b.orders]);
      const r = adjudicate(units, orders);
      const key = boardKey(r.board);
      if (!ids.has(key)) { ids.set(key, ids.size + 1); boards.set(key, r.board); }
      return { i, j, key, id: ids.get(key), results: r.results, after: r.board };
    }));
  });
  const grid = cells.map(row => row.map(c => c.key));
  const judg = { A: new Judgments(state.judgments.A), B: new Judgments(state.judgments.B) };
  const elim = grid.length && grid[0].length ? eliminate(grid, judg) : { alive: { A: [], B: [] }, log: [], question: null, maxQuestions: 0 };
  model = { pos, units, board, countries, parsed, neutral, cells, ids, boards, judg, elim, crop: cropFor(units, countries) };
  if (!view || !cells[view[0]]?.[view[1]]) view = cells.length && cells[0].length ? [elim.alive.A[0] ?? 0, elim.alive.B[0] ?? 0] : null;
}

// Viewport covering both sides' units and every province they ordered into.
function cropFor(units, countries) {
  const pts = [];
  const mine = new Set([...countries.A, ...countries.B]);
  for (const u of units) if (mine.has(u.country)) pts.push(TERR[u.loc]);
  for (const s of ['A', 'B']) for (const set of state.sets[s]) {
    for (const m of set.text.matchAll(/[A-Za-z]{3}(\/[a-z]{2})?/g)) {
      const t = TERR[m[0].toLowerCase()]; if (t) pts.push(t);
    }
  }
  if (!pts.length) return { x: 0, y: 0, w: 1300, h: 1000 };
  let x0 = Math.min(...pts.map(p => p.x)) - 90, x1 = Math.max(...pts.map(p => p.x)) + 90;
  let y0 = Math.min(...pts.map(p => p.y)) - 70, y1 = Math.max(...pts.map(p => p.y)) + 70;
  let w = Math.max(x1 - x0, 380), h = Math.max(y1 - y0, 300);
  if (w / h < 1.2) w = h * 1.2; else if (w / h > 1.6) h = w / 1.6;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  w = Math.min(w, 1300); h = Math.min(h, 1000);
  return { x: Math.max(0, Math.min(1300 - w, cx - w / 2)), y: Math.max(0, Math.min(1000 - h, cy - h / 2)), w, h };
}

// ---------------------------------------------------------------- drawing
const mapImg = new Image(), namesImg = new Image();
let imgsReady = 0;
mapImg.onload = namesImg.onload = () => { if (++imgsReady === 2) drawAll(); };
mapImg.src = MAP_PNG; namesImg.src = NAMES_PNG;
const canvases = new Map(); // canvas -> draw fn

function attach(canvas, fn) {
  canvases.set(canvas, fn);
  fn();
}
function drawAll() { for (const [c, fn] of canvases) if (c.isConnected) fn(); else canvases.delete(c); }
const sizer = new ResizeObserver(() => drawAll());

function drawBoard(canvas, cell, highlight = new Set()) {
  const crop = model.crop;
  const W = Math.max(200, canvas.clientWidth || 600), H = Math.round(W * crop.h / crop.w);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  canvas.style.height = H + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const s = W / crop.w;
  const P = t => [(t.x - crop.x) * s, (t.y - crop.y) * s];
  if (imgsReady === 2) {
    ctx.drawImage(mapImg, crop.x, crop.y, crop.w, crop.h, 0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.42)'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(namesImg, crop.x, crop.y, crop.w, crop.h, 0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
  } else { ctx.fillStyle = '#c5dfea'; ctx.fillRect(0, 0, W, H); }
  if (!cell) return;
  const r = Math.max(7, Math.min(15, 12 * s));
  const startAt = p => TERR[model.board.get(p).loc];
  // orders
  for (const { order: o, success } of cell.results.values()) {
    const from = P(startAt(o.loc));
    if (o.kind === 'move') arrow(ctx, from, P(TERR[o.dest]), r, success ? '#14212b' : '#b3261e', !success, s);
    else if (o.kind === 'support' || o.kind === 'convoy') {
      const t = P(startAt(o.target));
      const to = o.targetDest ? mid(t, P(TERR[o.targetDest] || TERR[o.targetDest + '/nc'] || startAt(o.target))) : t;
      ctx.save(); ctx.setLineDash([2, 4]); ctx.lineWidth = 2; ctx.strokeStyle = o.kind === 'convoy' ? '#1f4fbf' : '#14212b';
      ctx.beginPath(); ctx.moveTo(...from); ctx.lineTo(...to); ctx.stroke(); ctx.restore();
    }
  }
  for (const u of cell.after.units) unit(ctx, P(TERR[u.loc]), u, r, highlight.has(ukey(u)), false);
  for (const u of cell.after.dislodged) {
    const [x, y] = P(TERR[u.loc]);
    unit(ctx, [x + r * 0.9, y + r * 0.9], u, r * 0.85, highlight.has(dkey(u)), true);
  }
}
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
function arrow(ctx, a, b, r, color, dashed, s) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  const sx = a[0] + ux * r, sy = a[1] + uy * r, ex = b[0] - ux * r * 1.1, ey = b[1] - uy * r * 1.1;
  ctx.save(); ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = Math.max(2, 3 * s);
  if (dashed) ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
  const h = Math.max(8, 11 * s);
  ctx.beginPath(); ctx.moveTo(ex + ux * h * .4, ey + uy * h * .4);
  ctx.lineTo(ex - ux * h - uy * h * .55, ey - uy * h + ux * h * .55);
  ctx.lineTo(ex - ux * h + uy * h * .55, ey - uy * h - ux * h * .55); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function unit(ctx, [x, y], u, r, hi, dislodged) {
  ctx.save();
  if (hi) { ctx.beginPath(); ctx.arc(x, y, r + 6, 0, 7); ctx.fillStyle = '#f2c200'; ctx.fill(); }
  ctx.beginPath();
  if (u.type === 'A') ctx.arc(x, y, r, 0, 7);
  else { const k = r * .95; ctx.roundRect ? ctx.roundRect(x - k, y - k * .8, 2 * k, 1.6 * k, 3) : ctx.rect(x - k, y - k * .8, 2 * k, 1.6 * k); }
  ctx.fillStyle = COLORS[u.country]; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = dislodged ? '#b3261e' : '#fff';
  if (dislodged) ctx.setLineDash([3, 2]);
  ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(r * 1.1)}px Barlow, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(u.type, x, y + 1);
  ctx.restore();
}
const ukey = u => `${u.country}|${u.type}|${u.loc}`;
const dkey = u => `x|${u.country}|${u.type}|${u.loc}`;
const uname = u => `${u.country} ${u.type} ${label(u.loc)}`;

// ---------------------------------------------------------------- rendering
const sideName = s => state.sideNames[s] || (s === 'A' ? 'Side A' : 'Side B');
const setName = (s, i) => state.sets[s][i]?.name || `Set ${i + 1}`;
const cls = s => (s === 'A' ? 'ta' : 'tb');

function render() {
  const { elim, cells } = model;
  const nA = state.sets.A.length, nB = state.sets.B.length;
  const who = s => { const cs = model.countries[s]; return cs.length === 1 && cs[0] === sideName(s) ? cs[0] : `${sideName(s)} (${cs.join(', ') || 'no countries yet'})`; };
  $('scenario').textContent = (state.title ? state.title + '. ' : '') + `${who('A')} against ${who('B')}. You judge boards; dominated order sets drop out.`;
  const answered = state.judgments.A.length + state.judgments.B.length;
  $('stats').innerHTML = [
    `<div class="stat"><b class="a">${elim.alive.A.length}/${nA}</b>${esc(sideName('A'))} sets left</div>`,
    `<div class="stat"><b class="b">${elim.alive.B.length}/${nB}</b>${esc(sideName('B'))} sets left</div>`,
    `<div class="stat"><b>${answered}</b>answers given</div>`,
    `<div class="stat"><b>${elim.maxQuestions ? '≤ ' + elim.maxQuestions : '0'}</b>questions left</div>`,
  ].join('');
  renderAsk(); renderGrid(); renderSurvivors(); renderViewer(); renderAnswers(); renderLog();
}

function diffList(a, b) {
  const bu = new Set(b.units.map(ukey)), bd = new Set(b.dislodged.map(dkey));
  const out = [];
  for (const u of a.units) if (!bu.has(ukey(u))) out.push({ key: ukey(u), text: `${uname(u)}` });
  for (const u of a.dislodged) if (!bd.has(dkey(u))) out.push({ key: dkey(u), text: `${uname(u)} dislodged, ${u.retreats.length ? 'can retreat to ' + u.retreats.map(label).join(', ') : 'no retreat (destroyed)'}` });
  return out;
}

function renderAsk() {
  const q = model.elim.question, el = $('ask');
  canvases.forEach((_, c) => { if (el.contains(c)) canvases.delete(c); });
  if (!q) {
    const errs = model.pos.errors.length;
    el.innerHTML = `<div class="done"><h2>${errs ? 'Fix the position to start' : 'No questions left'}</h2>
      <p>${errs ? 'The position has errors; see Setup below.' : 'No answer could remove any more order sets. What remains is playable: no order set is strictly worse than another against everything the enemy might still play.'}</p>
      ${errs ? '' : `<p>${survivorSentence('A')}</p><p>${survivorSentence('B')}</p>
      <h3 style="margin:18px 0 8px">Boards that can still happen</h3>
      <div class="scroll"><table class="outcomes">${survivorTable()}</table></div>
      <p class="hint">Click a board to view it below. Edit or remove an answer to change the outcome.</p>`}</div>`;
    el.querySelectorAll('.cell').forEach(b => b.addEventListener('click', () => { view = [+b.dataset.i, +b.dataset.j]; renderGrid(); renderViewer(); $('viewTitle').scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
    return;
  }
  const { side, better: s, worse: s2, against: t, x, y } = q;
  const other = side === 'A' ? 'B' : 'A';
  const bx = model.boards.get(x), by = model.boards.get(y);
  const cx = side === 'A' ? model.cells[s][t] : model.cells[t][s];
  const cy = side === 'A' ? model.cells[s2][t] : model.cells[t][s2];
  const dx = diffList(bx, by), dy = diffList(by, bx);
  const fig = (id, c, d, setIdx) => `<figure><canvas class="map" id="${id}" aria-label="Board ${c.id}"></canvas>
    <figcaption><h3><span>Board ${c.id}</span><span class="${cls(side)}">${esc(setName(side, setIdx))}</span></h3>
    ${d.length ? `<ul class="diff">${d.map(z => `<li>${esc(z.text)}</li>`).join('')}</ul>` : '<p class="same">Nothing here that the other board lacks.</p>'}</figcaption></figure>`;
  el.innerHTML = `<h2>Is either board better for <span class="${cls(side)}">${esc(sideName(side))}</span>?</h2>
    <p class="ctx">If ${esc(sideName(other))} plays <b>${esc(setName(other, t))}</b>, ${esc(sideName(side))} gets board ${cx.id} from <b>${esc(setName(side, s))}</b> and board ${cy.id} from <b>${esc(setName(side, s2))}</b>. Ringed units differ.</p>
    <div class="pair">${fig('qx', cx, dx, s)}${fig('qy', cy, dy, s2)}</div>
    <div class="answers">
      <button data-v="x" id="ansX">Board ${cx.id} is better</button>
      <button data-v="neither" id="ansN">Neither</button>
      <button data-v="y" id="ansY">Board ${cy.id} is better</button>
    </div>
    <p class="hint">"Better" means strictly better for ${esc(sideName(side))}. Choose Neither if they are as good as each other or you can't say. Keys: ← first board, → second board, N neither.</p>`;
  const hx = new Set(dx.map(z => z.key)), hy = new Set(dy.map(z => z.key));
  const qx = $('qx'), qy = $('qy');
  sizer.observe(qx); sizer.observe(qy);
  attach(qx, () => drawBoard(qx, cx, hx));
  attach(qy, () => drawBoard(qy, cy, hy));
  el.querySelectorAll('.answers button').forEach(b => b.addEventListener('click', () => answer(b.dataset.v)));
}

function survivorTable() {
  const { alive } = model.elim;
  let h = `<thead><tr><th></th>${alive.B.map(j => `<th class="cb">${esc(setName('B', j))}</th>`).join('')}</tr></thead><tbody>`;
  for (const i of alive.A) {
    h += `<tr><th class="ca">${esc(setName('A', i))}</th>`;
    for (const j of alive.B) { const c = model.cells[i][j]; h += `<td><button class="cell" data-i="${i}" data-j="${j}"><b>#${c.id}</b>${esc(summary(c).join(', ') || 'no change')}</button></td>`; }
    h += '</tr>';
  }
  return h + '</tbody>';
}
function survivorSentence(s) {
  const alive = model.elim.alive[s].map(i => `<b>${esc(setName(s, i))}</b>`);
  return `<span class="${cls(s)}">${esc(sideName(s))}</span>: ${alive.join(', ') || 'none'}.`;
}

function renderGrid() {
  const { cells, elim } = model;
  const q = elim.question;
  const qcells = new Set();
  if (q) {
    const pair = (a, b) => (q.side === 'A' ? `${a},${b}` : `${b},${a}`);
    qcells.add(pair(q.better, q.against)); qcells.add(pair(q.worse, q.against));
  }
  const deadA = i => !elim.alive.A.includes(i), deadB = j => !elim.alive.B.includes(j);
  let h = `<thead><tr><th><span class="ta">${esc(sideName('A'))}</span> \\ <span class="tb">${esc(sideName('B'))}</span></th>`;
  state.sets.B.forEach((_, j) => { h += `<th class="cb ${deadB(j) ? 'dead' : ''}">${esc(setName('B', j))}</th>`; });
  h += '</tr></thead><tbody>';
  cells.forEach((row, i) => {
    h += `<tr><th class="ca ${deadA(i) ? 'dead' : ''}">${esc(setName('A', i))}</th>`;
    row.forEach((c, j) => {
      const k = [deadA(i) || deadB(j) ? 'dead' : '', view && view[0] === i && view[1] === j ? 'sel' : '', qcells.has(`${i},${j}`) ? 'q' : ''].join(' ');
      h += `<td class="${k}"><button class="cell" data-i="${i}" data-j="${j}" title="${esc(summary(c).join('; ') || 'No change')}"><b>#${c.id}</b>${esc(summary(c).join(', ') || 'no change')}</button></td>`;
    });
    h += '</tr>';
  });
  $('grid').innerHTML = h + '</tbody>';
  $('grid').querySelectorAll('.cell').forEach(b => b.addEventListener('click', () => { view = [+b.dataset.i, +b.dataset.j]; renderGrid(); renderViewer(); $('viewTitle').scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
}
function summary(c) {
  const out = [];
  for (const { order: o, success } of c.results.values()) if (o.kind === 'move' && success) out.push(`${label(o.loc)}→${label(o.dest)}`);
  for (const d of c.after.dislodged) out.push(`${label(d.loc)} dislodged`);
  return out;
}

function renderSurvivors() {
  const { elim } = model;
  $('survivors').innerHTML = ['A', 'B'].map(s => {
    const items = state.sets[s].map((_, i) => {
      const gone = elim.log.find(l => l.side === s && l.set === i);
      return gone ? `<li class="out">${esc(setName(s, i))}<span>dominated by ${esc(setName(s, gone.by))} (step ${gone.step})</span></li>` : `<li><b>${esc(setName(s, i))}</b></li>`;
    });
    return `<div><h3 class="${cls(s)}">${esc(sideName(s))}</h3><ul>${items.join('') || '<li class="out">No order sets yet</li>'}</ul></div>`;
  }).join('');
}

function renderViewer() {
  const cv = $('viewer');
  sizer.observe(cv);
  if (!view) { attach(cv, () => drawBoard(cv, null)); $('viewRes').innerHTML = ''; $('viewTitle').textContent = 'Board viewer'; return; }
  const c = model.cells[view[0]][view[1]];
  $('viewTitle').textContent = `Board #${c.id}: ${setName('A', view[0])} vs ${setName('B', view[1])}`;
  attach(cv, () => drawBoard(cv, c));
  const items = [...c.results.values()].map(({ order, success }) => {
    const t = describeOrder(order, model.board);
    return `<li class="${success || order.kind === 'hold' ? '' : 'f'}">${esc(t)}${order.kind === 'hold' ? '' : success ? '' : ' (fails)'}</li>`;
  });
  for (const d of c.after.dislodged) items.push(`<li class="f">${esc(uname(d))} dislodged: ${d.retreats.length ? 'retreats ' + esc(d.retreats.map(label).join(', ')) : 'no retreat'}</li>`);
  $('viewRes').innerHTML = items.join('');
  const present = [...new Set(model.units.map(u => u.country))];
  $('legend').innerHTML = present.map(c => `<span><i style="background:${COLORS[c]}"></i>${esc(c)}${state.sides[c] && sideName(state.sides[c]) !== c ? ' (' + esc(sideName(state.sides[c])) + ')' : state.sides[c] ? '' : ' (neither side)'}</span>`).join('') + '<span>Solid arrow: move succeeds. Dashed red: move fails. Dotted: support or convoy.</span>';
}

function renderAnswers() {
  const rows = [];
  for (const s of ['A', 'B']) for (const [x, y, v] of state.judgments[s]) {
    const ix = model.ids.get(x), iy = model.ids.get(y);
    if (!ix || !iy) continue;
    const text = v === 'x' ? `#${ix} better than #${iy}` : v === 'y' ? `#${iy} better than #${ix}` : `#${ix} and #${iy}: neither better`;
    rows.push(`<li><span><span class="${cls(s)}">${esc(sideName(s))}</span>: ${text}</span><button class="small" data-s="${s}" data-x="${esc(x)}" data-y="${esc(y)}">Remove</button></li>`);
  }
  const hidden = state.judgments.A.length + state.judgments.B.length - rows.length;
  $('answers').innerHTML = (rows.join('') || '<li><span class="note">No answers yet.</span></li>') + (hidden ? `<li><span class="note">${hidden} saved answer${hidden > 1 ? 's' : ''} about boards not in the current grid.</span></li>` : '');
  $('answers').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    pushUndo();
    state.judgments[b.dataset.s] = state.judgments[b.dataset.s].filter(([x, y]) => !(x === b.dataset.x && y === b.dataset.y));
    update();
  }));
}

function renderLog() {
  const { log } = model.elim;
  $('log').innerHTML = log.length ? log.map(l => {
    const other = l.side === 'A' ? 'B' : 'A';
    return `<li>Step ${l.step}: <span class="${cls(l.side)}">${esc(sideName(l.side))}</span> drops <b>${esc(setName(l.side, l.set))}</b>. <b>${esc(setName(l.side, l.by))}</b> gives a better board against ${l.against.map(t => esc(setName(other, t))).join(', ')}.</li>`;
  }).join('') : '<li class="note">Nothing eliminated yet.</li>';
}

// ---------------------------------------------------------------- setup editors
function renderSetup() {
  $('position').value = state.position;
  $('neutral').value = state.neutralOrders || '';
  $('nameA').value = state.sideNames.A; $('nameB').value = state.sideNames.B;
  $('sides').innerHTML = COUNTRIES.map(c => `<label for="side-${c}">${c}</label><select id="side-${c}" data-c="${c}">
    <option value="">Neither side</option><option value="A">Side A</option><option value="B">Side B</option></select>`).join('');
  $('sides').querySelectorAll('select').forEach(sel => {
    sel.value = state.sides[sel.dataset.c] || '';
    sel.addEventListener('change', () => { if (sel.value) state.sides[sel.dataset.c] = sel.value; else delete state.sides[sel.dataset.c]; update(); });
  });
  for (const s of ['A', 'B']) renderSets(s);
}
function renderSets(s) {
  $('sets' + s).innerHTML = state.sets[s].map((set, i) => `<div class="set">
    <div class="row"><input id="name-${s}-${i}" value="${esc(set.name)}" aria-label="Order set name"><button class="small" data-del="${i}">Remove</button></div>
    <textarea id="text-${s}-${i}" rows="4" spellcheck="false" aria-label="Orders">${esc(set.text)}</textarea>
    <ul class="err" id="err-${s}-${i}"></ul></div>`).join('');
  state.sets[s].forEach((set, i) => {
    $(`name-${s}-${i}`).addEventListener('input', e => { set.name = e.target.value; soon(); });
    $(`text-${s}-${i}`).addEventListener('input', e => { set.text = e.target.value; soon(); });
  });
  $('sets' + s).querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => { state.sets[s].splice(+b.dataset.del, 1); renderSets(s); update(); }));
}
function renderErrors() {
  $('posErr').innerHTML = model.pos.errors.map(e => `<li>${esc(e)}</li>`).join('');
  $('neutralErr').innerHTML = model.neutral.errors.map(e => `<li>${esc(e)}</li>`).join('');
  for (const s of ['A', 'B']) model.parsed[s].forEach((p, i) => { const el = $(`err-${s}-${i}`); if (el) el.innerHTML = p.errors.map(e => `<li>${esc(e)}</li>`).join(''); });
}

// ---------------------------------------------------------------- actions
function update() { compute(); render(); renderErrors(); save(); }
let timer = 0;
function soon() { clearTimeout(timer); timer = setTimeout(update, 250); }
function pushUndo() { undoStack.push(clone(state.judgments)); if (undoStack.length > 200) undoStack.shift(); }
function answer(v) {
  const q = model.elim.question;
  if (!q) return;
  pushUndo();
  const j = model.judg[q.side];
  const err = j.set(q.x, q.y, v);
  if (err) { undoStack.pop(); return; }
  state.judgments[q.side] = state.judgments[q.side].filter(([a, b]) => !((a === q.x && b === q.y) || (a === q.y && b === q.x)));
  state.judgments[q.side].push(v === 'y' ? [q.y, q.x, 'x'] : [q.x, q.y, v]);
  update();
}

$('position').addEventListener('input', e => { state.position = e.target.value; soon(); });
$('neutral').addEventListener('input', e => { state.neutralOrders = e.target.value; soon(); });
$('nameA').addEventListener('input', e => { state.sideNames.A = e.target.value; soon(); });
$('nameB').addEventListener('input', e => { state.sideNames.B = e.target.value; soon(); });
for (const s of ['A', 'B']) $('add' + s).addEventListener('click', () => {
  state.sets[s].push({ name: `Set ${state.sets[s].length + 1}`, text: '' });
  renderSets(s); update();
  $(`text-${s}-${state.sets[s].length - 1}`).focus();
});
$('undo').addEventListener('click', () => { if (undoStack.length) { state.judgments = undoStack.pop(); update(); } });
$('resetAns').addEventListener('click', () => { pushUndo(); state.judgments = { A: [], B: [] }; update(); });
$('copy').addEventListener('click', async () => {
  const txt = JSON.stringify(state, null, 1);
  $('io').value = txt;
  try { await navigator.clipboard.writeText(txt); $('ioMsg').textContent = 'Copied.'; } catch { $('ioMsg').textContent = 'Select the text above and copy it.'; }
});
$('load').addEventListener('click', () => {
  try {
    const s = JSON.parse($('io').value);
    if (!s.position || !s.sets?.A || !s.sets?.B) throw new Error('missing fields');
    s.judgments ||= { A: [], B: [] }; s.sideNames ||= { A: 'Side A', B: 'Side B' }; s.sides ||= {};
    state = s; undoStack = []; view = null; renderSetup(); update(); $('ioMsg').textContent = 'Loaded.';
  } catch (e) { $('ioMsg').textContent = 'Could not read that: ' + e.message; }
});
$('sample').addEventListener('click', () => { state = clone(SAMPLE); undoStack = []; view = null; renderSetup(); update(); $('ioMsg').textContent = 'Sample restored.'; });
document.addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (!model.elim.question) return;
  const v = { ArrowLeft: 'x', ArrowRight: 'y', n: 'neither', N: 'neither' }[e.key];
  if (v) { e.preventDefault(); answer(v); }
});

renderSetup();
update();
