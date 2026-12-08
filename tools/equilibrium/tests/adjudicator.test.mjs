import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from './helpers.mjs';

const ok = (r, p) => assert.equal(r.success(p), true, `${p} should succeed`);
const fails = (r, p) => assert.equal(r.success(p), false, `${p} should fail`);
const disl = (r, p) => assert.ok(r.dislodged(p), `${p} should be dislodged`);
const notDisl = (r, p) => assert.ok(!r.dislodged(p), `${p} should not be dislodged`);

test('6.A.5/rejects: move to own province, invalid orders become holds', () => {
  const r = run('Germany: F Kie', 'F Kie - Kie');
  assert.equal(r.errors.length, 1);
  ok(r, 'kie');
});

test('6.A.11 simple bounce', () => {
  const r = run('Austria: A Vie\nItaly: A Ven', 'A Vie - Tyr\nA Ven - Tyr');
  fails(r, 'vie'); fails(r, 'ven');
});

test('6.A.12 bounce of three units', () => {
  const r = run('Austria: A Vie\nGermany: A Mun\nItaly: A Ven', 'A Vie - Tyr\nA Mun - Tyr\nA Ven - Tyr');
  fails(r, 'vie'); fails(r, 'mun'); fails(r, 'ven');
});

test('6.C.1 three army circular movement', () => {
  const r = run('Turkey: F Ank, A Con, A Smy', 'F Ank - Con\nA Con - Smy\nA Smy - Ank');
  ok(r, 'ank'); ok(r, 'con'); ok(r, 'smy');
});

test('6.C.3 disrupted circular movement', () => {
  const r = run('Turkey: F Ank, A Con, A Smy\nRussia: A Bul', 'F Ank - Con\nA Con - Smy\nA Smy - Ank\nA Bul - Con');
  fails(r, 'ank'); fails(r, 'con'); fails(r, 'smy'); fails(r, 'bul');
});

test('6.C.5 circular movement attacked; Bul does not dislodge', () => {
  const r = run('Turkey: F Ank, A Con, A Smy, A Bul', 'F Ank - Con\nA Con - Smy\nA Smy - Ank\nA Bul - Con');
  fails(r, 'ank'); fails(r, 'bul');
});

test('6.D.1 supported hold prevents dislodgement', () => {
  const r = run('Austria: F Adr, A Tri\nItaly: A Ven, A Tyr', 'F Adr S A Tri - Ven\nA Tri - Ven\nA Ven H\nA Tyr S A Ven');
  fails(r, 'tri'); notDisl(r, 'ven');
});

test('6.D.2 a move cuts support on hold', () => {
  const r = run('Austria: F Adr, A Tri, A Vie\nItaly: A Ven, A Tyr', 'F Adr S A Tri - Ven\nA Tri - Ven\nA Vie - Tyr\nA Ven H\nA Tyr S A Ven');
  ok(r, 'tri'); disl(r, 'ven');
});

test('6.D.4 support to hold on unit supporting a hold allowed', () => {
  const r = run('Germany: A Ber, F Kie\nRussia: F Bal, A Pru', 'A Ber S F Kie\nF Kie S A Ber\nF Bal S A Pru - Ber\nA Pru - Ber');
  fails(r, 'pru'); notDisl(r, 'ber');
});

test('6.D.7 support to hold on moving unit not allowed', () => {
  const r = run('Germany: F Bal, F Pru\nRussia: F Lvn, F Bot, A Fin', 'F Bal S F Pru\nF Pru - Lvn\nF Lvn - Bal\nF Bot S F Lvn - Bal\nA Fin - Swe');
  ok(r, 'lvn'); disl(r, 'bal');
});

test('6.D.9 support to move on holding unit not allowed', () => {
  const r = run('Italy: A Ven, A Tyr\nAustria: A Alb, A Tri', 'A Ven - Tri\nA Tyr S A Ven - Tri\nA Alb S A Tri - Ser\nA Tri H');
  ok(r, 'ven'); disl(r, 'tri');
});

