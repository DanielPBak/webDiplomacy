// Map lookups: territories, adjacency, and name resolution for the Classic map.
import { MAP } from './map-data.js';

export const COUNTRIES = MAP.countries;
export const TERR = Object.fromEntries(MAP.territories.map(t => [t.id, t]));

const armyAdj = {}, fleetAdj = {};
for (const id in TERR) { armyAdj[id] = new Set(); fleetAdj[id] = new Set(); }
for (const b of MAP.armyBorders) { const [x, y] = b.split('|'); armyAdj[x].add(y); armyAdj[y].add(x); }
for (const b of MAP.fleetBorders) { const [x, y] = b.split('|'); fleetAdj[x].add(y); fleetAdj[y].add(x); }

/** Province (base) id of a territory id: 'spa/nc' -> 'spa'. */
export const base = id => (id.includes('/') ? id.split('/')[0] : id);
/** Coast territories of a split-coast province, or [] for normal provinces. */
export const coastsOf = id => MAP.territories.filter(t => t.parent === id).map(t => t.id);
export const isSea = id => TERR[id]?.type === 'sea';
export const isLand = id => TERR[base(id)]?.type === 'land';
export const isCoastal = id => TERR[base(id)]?.type === 'coast';

/** Can a unit of this type standing on `from` move to territory `to` (coast-specific for fleets)? */
export function canMove(type, from, to) {
  if (type === 'A') return armyAdj[base(from)]?.has(base(to)) ?? false;
  return fleetAdj[from]?.has(to) ?? false;
}
/** Fleet destinations matching province `prov` (any coast). */
export function fleetTargets(from, prov) {
  const cands = coastsOf(prov).length ? coastsOf(prov) : [prov];
  return cands.filter(c => fleetAdj[from]?.has(c));
}
/** Could the unit move into province `prov` (any coast)? Used for supports. */
export function canReach(type, from, prov) {
  return type === 'A' ? canMove('A', from, prov) : fleetTargets(from, prov).length > 0;
}
export function fleetNeighbours(id) { return [...(fleetAdj[id] || [])]; }
export function armyNeighbours(id) { return [...(armyAdj[base(id)] || [])]; }

// ---- name resolution ------------------------------------------------------
const NAME = {};
const squash = s => s.toLowerCase().replace(/[^a-z]/g, '');
for (const t of MAP.territories) if (!t.parent) { NAME[t.id] = t.id; NAME[squash(t.name)] = t.id; }
Object.assign(NAME, {
  nor: 'nwy', lvo: 'lvn', lva: 'lvn', lie: 'lvn', gol: 'lyo', gul: 'lyo', nat: 'nao', nrg: 'nwg', nws: 'nwg',
  tyn: 'tys', tyh: 'tys', eme: 'eas', wme: 'wes', hgb: 'hel', hol: 'hol', ech: 'eng', ich: 'eng', mid: 'mao',
  mat: 'mao', tyl: 'tyr', tri: 'tri', bot: 'bot', gob: 'bot', bla: 'bla', bal: 'bal', ska: 'ska', ska2: 'ska',
  skagerrak: 'ska', helgoland: 'hel', stpetersburg: 'stp', petersburg: 'stp', marseille: 'mar',
  english: 'eng', channel: 'eng', midatlantic: 'mao', lyons: 'lyo', lyon: 'lyo', gulfoflyon: 'lyo',
});
const COAST = { nc: 'nc', n: 'nc', north: 'nc', northcoast: 'nc', sc: 'sc', s: 'sc', south: 'sc', southcoast: 'sc',
  ec: 'ec', e: 'ec', east: 'ec', eastcoast: 'ec' };

export const COUNTRY_ALIAS = {};
for (const c of COUNTRIES) { COUNTRY_ALIAS[c.toLowerCase()] = c; COUNTRY_ALIAS[c.slice(0, 3).toLowerCase()] = c; }
Object.assign(COUNTRY_ALIAS, { english: 'England', french: 'France', italian: 'Italy', german: 'Germany',
  austrian: 'Austria', 'austria-hungary': 'Austria', austriahungary: 'Austria', turkish: 'Turkey', russian: 'Russia' });

/** Resolve a coast word ('nc', 'north coast', ...) or null. */
export function coastWord(w) { return COAST[squash(w)] || null; }

/**
 * Resolve a province plus optional coast to a territory id.
 * `coast` may be null. Returns {id} or {error}.
 */
export function resolveTerritory(word, coast) {
  let w = word.toLowerCase();
  let c = coast;
  const m = w.match(/^([a-z .'-]+?)\s*[/(]\s*([a-z ]+)\)?$/);
  if (m) { w = m[1]; c = m[2]; }
  const prov = NAME[squash(w)];
  if (!prov) return { error: `unknown province "${word}"` };
  if (c == null) return { id: prov };
  const cw = coastWord(c);
  if (!cw) return { error: `unknown coast "${c}"` };
  const id = prov + '/' + cw;
  if (TERR[id]) return { id };
  // bul/nc is a common name for Bulgaria's east coast
  if (prov === 'bul' && cw === 'nc') return { id: 'bul/ec' };
  if (!coastsOf(prov).length) return { id: prov }; // coast on a single-coast province: ignore it
  return { error: `${TERR[prov].name} has no ${cw.toUpperCase()}` };
}
const STOP = new Set(['h', 'hold', 'holds', 's', 'support', 'supports', 'c', 'convoy', 'convoys', 'to', 'm', 'move', 'moves', 'via', 'by', 'vc', 'a', 'f']);
/** Try to read the longest province name starting at tokens[i]; returns {id, next} or null. */
export function readProvince(tokens, i) {
  let max = 0;
  while (max < 4 && i + max < tokens.length && /^[a-z']+$/.test(tokens[i + max]) && (max === 0 || !STOP.has(tokens[i + max]))) max++;
  for (let len = max; len >= 1; len--) {
    const words = tokens.slice(i, i + len);
    const r = resolveTerritory(words.join(' '), null);
    if (r.id) {
      let next = i + len;
      // optional trailing coast: "spa nc", "spa north coast", "spa (nc)"
      let coast = null;
      if (tokens[next] && /^[/(]/.test(tokens[next])) { coast = tokens[next].replace(/[/()]/g, ''); next++; }
      else if (tokens[next] && coastsOf(r.id).length && coastWord(tokens[next])) {
        coast = tokens[next]; next++;
        if (tokens[next] && squash(tokens[next]) === 'coast') next++;
      }
      if (coast != null) {
        const rc = resolveTerritory(r.id, coast);
        if (rc.error) return { error: rc.error, next };
        return { id: rc.id, next };
      }
      return { id: r.id, next };
    }
  }
  return null;
}
export const label = id => {
  return id.includes('/') ? base(id)[0].toUpperCase() + base(id).slice(1) + '/' + id.split('/')[1] : id[0].toUpperCase() + id.slice(1);
};
