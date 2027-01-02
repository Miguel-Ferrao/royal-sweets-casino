/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maxStake, move, multiplier, prize, randomCell, restoreRound, saveProgress, start, uniform } from './engine.ts';

test('multiplicadores e extremos', () => {
  assert.equal(multiplier(1, 1), 1.02);
  assert.equal(multiplier(6, 1), 1.28);
  assert.equal(multiplier(1, 3), 1.11);
  assert.equal(multiplier(5, 3), 1.97);
  assert.equal(multiplier(1, 24), 24.5);
  assert.equal(multiplier(24, 1), 24.5);
  assert.equal(multiplier(13, 12), 5096294);
});

test('300 passos: RTP teórico de 98%, truncado para baixo a duas casas', () => {
  for (let m = 1; m <= 24; m++) {
    let safe = 1n, total = 1n;
    for (let k = 1; k <= 25 - m; k++) {
      total *= BigInt(26 - k);
      safe *= BigInt(26 - k - m);
      const cents = BigInt(Math.round(multiplier(k, m) * 100));
      assert.equal(cents, 98n * total / safe);
      assert.ok(cents * safe <= 98n * total && (cents + 1n) * safe > 98n * total);
      assert.equal(prize(7, k, m), Number(cents * 7n) / 100);
    }
  }
});

test('Fisher-Yates: 20 000 tabuleiros, sem repetições e distribuição por casa', () => {
  const hits = Array<number>(25).fill(0);
  for (let n = 0; n < 20000; n++) {
    const { mines } = start(2);
    assert.equal(new Set(mines).size, 3);
    for (const i of mines) hits[i]++;
  }
  for (const hit of hits) assert.ok(Math.abs(hit - 2400) < 330);
});

test('sem levantamento antes de acertar, duplicação de casas ou repetição de pagamento', () => {
  const r = start(10, 3, () => 0);
  assert.equal(move(r, 'cashout'), r);
  const first = move(r, 3);
  assert.equal(move(first, 3), first);
  assert.notEqual(randomCell(first), 3);
  const won = move(first, 'cashout');
  assert.equal(won.payout, 11.1);
  assert.equal(move(won, 'cashout'), won);
  assert.equal(move(won, 0), won);
  assert.equal(saveProgress(won), null);
});

test('mina encerra a ronda sem prémio', () => {
  const lost = move(move(start(2, 1, () => 0), 1), 0);
  assert.equal(lost.status, 'lost');
  assert.equal(lost.hit, 0);
  assert.equal(lost.payout, 0);
  assert.equal(move(lost, 'cashout'), lost);
});

test('levantamento automático nos dois extremos', () => {
  for (const count of [1, 24]) {
    let r = start(2, count, () => 0);
    for (let i = count; i < 25; i++) r = move(r, i);
    assert.equal(r.status, 'cleared');
    assert.equal(r.payout, 49);
  }
});

test('validação e recuperação só com informação pública', () => {
  for (const n of [0, -1, 25, 1.5, NaN]) {
    assert.throws(() => start(2, n));
    assert.throws(() => multiplier(n, 3));
    assert.throws(() => multiplier(1, n));
  }
  assert.throws(() => start(maxStake(12) * 2, 12));
  for (let m = 1; m <= 24; m++) {
    const top = prize(maxStake(m), 25 - m, m);
    assert.ok(Number.isFinite(top) && top > 50_000 && maxStake(m) === 50_000, `minas ${m}`);
  }
  assert.throws(() => uniform(0));
  const r = move(start(2, 24, () => 0), 25);
  assert.equal(r.status, 'active');
  const progress = saveProgress(move(start(2, 4, () => 0), 7));
  assert.deepEqual(progress, { bet: 2, count: 4, opened: [7] });
  const resumed = restoreRound(progress);
  assert.ok(resumed && !resumed.mines.includes(7));
  assert.equal(restoreRound({ ...progress, opened: [7, 7] }), null);
  assert.equal(restoreRound({ ...progress, count: 24 }), null);
});