test('6.D.10 self dislodgment prohibited', () => {
  const r = run('Germany: A Ber, F Kie, A Mun', 'A Ber H\nF Kie - Ber\nA Mun S F Kie - Ber');
  fails(r, 'kie'); notDisl(r, 'ber');
});

test('6.D.13 supporting a foreign unit to dislodge own unit prohibited', () => {
  const r = run('Austria: F Tri, A Vie\nItaly: A Ven', 'F Tri H\nA Vie S A Ven - Tri\nA Ven - Tri');
  fails(r, 'ven'); notDisl(r, 'tri');
});

test('6.D.15 defender cannot cut support for attack on itself', () => {
  const r = run('Russia: F Con, F Bla\nTurkey: F Ank', 'F Con S F Bla - Ank\nF Bla - Ank\nF Ank - Con');
  ok(r, 'bla'); disl(r, 'ank');
});

test('6.D.21 dislodging does not cancel a support cut', () => {
  const r = run('Austria: F Tri\nItaly: A Ven, A Tyr\nGermany: A Mun\nRussia: A Sil, A Ber',
    'F Tri H\nA Ven - Tri\nA Tyr S A Ven - Tri\nA Mun - Tyr\nA Sil - Mun\nA Ber S A Sil - Mun');
  fails(r, 'ven'); disl(r, 'mun');
});

test('6.E.1 dislodged unit has no effect on attackers area', () => {
  const r = run('Germany: A Ber, F Kie, A Sil\nRussia: A Pru', 'A Ber - Pru\nF Kie - Ber\nA Sil S A Ber - Pru\nA Pru - Ber');
  ok(r, 'ber'); ok(r, 'kie'); disl(r, 'pru');
});

test('6.E.2 no self dislodgement in head to head battle', () => {
  const r = run('Germany: A Ber, F Kie, A Mun', 'A Ber - Kie\nF Kie - Ber\nA Mun S A Ber - Kie');
  fails(r, 'ber'); fails(r, 'kie');
});

test('6.E.4 non-dislodged loser still has effect', () => {
  const r = run('Germany: F Hol, F Hel, F Ska\nFrance: F Nth, F Bel\nEngland: F Edi, F Yor, F Nwg\nAustria: A Kie, A Ruh',
    'F Hol - Nth\nF Hel S F Hol - Nth\nF Ska S F Hol - Nth\nF Nth - Hol\nF Bel S F Nth - Hol\nF Edi S F Nwg - Nth\nF Yor S F Nwg - Nth\nF Nwg - Nth\nA Kie S A Ruh - Hol\nA Ruh - Hol');
  fails(r, 'hol'); fails(r, 'nth'); fails(r, 'nwg'); fails(r, 'ruh');
});

test('6.E.15 the friendly head to head battle', () => {
  const r = run('England: F Hol, A Ruh\nFrance: A Kie, A Mun, A Sil\nGermany: A Ber, A Den, F Hel\nRussia: F Bal, A Pru',
    'F Hol S A Ruh - Kie\nA Ruh - Kie\nA Kie - Ruh\nA Mun S A Kie - Ruh\nA Sil S A Kie - Ruh\nA Ber S A Kie\nA Den S A Kie\nF Hel S A Kie\nF Bal S A Pru - Ber\nA Pru - Ber');
  fails(r, 'ruh'); fails(r, 'kie');
});

test('6.F.1 no convoy in coastal areas', () => {
  const r = run('Turkey: A Gre, F Aeg, F Con, F Bla', 'A Gre - Sev\nF Aeg C A Gre - Sev\nF Con C A Gre - Sev\nF Bla C A Gre - Sev');
  fails(r, 'gre');
});

test('6.F.2 an army being convoyed can bounce as normal', () => {
  const r = run('England: F Eng, A Lon\nFrance: A Par', 'F Eng C A Lon - Bre\nA Lon - Bre\nA Par - Bre');
  fails(r, 'lon'); fails(r, 'par');
});

