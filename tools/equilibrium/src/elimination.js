// Iterated elimination of strictly dominated order sets, driven only by the user's
// pairwise judgments of boards. The tool never decides which board is better.
//
// Order set s strictly dominates s' (same side) when, against every remaining
// opposing order set t, the board from (s, t) is strictly better for that side
// than the board from (s', t). Identical boards are never strictly better.

/** Judgments for one side: "x better than y" edges plus "neither" pairs. */
export class Judgments {
  constructor(entries = []) {
    this.better = new Map();   // x -> Set(y): x is strictly better than y
    this.neither = new Set();  // pair keys judged neither better
    for (const [x, y, v] of entries) this.set(x, y, v);
  }
  static pair(x, y) { return x < y ? x + '\u0000' + y : y + '\u0000' + x; }
  /** Is there a chain x > ... > y? */
  reaches(x, y) {
    const seen = new Set([x]), stack = [x];
    while (stack.length) {
      for (const n of this.better.get(stack.pop()) || []) {
        if (n === y) return true;
        if (!seen.has(n)) { seen.add(n); stack.push(n); }
      }
    }
    return false;
  }
  /** true / false / null (not known yet): is board x strictly better than board y? */
  compare(x, y) {
    if (x === y) return false;
    if (this.reaches(x, y)) return true;
    if (this.reaches(y, x)) return false;
    if (this.neither.has(Judgments.pair(x, y))) return false;
    return null;
  }
  /** Record a verdict on boards x and y: 'x' (x better), 'y' (y better) or 'neither'. Returns an error string or null. */
  set(x, y, verdict) {
    this.clear(x, y);
    if (verdict === 'neither') { this.neither.add(Judgments.pair(x, y)); return null; }
    const [hi, lo] = verdict === 'x' ? [x, y] : [y, x];
    if (this.reaches(lo, hi)) return 'That contradicts earlier answers (it would make a board better than itself).';
    if (!this.better.has(hi)) this.better.set(hi, new Set());
    this.better.get(hi).add(lo);
    return null;
  }
  clear(x, y) {
    this.better.get(x)?.delete(y);
    this.better.get(y)?.delete(x);
    this.neither.delete(Judgments.pair(x, y));
  }
  /** Stated answers (not inferred ones), as [x, y, 'x'|'neither'] entries. */
  entries() {
    const out = [];
    for (const [x, ys] of this.better) for (const y of ys) out.push([x, y, 'x']);
    for (const p of this.neither) { const [x, y] = p.split('\u0000'); out.push([x, y, 'neither']); }
    return out;
  }
}

/**
 * Run elimination as far as current judgments allow.
 * @param grid  grid[i][j] = board key when side A plays set i and side B plays set j
 * @param judg  {A: Judgments, B: Judgments}
 * @returns {alive: {A: [i], B: [j]}, log: [...], question: {...}|null, maxQuestions: n}
 */
export function eliminate(grid, judg) {
  const nA = grid.length, nB = nA ? grid[0].length : 0;
  const alive = { A: [...Array(nA).keys()], B: [...Array(nB).keys()] };
  const board = (side, mine, theirs) => (side === 'A' ? grid[mine][theirs] : grid[theirs][mine]);
  const other = s => (s === 'A' ? 'B' : 'A');
  const log = [];
  let step = 0;

  // Status of "s dominates s2" for a side: 'yes' | 'no' | unknown cells.
  function status(side, s, s2) {
    const unknown = [];
    for (const t of alive[other(side)]) {
      const c = judg[side].compare(board(side, s, t), board(side, s2, t));
      if (c === false) return { result: 'no' };
      if (c === null) unknown.push(t);
    }
    return unknown.length ? { result: 'unknown', unknown } : { result: 'yes' };
  }

  for (let changed = true; changed;) {
    changed = false;
    for (const side of ['A', 'B']) {
      const removed = [];
      for (const s2 of alive[side]) {
        for (const s of alive[side]) {
          if (s === s2) continue;
          if (status(side, s, s2).result === 'yes') {
            removed.push({ side, set: s2, by: s, against: [...alive[other(side)]] });
            break;
          }
        }
      }
      if (removed.length) {
        step++;
        for (const r of removed) log.push({ ...r, step });
        alive[side] = alive[side].filter(x => !removed.some(r => r.set === x));
        changed = true;
      }
    }
  }

  // Questions that could still lead to an elimination: pairs with no "no" yet.
  let best = null;
  const open = { A: new Set(), B: new Set() };
  for (const side of ['A', 'B']) {
    for (const s of alive[side]) for (const s2 of alive[side]) {
      if (s === s2) continue;
      const st = status(side, s, s2);
      if (st.result !== 'unknown') continue;
      for (const t of st.unknown) open[side].add(Judgments.pair(board(side, s, t), board(side, s2, t)));
      if (!best || st.unknown.length < best.remaining) {
        const t = st.unknown[0];
        best = { side, better: s, worse: s2, against: t, x: board(side, s, t), y: board(side, s2, t), remaining: st.unknown.length };
      }
    }
  }
  return { alive, log, question: best, maxQuestions: open.A.size + open.B.size };
}
