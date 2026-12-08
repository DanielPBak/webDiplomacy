import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Judgments, eliminate } from '../src/elimination.js';

// Answer every question with a fixed preference order (lower rank = better), per side.
function solve(grid, rankA, rankB, limit = 100) {
  const judg = { A: new Judgments(), B: new Judgments() };
  let asked = 0, r;
  while ((r = eliminate(grid, judg)).question && asked < limit) {
    const q = r.question;
    const rank = q.side === 'A' ? rankA : rankB;
    const v = rank[q.x] === rank[q.y] ? 'neither' : rank[q.x] < rank[q.y] ? 'x' : 'y';
    judg[q.side].set(q.x, q.y, v);
    asked++;
  }
  return { ...r, asked };
}

test('identical boards never dominate, no questions asked', () => {
  const r = eliminate([['b1', 'b2'], ['b1', 'b2']], { A: new Judgments(), B: new Judgments() });
  assert.deepEqual(r.alive, { A: [0, 1], B: [0, 1] });
  assert.equal(r.question.side, 'B'); // A's rows give identical boards; only B has something to ask
});

test('strict domination removes a row once judged', () => {
  const grid = [['w1', 'w2'], ['l1', 'l2']];
  const r = solve(grid, { w1: 0, w2: 0, l1: 1, l2: 1 }, { w1: 0, w2: 0, l1: 0, l2: 0 });
  assert.deepEqual(r.alive.A, [0]);
  assert.equal(r.asked, 3); // two for A, one "neither" for B
});

test('iterated elimination: removing a column enables a row removal', () => {
  // A's row 0 beats row 1 only against column 0. B's column 1 is dominated by column 0.
  const grid = [['a', 'b'], ['c', 'd']];
  const rankA = { a: 0, c: 1, b: 1, d: 0 };   // vs col0 row0 better; vs col1 row1 better
  const rankB = { a: 0, b: 1, c: 0, d: 1 };   // col0 always better for B
  const r = solve(grid, rankA, rankB);
  assert.deepEqual(r.alive, { A: [0], B: [0] });
  assert.equal(r.log.length, 2);
});

test('transitivity answers questions without asking', () => {
  const j = new Judgments();
  j.set('x', 'y', 'x'); j.set('y', 'z', 'x');
  assert.equal(j.compare('x', 'z'), true);
  assert.equal(j.compare('z', 'x'), false);
  assert.match(j.set('z', 'x', 'x'), /contradicts/);
});

test('matching pennies: nothing is dominated', () => {
  const grid = [['h', 't'], ['t2', 'h2']];
  const r = solve(grid, { h: 0, h2: 0, t: 1, t2: 1 }, { h: 1, h2: 1, t: 0, t2: 0 });
  assert.deepEqual(r.alive, { A: [0, 1], B: [0, 1] });
});

test('question count stays within the n^2(n-1) bound', () => {
  const n = 4, grid = [];
  for (let i = 0; i < n; i++) grid.push([...Array(n).keys()].map(j => `b${i}_${j}`));
  const rank = Object.fromEntries(grid.flat().map((k, i) => [k, (i * 7) % 5]));
  const r = solve(grid, rank, rank);
  assert.ok(r.asked <= n * n * (n - 1));
});