test('6.F.3 an army being convoyed can receive support', () => {
  const r = run('England: F Eng, A Lon, F Mao\nFrance: A Par', 'F Eng C A Lon - Bre\nA Lon - Bre\nF Mao S A Lon - Bre\nA Par - Bre');
  ok(r, 'lon'); fails(r, 'par');
});

test('6.F.6 dislodged convoy does not cut support', () => {
  const r = run('England: F Nth, A Lon\nGermany: A Hol, A Bel, F Hel, F Ska\nFrance: A Pic, A Bur',
    'F Nth C A Lon - Hol\nA Lon - Hol\nA Hol S A Bel\nA Bel S A Hol\nF Hel S F Ska - Nth\nF Ska - Nth\nA Pic - Bel\nA Bur S A Pic - Bel');
  disl(r, 'nth'); fails(r, 'lon'); fails(r, 'pic'); notDisl(r, 'bel');
});

test('6.F.7 dislodged convoy does not cause contested area', () => {
  const r = run('England: F Nth, A Lon\nGermany: F Hel, F Ska', 'F Nth C A Lon - Hol\nA Lon - Hol\nF Hel S F Ska - Nth\nF Ska - Nth');
  const d = r.dislodged('nth');
  assert.ok(d.retreats.includes('hol'));
});

test('6.F.9 dislodge of multi-route convoy', () => {
  const r = run('England: F Eng, F Nth, A Lon\nFrance: F Bre, F Mao',
    'F Eng C A Lon - Bel\nF Nth C A Lon - Bel\nA Lon - Bel\nF Bre S F Mao - Eng\nF Mao - Eng');
  ok(r, 'lon'); disl(r, 'eng');
});

test('6.F.14 simple convoy paradox (support cut by convoy that is attacked)', () => {
  const r = run('England: F Lon, F Wal\nFrance: A Bre, F Eng', 'F Lon S F Wal - Eng\nF Wal - Eng\nA Bre - Lon\nF Eng C A Bre - Lon');
  ok(r, 'wal'); disl(r, 'eng'); fails(r, 'bre');
});

test('6.F.16 Pandin\'s paradox', () => {
  const r = run('England: F Lon, F Wal\nFrance: A Bre, F Eng\nGermany: F Nth, F Bel',
    'F Lon S F Wal - Eng\nF Wal - Eng\nA Bre - Lon\nF Eng C A Bre - Lon\nF Nth S F Bel - Eng\nF Bel - Eng');
  fails(r, 'wal'); fails(r, 'bel'); notDisl(r, 'eng'); fails(r, 'bre');
});

test('6.G kidnapping: adjacent move goes by land unless via convoy', () => {
  const r = run('England: A Nwy, F Ska\nRussia: A Swe', 'A Nwy - Swe\nF Ska C A Nwy - Swe\nA Swe - Nwy');
  fails(r, 'nwy'); fails(r, 'swe');
  const r2 = run('England: A Nwy, F Ska\nRussia: A Swe', 'A Nwy - Swe via convoy\nF Ska C A Nwy - Swe\nA Swe - Nwy');
  ok(r2, 'nwy'); ok(r2, 'swe');
});

test('coasts: fleet must name coast when ambiguous; army ignores coast', () => {
  const r = run('France: F Mao, A Gas', 'F Mao - Spa\nA Gas - Spa/nc');
  assert.equal(r.errors.length, 1);
  ok(r, 'gas');
  const r2 = run('France: F Mao', 'F Mao - Spa(sc)');
  ok(r2, 'mao'); assert.equal(r2.at('spa').loc, 'spa/sc');
  const r3 = run('France: F Gas', 'F Gas - Spa');
  assert.equal(r3.at('spa').loc, 'spa/nc');
});

test('retreats exclude attacker origin and standoff provinces', () => {
  const r = run('Germany: A Mun, A Ruh\nFrance: A Bur, A Pic\nItaly: A Tyr, A Pie',
    'A Mun - Bur\nA Ruh S A Mun - Bur\nA Pic - Bel\nA Tyr - Boh\nA Pie H');
  disl(r, 'bur');
  const d = r.dislodged('bur');
  assert.ok(!d.retreats.includes('mun'), 'cannot retreat to attacker origin? (Mun is now empty)');
  assert.ok(d.retreats.includes('par'));
  assert.ok(d.retreats.includes('gas'));
});

