// Movement-phase adjudicator for standard Diplomacy rules (DATC-style), using
// Kruijswijk's guess-and-check resolution. Convoy paradoxes use the Szykman rule.
import { base, isSea, fleetNeighbours, armyNeighbours, label } from './map.js';

const UNRESOLVED = 0, GUESSING = 1, RESOLVED = 2;

/**
 * @param units  [{country, type, loc}]
 * @param orders Map(province -> normalized order) — units without an order hold.
 * @returns {results: Map(province -> {order, success}), board: Board}
 */
export function adjudicate(units, orders) {
  const unitAt = new Map(units.map(u => [base(u.loc), u]));
  const list = units.map(u => orders.get(base(u.loc)) || { kind: 'hold', loc: base(u.loc) });
  const N = list.length;
  const idx = new Map(list.map((o, i) => [o.loc, i]));
  const country = i => unitAt.get(list[i].loc).country;
  const destOf = o => base(o.dest);

  const movesInto = new Map();
  list.forEach((o, i) => { if (o.kind === 'move') { const d = destOf(o); (movesInto.get(d) || movesInto.set(d, []).get(d)).push(i); } });
  const into = p => movesInto.get(p) || [];

  // Head-to-head opponent: a non-convoyed move from my destination to my province.
  const opponent = i => {
    const o = list[i];
    if (o.kind !== 'move' || o.viaConvoy) return -1;
    const j = idx.get(destOf(o));
    if (j === undefined) return -1;
    const p = list[j];
    return p.kind === 'move' && !p.viaConvoy && destOf(p) === o.loc ? j : -1;
  };
  const supportsFor = i => {
    const o = list[i];
    const out = [];
    list.forEach((s, k) => {
      if (s.kind !== 'support' || s.target !== o.loc) return;
      if (o.kind === 'move' ? s.targetDest === destOf(o) : s.targetDest === null) out.push(k);
    });
    return out;
  };

  const res = new Array(N).fill(false), state = new Array(N).fill(UNRESOLVED);
  let deps = [];
  // Counts reads of not-yet-final results. A resolution that read any guess-dependent
  // value must not be fixed, even if the guess it used was already on the dependency list.
  let touched = 0;

  function resolve(i) {
    if (state[i] === RESOLVED) return res[i];
    if (state[i] === GUESSING) { if (!deps.includes(i)) deps.push(i); touched++; return res[i]; }
    const old = deps.length, t0 = touched;
    res[i] = false; state[i] = GUESSING;
    const first = adjudicateOne(i);
    if (deps.length === old && touched === t0) {
      if (state[i] !== RESOLVED) { res[i] = first; state[i] = RESOLVED; }
      return first;
    }
    if (deps.length === old || deps[old] !== i) {
      // Depends on a guess made further out: stay guessing.
      if (!deps.includes(i)) deps.push(i);
      res[i] = first; touched++;
      return first;
    }
    for (const k of deps.slice(old)) state[k] = UNRESOLVED;
    deps = deps.slice(0, old);
    res[i] = true; state[i] = GUESSING;
    const second = adjudicateOne(i);
    if (first === second) {
      for (const k of deps.slice(old)) state[k] = UNRESOLVED;
      deps = deps.slice(0, old);
      res[i] = first; state[i] = RESOLVED;
      return first;
    }
    backupRule(old);
    return resolve(i);
  }

  function backupRule(old) {
    const cycle = deps.slice(old);
    deps = deps.slice(0, old);
    const convoys = cycle.filter(k => list[k].kind === 'convoy');
    if (convoys.length) {
      // Szykman: convoys in a paradox fail; the convoyed army stays put.
      for (const k of cycle) state[k] = UNRESOLVED;
      for (const k of convoys) { res[k] = false; state[k] = RESOLVED; }
    } else {
      // Circular movement: all moves in the cycle succeed.
      for (const k of cycle) {
        if (list[k].kind === 'move') { res[k] = true; state[k] = RESOLVED; } else state[k] = UNRESOLVED;
      }
    }
  }

  // Is there a convoy route for the move, using only convoy orders that succeed?
  function pathOk(i) {
    const o = list[i];
    if (!o.viaConvoy) return true;
    const d = destOf(o);
    const fleetsFor = list.map((c, k) => k).filter(k => {
      const c = list[k];
      return c.kind === 'convoy' && c.target === o.loc && c.targetDest === d;
    });
    const fleetAt = new Map(fleetsFor.map(k => [list[k].loc, k]));
    const seen = new Set(), queue = [];
    for (const n of fleetNeighbours(unitAt.get(o.loc).loc).concat(adjCoastSeas(o.loc))) {
      if (fleetAt.has(n) && !seen.has(n)) { seen.add(n); queue.push(n); }
    }
    while (queue.length) {
      const sea = queue.shift();
      if (!resolve(fleetAt.get(sea))) continue;
      const ns = fleetNeighbours(sea);
      if (ns.some(n => base(n) === d)) return true;
      for (const n of ns) if (fleetAt.has(n) && !seen.has(n)) { seen.add(n); queue.push(n); }
    }
    return false;
  }
  // Seas next to a coastal province (via any of its coasts).
  function adjCoastSeas(prov) {
    const ids = [prov, prov + '/nc', prov + '/sc', prov + '/ec'];
    return ids.flatMap(id => fleetNeighbours(id)).filter(isSea);
  }

  const countSupports = (i, excludeCountry) =>
    supportsFor(i).filter(k => resolve(k) && country(k) !== excludeCountry).length;

  function holdStrength(prov) {
    const j = idx.get(prov);
    if (j === undefined) return 0;
    if (list[j].kind === 'move') return resolve(j) ? 0 : 1;
    return 1 + countSupports(j, null);
  }
  function attackStrength(i) {
    if (!pathOk(i)) return 0;
    const d = destOf(list[i]);
    const j = idx.get(d);
    const opp = opponent(i);
    const stays = j !== undefined && (list[j].kind !== 'move' || j === opp || !resolve(j));
    if (stays) {
      if (country(j) === country(i)) return 0;
      return 1 + countSupports(i, country(j));
    }
    return 1 + countSupports(i, null);
  }
  const defendStrength = i => 1 + countSupports(i, null);
  function preventStrength(i) {
    if (!pathOk(i)) return 0;
    const opp = opponent(i);
    if (opp >= 0 && resolve(opp)) return 0;
    return 1 + countSupports(i, null);
  }

  function adjudicateOne(i) {
    const o = list[i];
    if (o.kind === 'hold') return true;
    if (o.kind === 'move') {
      const d = destOf(o);
      const atk = attackStrength(i);
      if (atk === 0) return false;
      const opp = opponent(i);
      if (opp >= 0) { if (atk <= defendStrength(opp)) return false; }
      else if (atk <= holdStrength(d)) return false;
      for (const k of into(d)) if (k !== i && atk <= preventStrength(k)) return false;
      return true;
    }
    if (o.kind === 'convoy') {
      for (const k of into(o.loc)) if (resolve(k)) return false;
      return true;
    }
    // support
    const supportedInto = o.targetDest ?? o.target;
    for (const k of into(o.loc)) {
      if (country(k) === country(i)) continue;
      if (list[k].loc === supportedInto) continue;
      if (pathOk(k)) return false; // cut
    }
    for (const k of into(o.loc)) if (list[k].loc === supportedInto && resolve(k)) return false; // dislodged
    return true;
  }

  for (let i = 0; i < N; i++) resolve(i);

  // ---- build the resulting board ----
  const results = new Map(list.map((o, i) => [o.loc, { order: o, success: res[i] }]));
  const after = [], dislodged = [];
  const movedFrom = new Map(); // destination province -> origin province of the successful mover
  list.forEach((o, i) => { if (o.kind === 'move' && res[i]) movedFrom.set(destOf(o), { from: o.loc, convoy: o.viaConvoy }); });
  list.forEach((o, i) => {
    const u = unitAt.get(o.loc);
    if (o.kind === 'move' && res[i]) after.push({ ...u, loc: o.dest });
    else if (movedFrom.has(o.loc)) dislodged.push({ ...u, attackerFrom: movedFrom.get(o.loc) });
    else after.push({ ...u });
  });
  const occupied = new Set(after.map(u => base(u.loc)));
  const standoff = new Set();
  // A province is contested if a move with a working route bounced there and it stays empty.
  for (const [p, ks] of movesInto) if (!ks.some(k => res[k]) && !occupied.has(p) && ks.some(k => pathOk(k))) standoff.add(p);
  for (const d of dislodged) {
    const ns = d.type === 'A' ? armyNeighbours(d.loc).filter(n => !isSea(n)) : fleetNeighbours(d.loc);
    d.retreats = ns.filter(n => {
      const p = base(n);
      return !occupied.has(p) && !standoff.has(p) && (p !== d.attackerFrom.from || d.attackerFrom.convoy);
    }).map(base).filter((v, k, a) => a.indexOf(v) === k);
  }
  return { results, board: { units: after, dislodged: dislodged.map(({ attackerFrom, ...d }) => ({ ...d, attackerFrom: attackerFrom.from })) } };
}

/** Canonical key for a resulting board: identical keys = identical boards. */
export function boardKey(board) {
  const u = board.units.map(x => `${x.country[0]}${x.type}${x.loc}`).sort();
  const d = board.dislodged.map(x => `${x.country[0]}${x.type}${x.loc}>${x.retreats.join(',')}`).sort();
  return u.join(' ') + (d.length ? ' | ' + d.join(' ') : '');
}
