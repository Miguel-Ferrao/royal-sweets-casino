/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAP, MAX_BET, MAX_SKIPS, move, option, prize, rank, restoreRound, saveProgress, start, suit } from './engine.ts';

test('52 cartas, todas as 26 opções e todos os resultados possíveis', () => {
  const cards = Array.from({ length: 52 }, (_, i) => i);
  assert.equal(new Set(cards.map(id => rank(id) + ':' + suit(id))).size, 52);
  for (let r = 1; r <= 13; r++) {
    for (const direction of ['up', 'down'] as const) {
      const up = direction === 'up';
      const choice = option(r, direction);
      const labels = r === 1 ? ['Maior', 'Igual'] : r === 13 ? ['Igual', 'Menor'] : ['Maior ou Igual', 'Menor ou Igual'];
      assert.equal(choice.label, labels[up ? 0 : 1]);
      const round = start(100, r - 1);
      let wins = 0;
      for (const id of cards) {
        const value = rank(id);
        const hit = r === 1 ? (up ? value > 1 : value === 1)
          : r === 13 ? (up ? value === 13 : value < 13) : up ? value >= r : value <= r;
        const next = move(round, direction, () => id);
        assert.equal(next.status, hit ? 'active' : 'lost');
        if (hit) wins++;
      }
      assert.ok(wins > 0 && wins < 52);
      assert.equal(wins / 52, choice.probability);
      assert.ok(Math.abs(choice.probability * choice.multiplier - .98) < 1e-14);
    }
  }
});

test('reposição, empate inclusivo, fração exata e arredondamento só no final', () => {
  const initial = start(100, 6);
  assert.equal(initial.multiplier, 1);
  assert.equal(move(initial, 'cashout'), initial);
  const first = move(initial, 'up', () => 6);
  const second = move(first, 'down', () => 6);
  const third = move(second, 'up', () => 12);
  assert.ok(Math.abs(third.multiplier - 1.82 ** 3) < 1e-12);
  assert.equal(prize(third), 602.86);
  const paid = move(third, 'cashout');
  assert.equal(paid.status, 'paid');
  assert.equal(paid.payout, 602.86);
  assert.equal(move(paid, 'cashout'), paid);
  const lost = move(third, 'up', () => 0);
  assert.equal(lost.status, 'lost');
  assert.equal(prize(lost), 0);
  assert.equal(move(lost, 'cashout'), lost);
  assert.equal(prize(move(move(start(100, 0), 'up', () => 12), 'down', () => 0)), 112.71);
});

test('Monte Carlo: 500 000 rondas, RTP por decisão e por estratégia', () => {
  let seed = 0xfeeaa0;
  function random() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 2 ** 32;
  }
  const draw = () => Math.floor(random() * 52);
  const strategies = [
    { name: '1 passo', target: .98, rounds: 0, returned: 0 },
    { name: '3 passos', target: .98 ** 3, rounds: 0, returned: 0 },
    { name: 'aleatória', target: (.98 + .98 ** 2 + .98 ** 3) / 3, rounds: 0, returned: 0 },
  ];
  let decisions = 0, singleReturns = 0;
  const bet = 1_000_000;
  for (let i = 0; i < 500_000; i++) {
    const strategy = strategies[i % 3];
    const length = i % 3 === 2 ? 1 + Math.floor(random() * 3) : i % 3 === 0 ? 1 : 3;
    let round = start(bet, draw());
    for (let k = 0; k < length && round.status === 'active'; k++) {
      const up = i % 3 === 2 ? random() < .5 : rank(round.card) <= 7;
      const before = round.multiplier;
      round = move(round, up ? 'up' : 'down', draw);
      // Each of the first 500k guesses risks one unit, independently of the run-up.
      if (decisions++ < 500_000) singleReturns += round.multiplier / before;
    }
    strategy.rounds++;
    strategy.returned += move(round, 'cashout').payout / bet;
  }
  const rtp = singleReturns / 500_000;
  console.log('RTP por decisão:', rtp, ' · decisões nas 500 000 rondas:', decisions);
  assert.ok(Math.abs(rtp - .98) <= .004);
  for (const s of strategies) {
    console.log(s.name, s.rounds, s.returned / s.rounds, 'teórico:', s.target);
    assert.ok(Math.abs(s.returned / s.rounds - s.target) < (s === strategies[2] ? .04 : .012));
  }
});

test('20 saltos por aposta, incluindo após retoma; sem consumo de aleatoriedade no limite', () => {
  let current = move(start(20, 0), 'down', () => 13);
  for (let i = 0; i < MAX_SKIPS; i++) current = move(current, 'skip', () => i);
  assert.equal(current.skips, 20);
  assert.equal(current.hits, 1);
  assert.equal(current.multiplier, 12.74);
  assert.equal(move(current, 'skip', () => assert.fail()), current);
  const saved = JSON.parse(JSON.stringify(saveProgress(current)));
  assert.deepEqual(restoreRound(20, saved), current);
  saved.steps.push(['skip', 1]);
  assert.equal(restoreRound(20, saved), null);
  for (const step of [['up', 0], ['up', 52], ['skip', -1], ['down', 1], ['x', 1]]) {
    assert.equal(restoreRound(20, { initial: 0, steps: [step] }), null);
  }
  assert.throws(() => start(MAX_BET + 1, 0));
  assert.throws(() => start(2, 52));
});

test('teto seguro em caminhos curtos e longos, sem pagamento adicional', () => {
  for (const fast of [true, false]) {
    let round = start(MAX_BET, 0);
    while (round.status === 'active' && round.hits < 200) {
      round = fast ? move(round, 'down', () => 0)
        : round.card === 0 ? move(round, 'up', () => 12) : move(round, 'down', () => 0);
    }
    assert.equal(round.hits, fast ? 4 : 154);
    assert.equal(round.status, 'capped');
    assert.equal(round.multiplier, CAP);
    assert.equal(round.payout, 25_000_000_000_000);
    assert.ok(Number.isSafeInteger(round.payout * 100));
    assert.equal(move(round, 'cashout'), round);
    assert.equal(restoreRound(MAX_BET, saveProgress(round)), null);
  }
});
