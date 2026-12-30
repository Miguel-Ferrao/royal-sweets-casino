import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SAFE_COIN_LIMIT,
  buildBetLadder,
  dynamicBetSteps,
  fullBetLadder,
  highestAffordableIndex,
  parseBetInput,
  safeMaxBet,
  validateBet,
} from '../betLadder.ts';
import { roundCoinAmount } from '../roundCoins.ts';
import { formatCompactCoins } from '../formatMoney.ts';
// Copy of GLOBAL_BET_STEPS (game.ts imports image assets, so it cannot load under plain node).
const GLOBAL_BET_STEPS = [
  2, 5, 10, 20, 40, 60, 100, 200, 500, 1_000, 2_500, 5_000, 7_500, 10_000, 15_000, 25_000, 50_000,
  100_000, 250_000, 500_000, 1_000_000, 2_500_000, 5_000_000, 10_000_000, 15_000_000, 25_000_000,
  50_000_000, 75_000_000, 100_000_000, 150_000_000, 250_000_000, 500_000_000, 750_000_000,
  1_000_000_000, 1_500_000_000, 2_500_000_000,
];

test('teto técnico: prémio máximo exato ao cêntimo, abaixo de MAX_SAFE_INTEGER', () => {
  // Global 9Qa cap: below MAX_SAFE_INTEGER (~9.007Qa) and inside DECIMAL(18,2) (~9.999Qa).
  assert.equal(SAFE_COIN_LIMIT, 9_000_000_000_000_000);
  assert.ok(SAFE_COIN_LIMIT < Number.MAX_SAFE_INTEGER);
  assert.ok(SAFE_COIN_LIMIT < 1e16);
  for (const maxWin of [2000, 5000, 10_000, 12_500, 15_000, 25_000, 40_000, 5_096_294]) {
    const cap = safeMaxBet(maxWin);
    assert.ok(Number.isSafeInteger(cap * maxWin), `${maxWin}`);
    assert.ok(cap * maxWin <= SAFE_COIN_LIMIT, `${maxWin}`);
    assert.ok((cap + 1) * maxWin > SAFE_COIN_LIMIT, `${maxWin}`);
  }
  assert.equal(safeMaxBet(40_000), 225_000_000_000);
  assert.equal(safeMaxBet(25_000), 360_000_000_000);
  assert.equal(safeMaxBet(10_000), 900_000_000_000);
  assert.equal(safeMaxBet(2_000), 4_500_000_000_000);
  const top = (m) => fullBetLadder(GLOBAL_BET_STEPS, m, 2).at(-1);
  assert.equal(top(40_000), 200e9);
  assert.equal(top(25_000), 200e9);
  assert.equal(top(10_000), 500e9);
  assert.equal(top(2_000), 2e12);
  assert.equal(validateBet(225e9, { balance: 18.93e12, maxWinMultiplier: 40_000 }).ok, true);
  assert.equal(validateBet(360e9, { balance: 18.93e12, maxWinMultiplier: 25_000 }).ok, true);
  assert.equal(validateBet(360e9 + 1, { balance: 18.93e12, maxWinMultiplier: 25_000 }).ok, false);
});

test('arredondamento: cêntimos abaixo de 1M, moeda inteira a partir de 1M', () => {
  assert.equal(roundCoinAmount(12.345), 12.35);
  assert.equal(roundCoinAmount(999_999.994), 999_999.99);
  assert.equal(roundCoinAmount(1_000_000.4), 1_000_000);
  assert.equal(roundCoinAmount(1_234_567_890_123.6), 1_234_567_890_124);
  assert.ok(Number.isSafeInteger(roundCoinAmount(8.5e15 + 0.6)));
  assert.equal(roundCoinAmount(-2_500_000.6), -2_500_001);
  assert.equal(safeMaxBet(0), SAFE_COIN_LIMIT);
  assert.equal(safeMaxBet(Number.NaN), SAFE_COIN_LIMIT);
});

test('degraus dinâmicos no padrão 1-2-5 × 10^n', () => {
  assert.deepEqual(dynamicBetSteps(2_500_000_000, 200_000_000_000), [
    5e9, 1e10, 2e10, 5e10, 1e11, 2e11,
  ]);
  assert.deepEqual(dynamicBetSteps(10, 10), []);
  assert.deepEqual(dynamicBetSteps(0, 7), [1, 2, 5]);
  assert.deepEqual(dynamicBetSteps(Number.NaN, 1e9), []);
});

