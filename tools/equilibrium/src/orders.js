// Parsing positions and orders from text, and validating orders against the map.
import { TERR, base, coastsOf, isSea, isCoastal, canMove, fleetTargets, canReach,
  readProvince, COUNTRY_ALIAS, label } from './map.js';

function tokenize(text) {
  return text.toLowerCase()
    .replace(/mid-atlantic/g, 'midatlantic')
    .replace(/[–—→]|->|=>/g, ' - ')
    .replace(/\s*[/(]\s*([a-z]+)\s*\)?/g, ' /$1')
    .replace(/-/g, ' - ')
    .replace(/[.,;:]/g, ' ')
    .split(/\s+/).filter(Boolean);
}
const TYPE = { a: 'A', army: 'A', f: 'F', fleet: 'F' };

/**
 * Parse a position: one country per line, e.g. "England: F Lon, F Edi, A Lvp".
 * Returns {units: [{country, type, loc}], errors: [string]}.
 */
export function parsePosition(text) {
  const units = [], errors = [];
  const seen = new Map();
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:?\s*(.*)$/);
    const country = m && COUNTRY_ALIAS[m[1].toLowerCase()];
    if (!country) { errors.push(`"${line}": start the line with a country name`); continue; }
    for (const part of m[2].split(/[,;]/)) {
      const toks = tokenize(part);
      if (!toks.length) continue;
      const type = TYPE[toks[0]];
      if (!type) { errors.push(`"${part.trim()}": start each unit with A or F`); continue; }
      const p = readProvince(toks, 1);
      if (!p || p.error) { errors.push(`"${part.trim()}": ${p?.error || 'unknown province'}`); continue; }
      let loc = p.id;
      if (type === 'A') loc = base(loc);
      if (type === 'A' && isSea(loc)) { errors.push(`"${part.trim()}": an army can't be at sea`); continue; }
      if (type === 'F' && TERR[loc].type === 'land') { errors.push(`"${part.trim()}": a fleet can't be inland`); continue; }
      if (type === 'F' && coastsOf(loc).length) { errors.push(`"${part.trim()}": say which coast, e.g. ${label(loc)}/nc`); continue; }
      if (seen.has(base(loc))) { errors.push(`"${part.trim()}": ${label(base(loc))} already holds a unit`); continue; }
      const u = { country, type, loc };
      seen.set(base(loc), u);
      units.push(u);
    }
  }
  return { units, errors };
}

/** Parse one order line into a raw order (not yet checked against the board). */
export function parseOrder(line) {
  const t = tokenize(line);
  let i = 0;
  const err = msg => ({ error: msg });
  const readUnit = () => {
    let type = null;
    if (TYPE[t[i]]) { type = TYPE[t[i]]; i++; }
    const p = readProvince(t, i);
    if (!p) return { error: `expected a province at "${t[i] ?? 'end'}"` };
    if (p.error) return { error: p.error };
    i = p.next;
    return { type, loc: p.id };
  };
  const readDest = () => {
    const p = readProvince(t, i);
    if (!p) return { error: `expected a province at "${t[i] ?? 'end'}"` };
    if (p.error) return { error: p.error };
    i = p.next;
    return { loc: p.id };
  };
  const u = readUnit();
  if (u.error) return err(u.error);
  const verb = t[i++];
  if (verb === undefined || ['h', 'hold', 'holds', 'stand', 'stands'].includes(verb)) return { kind: 'hold', unit: u };
  if (['-', 'to', 'm', 'move', 'moves'].includes(verb)) {
    const d = readDest();
    if (d.error) return err(d.error);
    const rest = t.slice(i).join(' ');
    const viaConvoy = /^(via|by)?\s*(convoy|c)$|^vc$|^via$/.test(rest);
    if (rest && !viaConvoy) return err(`unexpected "${rest}"`);
    return { kind: 'move', unit: u, dest: d.loc, viaConvoy };
  }
  if (['s', 'support', 'supports'].includes(verb)) {
    const tu = readUnit();
    if (tu.error) return err(tu.error);
    const v2 = t[i++];
    if (v2 === undefined || ['h', 'hold', 'holds'].includes(v2)) return { kind: 'support', unit: u, target: tu, targetDest: null };
    if (['-', 'to', 'm'].includes(v2)) {
      const d = readDest();
      if (d.error) return err(d.error);
      if (i < t.length) return err(`unexpected "${t.slice(i).join(' ')}"`);
      return { kind: 'support', unit: u, target: tu, targetDest: d.loc };
    }
    return err(`unexpected "${v2}"`);
  }
  if (['c', 'convoy', 'convoys'].includes(verb)) {
    const tu = readUnit();
    if (tu.error) return err(tu.error);
    if (!['-', 'to', 'm'].includes(t[i++])) return err('a convoy needs "- destination"');
    const d = readDest();
    if (d.error) return err(d.error);
    return { kind: 'convoy', unit: u, target: tu, targetDest: d.loc };
  }
  return err(`unknown order word "${verb}"`);
}