test('6.C.4 circular movement with attacked convoy', () => {
  const r = run('Austria: A Tri, A Ser\nTurkey: A Bul, F Aeg, F Ion, F Adr\nItaly: F Nap',
    'A Tri - Ser\nA Ser - Bul\nA Bul - Tri\nF Aeg C A Bul - Tri\nF Ion C A Bul - Tri\nF Adr C A Bul - Tri\nF Nap - Ion');
  ok(r, 'tri'); ok(r, 'ser'); ok(r, 'bul'); fails(r, 'nap');
});

test('6.C.6 two armies with two convoys swap', () => {
  const r = run('England: F Nth, A Lon\nFrance: F Eng, A Bel', 'F Nth C A Lon - Bel\nA Lon - Bel\nF Eng C A Bel - Lon\nA Bel - Lon');
  ok(r, 'lon'); ok(r, 'bel');
});

test('6.C.7 disrupted unit swap', () => {
  const r = run('England: F Nth, A Lon\nFrance: F Eng, A Bel, A Bur', 'F Nth C A Lon - Bel\nA Lon - Bel\nF Eng C A Bel - Lon\nA Bel - Lon\nA Bur - Bel');
  fails(r, 'lon'); fails(r, 'bel'); fails(r, 'bur');
});

test('6.F.17 Pandin\'s extended paradox', () => {
  const r = run('England: F Lon, F Wal\nFrance: A Bre, F Eng, F Yor\nGermany: F Nth, F Bel',
    'F Lon S F Wal - Eng\nF Wal - Eng\nA Bre - Lon\nF Eng C A Bre - Lon\nF Yor S A Bre - Lon\nF Nth S F Bel - Eng\nF Bel - Eng');
  fails(r, 'wal'); fails(r, 'bel'); fails(r, 'bre'); notDisl(r, 'eng'); notDisl(r, 'lon');
});

test('6.F.18 betrayal paradox', () => {
  const r = run('England: F Nth, A Lon, F Eng\nFrance: F Bel\nGermany: F Hel, F Ska',
    'F Nth C A Lon - Bel\nA Lon - Bel\nF Eng S A Lon - Bel\nF Bel S F Nth\nF Hel S F Ska - Nth\nF Ska - Nth');
  fails(r, 'lon'); fails(r, 'ska'); notDisl(r, 'nth'); notDisl(r, 'bel');
});

test('6.F.24 second order paradox with no resolution', () => {
  const r = run('England: F Edi, F Lon, F Iri, F Mao\nFrance: A Bre, F Eng, F Bel\nRussia: A Nwy, F Nth',
    'F Edi - Nth\nF Lon S F Edi - Nth\nF Iri - Eng\nF Mao S F Iri - Eng\nA Bre - Lon\nF Eng C A Bre - Lon\nF Bel S F Eng\nA Nwy - Bel\nF Nth C A Nwy - Bel');
  ok(r, 'edi'); disl(r, 'nth'); fails(r, 'iri'); notDisl(r, 'eng'); fails(r, 'bre'); fails(r, 'nwy');
});

test('6.F.19 multi-route convoy disruption paradox', () => {
  const r = run('France: A Tun, F Tys, F Ion\nItaly: F Nap, F Rom',
    'A Tun - Nap\nF Tys C A Tun - Nap\nF Ion C A Tun - Nap\nF Nap S F Rom - Tys\nF Rom - Tys');
  fails(r, 'tun'); fails(r, 'rom'); notDisl(r, 'tys'); notDisl(r, 'nap');
});

test('6.D.33 unwanted support allowed', () => {
  const r = run('Austria: A Ser, A Vie\nRussia: A Gal\nTurkey: A Bul', 'A Ser - Bud\nA Vie - Bud\nA Gal S A Ser - Bud\nA Bul - Ser');
  ok(r, 'ser'); fails(r, 'vie'); ok(r, 'bul');
});