test('escada: degraus clássicos intactos + dinâmicos até ao saldo e ao teto', () => {
  const ladder = buildBetLadder({ baseSteps: GLOBAL_BET_STEPS, balance: 18.93e12, maxWinMultiplier: 2000, minBet: 2 });
  assert.deepEqual(ladder.slice(0, GLOBAL_BET_STEPS.length), GLOBAL_BET_STEPS);
  // Sticky Diamonds (2000×): teto 4,5T -> último degrau limpo 2T.
  assert.deepEqual(ladder.slice(GLOBAL_BET_STEPS.length), [5e9, 1e10, 2e10, 5e10, 1e11, 2e11, 5e11, 1e12, 2e12]);
  // Saldo baixo: sem degraus dinâmicos, clássicos mantidos.
  const small = buildBetLadder({ baseSteps: GLOBAL_BET_STEPS, balance: 1000, maxWinMultiplier: 10_000, minBet: 2 });
  assert.deepEqual(small, GLOBAL_BET_STEPS);
  // Ante/hunt: o saldo cobre bet × multiplicador.
  const ante = buildBetLadder({ baseSteps: [2, 5], balance: 1.2e10, maxWinMultiplier: 1, stakeMultiplier: 1.25 });
  assert.deepEqual(ante, [2, 5, 10, 20, 50, 1e2, 2e2, 5e2, 1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8, 1e9, 2e9, 5e9]);
  // Aposta manual entra ordenada e única.
  const custom = buildBetLadder({ baseSteps: [2, 5, 10], balance: 100, maxWinMultiplier: 10, customBet: 7.5 });
  assert.deepEqual(custom.slice(0, 4), [2, 5, 7.5, 10]);
  // Manual acima do teto é ignorada.
  assert.ok(!fullBetLadder([2], 10_000, 2, 1e13).includes(1e13));
  // Índices estáveis: a escada completa não depende do saldo.
  assert.deepEqual(fullBetLadder(GLOBAL_BET_STEPS, 10_000, 2).at(-1), 5e11);
});

test('MAX e clamping ao saldo', () => {
  const ladder = fullBetLadder(GLOBAL_BET_STEPS, 2000, 2);
  assert.equal(ladder[highestAffordableIndex(ladder, 18.93e12)], 2e12);
  assert.equal(ladder[highestAffordableIndex(ladder, 7e9)], 5e9);
  assert.equal(ladder[highestAffordableIndex(ladder, 1_999)], 1_000);
  assert.equal(highestAffordableIndex(ladder, 1), 0);
  assert.equal(ladder[highestAffordableIndex(ladder, 125, 1.25)], 100);
});

test('parser de sufixos k/m/b/t/qa', () => {
  assert.equal(parseBetInput('50B'), 50e9);
  assert.equal(parseBetInput('2.5T'), 2.5e12);
  assert.equal(parseBetInput('2,5 t'), 2.5e12);
  assert.equal(parseBetInput('750k'), 750_000);
  assert.equal(parseBetInput('1m'), 1e6);
  assert.equal(parseBetInput('1qa'), 1e15);
  assert.equal(parseBetInput('1.500'), 1500);
  assert.equal(parseBetInput('1.000.000'), 1e6);
  assert.equal(parseBetInput('1,000,000'), 1e6);
  assert.equal(parseBetInput('1.234,56'), 1234.56);
  assert.equal(parseBetInput('12.5'), 12.5);
  assert.equal(parseBetInput(' 20 '), 20);
  for (const bad of ['', '0', '-5', 'abc', '5x', '1e5', 'Infinity', 'NaN', '..5k']) {
    assert.equal(parseBetInput(bad), null, bad);
  }
});

test('validação: > 0, <= saldo, <= teto técnico', () => {
  const limits = { balance: 18.93e12, maxWinMultiplier: 2000, minBet: 2 };
  assert.deepEqual(validateBet(10e9, limits), { ok: true, value: 10e9 });
  assert.deepEqual(validateBet(500e9, limits), { ok: true, value: 500e9 });
  assert.deepEqual(validateBet(5e12, limits), { ok: false, error: 'above_cap' });
  assert.deepEqual(validateBet(1e12, { ...limits, maxWinMultiplier: 10_000 }), { ok: false, error: 'above_cap' });
  assert.deepEqual(validateBet(1, limits), { ok: false, error: 'below_min' });
  assert.deepEqual(validateBet(null, limits), { ok: false, error: 'invalid' });
  assert.deepEqual(validateBet(Number.POSITIVE_INFINITY, limits), { ok: false, error: 'invalid' });
  assert.deepEqual(validateBet(40e9, { ...limits, balance: 30e9 }), { ok: false, error: 'above_balance' });
  assert.deepEqual(validateBet(8e9, { ...limits, balance: 9e9, stakeMultiplier: 1.25 }), { ok: false, error: 'above_balance' });
});

test('formatação compacta até Qa/Qi e além', () => {
  assert.equal(formatCompactCoins(18.93e12), '18,93T');
  assert.equal(formatCompactCoins(500e9), '500B');
  assert.equal(formatCompactCoins(2.5e15), '2,5Qa');
  assert.equal(formatCompactCoins(7.25e18), '7,25Qi');
  assert.equal(formatCompactCoins(3e21), '3Sx');
  assert.equal(formatCompactCoins(Number.MAX_SAFE_INTEGER), '9,01Qa');
  assert.equal(formatCompactCoins(Number.NaN), '0');
  assert.ok(formatCompactCoins(1e40).length <= 12);
});