/**
 * Check a raw order against the board. `board` maps province -> unit.
 * Returns a normalized order {kind, loc (province of the ordering unit), ...} or {error}.
 */
export function validateOrder(raw, board) {
  const prov = base(raw.unit.loc);
  const unit = board.get(prov);
  if (!unit) return { error: `no unit in ${label(prov)}` };
  if (raw.unit.type && raw.unit.type !== unit.type) return { error: `the unit in ${label(prov)} is ${unit.type === 'A' ? 'an army' : 'a fleet'}` };
  const o = { kind: raw.kind, loc: prov };
  if (raw.kind === 'hold') return o;
  if (raw.kind === 'move') {
    const dprov = base(raw.dest);
    if (dprov === prov) return { error: 'a unit cannot move to its own province' };
    if (unit.type === 'A') {
      const land = canMove('A', unit.loc, dprov);
      if (land && !raw.viaConvoy) return { ...o, dest: dprov, viaConvoy: false };
      if (isCoastal(prov) && isCoastal(dprov)) return { ...o, dest: dprov, viaConvoy: true };
      return { error: `${label(prov)} is not next to ${label(dprov)}` };
    }
    if (raw.viaConvoy) return { error: 'only armies can be convoyed' };
    if (raw.dest.includes('/')) {
      if (canMove('F', unit.loc, raw.dest)) return { ...o, dest: raw.dest };
      return { error: `a fleet in ${label(unit.loc)} cannot reach ${label(raw.dest)}` };
    }
    const targets = fleetTargets(unit.loc, dprov);
    if (targets.length === 1) return { ...o, dest: targets[0] };
    if (targets.length > 1) return { error: `say which coast of ${label(dprov)}` };
    return { error: `a fleet in ${label(unit.loc)} cannot reach ${label(dprov)}` };
  }
  const tprov = base(raw.target.loc);
  const tunit = board.get(tprov);
  if (!tunit) return { error: `no unit in ${label(tprov)} to ${raw.kind}` };
  if (raw.target.type && raw.target.type !== tunit.type) return { error: `the unit in ${label(tprov)} is ${tunit.type === 'A' ? 'an army' : 'a fleet'}` };
  if (raw.kind === 'support') {
    const into = raw.targetDest ? base(raw.targetDest) : tprov;
    if (into === prov) return { error: 'a unit cannot support a move into its own province' };
    if (!canReach(unit.type, unit.loc, into)) return { error: `${label(prov)} cannot support into ${label(into)}` };
    return { ...o, target: tprov, targetDest: raw.targetDest ? into : null };
  }
  // convoy
  if (unit.type !== 'F' || !isSea(prov)) return { error: 'only fleets at sea can convoy' };
  if (tunit.type !== 'A') return { error: 'only armies can be convoyed' };
  const dprov = base(raw.targetDest);
  if (!isCoastal(tprov) || !isCoastal(dprov)) return { error: 'convoys go between coastal provinces' };
  return { ...o, target: tprov, targetDest: dprov };
}

/** Describe a normalized order in standard notation. */
export function describeOrder(o, board) {
  const u = board.get(o.loc);
  const us = `${u.type} ${label(u.loc)}`;
  const tu = o.target && board.get(o.target);
  const ts = tu ? `${tu.type} ${label(tu.loc)}` : '';
  switch (o.kind) {
    case 'hold': return `${us} H`;
    case 'move': return `${us} - ${label(o.dest)}${o.viaConvoy ? ' via convoy' : ''}`;
    case 'support': return o.targetDest ? `${us} S ${ts} - ${label(o.targetDest)}` : `${us} S ${ts}`;
    case 'convoy': return `${us} C ${ts} - ${label(o.targetDest)}`;
  }
}

/**
 * Parse an order set (one order per line) for the units of `countries`.
 * Units of those countries without an order hold.
 * Returns {orders: Map(province -> order), errors: [string]}.
 */
export function parseOrderSet(text, board, countries) {
  const orders = new Map(), errors = [];
  for (const raw of text.split(/\n|;/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const p = parseOrder(line);
    if (p.error) { errors.push(`"${line}": ${p.error}`); continue; }
    const v = validateOrder(p, board);
    if (v.error) { errors.push(`"${line}": ${v.error} (unit holds)`); continue; }
    const u = board.get(v.loc);
    if (!countries.includes(u.country)) { errors.push(`"${line}": that unit is ${u.country}'s, not this side's (ignored)`); continue; }
    if (orders.has(v.loc)) errors.push(`"${line}": second order for ${label(v.loc)} replaces the first`);
    orders.set(v.loc, v);
  }
  for (const [prov, u] of board) if (countries.includes(u.country) && !orders.has(prov)) orders.set(prov, { kind: 'hold', loc: prov });
  return { orders, errors };
}
