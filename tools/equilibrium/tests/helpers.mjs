import { parsePosition, parseOrderSet } from '../src/orders.js';
import { adjudicate } from '../src/adjudicator.js';
import { base, COUNTRIES } from '../src/map.js';

/** Run a phase from text. Returns {success(loc), dislodged(loc), at(loc), errors}. */
export function run(position, orders) {
  const pos = parsePosition(position);
  if (pos.errors.length) throw new Error(pos.errors.join('\n'));
  const board = new Map(pos.units.map(u => [base(u.loc), u]));
  const os = parseOrderSet(orders, board, COUNTRIES);
  const r = adjudicate(pos.units, os.orders);
  return {
    errors: os.errors,
    result: r,
    success: p => r.results.get(p).success,
    dislodged: p => r.board.dislodged.find(d => base(d.loc) === p),
    at: p => r.board.units.find(u => base(u.loc) === p),
  };
}
