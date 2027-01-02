import assert from 'node:assert/strict';
import test from 'node:test';
import { EURO_STEPS, fullBetLadder, maxBaseBet, parseBetInput, validateBet } from '../betLadder.ts';
import { maxBetForLevel, xpFromSpinBet, computeLevelFromTotalXp, cumulativeXpForLevel } from '../progression/progressionConfig.ts';
import { formatCoins, formatCompactCoins, formatMissionProgress } from '../formatMoney.ts';
import { multiply, subtract } from '../money.ts';

const steps = [
  0.10, 0.20, 0.40, 0.50, 0.80, 1, 1.50, 2, 3, 4, 5, 7.50, 10,
  15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750,
  1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500,
  10000, 15000, 20000, 25000, 30000, 40000, 50000,
];

test('EURO_STEPS tem exatamente 43 degraus estritamente crescentes', () => {
  assert.equal(EURO_STEPS.length, 43);
  assert.deepEqual([...EURO_STEPS], steps);
  for (let i = 1; i < EURO_STEPS.length; i++) {
    assert.ok(EURO_STEPS[i] > EURO_STEPS[i - 1], `degrau ${i} deve ser maior que anterior`);
  }
});

for (const [level,cap] of [[1,10],[5,20],[10,25],[15,50],[20,100],[30,200],[40,250],[50,500],[75,1000],[100,2500],[125,5000],[150,10000],[200,25000],[250,50000]]) {
  test('escada e XP · nível '+level, () => {
    assert.deepEqual(fullBetLadder(level), steps.filter(n=> n<=cap));
    assert.equal(maxBetForLevel(level),cap);
    if(level>1) assert.ok(maxBetForLevel(level-1)<cap);
    assert.deepEqual(computeLevelFromTotalXp(cumulativeXpForLevel(level)),{level,xp:0});
    for (const stakeMultiplier of [1,1.25,2.67,38.01,80,100,200,400,500,1000,4433]) {
      const balance = multiply(cap,stakeMultiplier);
      const limits = { level, balance, stakeMultiplier };
      assert.equal(maxBaseBet(level,balance,stakeMultiplier),cap);
      assert.ok(validateBet(cap,limits).ok);
      assert.ok(!validateBet(cap,{...limits,balance:subtract(balance,.01)}).ok);
      assert.ok(!validateBet(cap+.01,{...limits,balance:1e10}).ok);
    }
  });
}

test('novos degraus intermédios: apostas base, Buy Bonus e limites por nível', () => {
  const intermediateCases = [
    { value: 1.5, minLevel: 1, blockedLevel: null, display: '€1,50', factors: [1, 1.25, 80, 100, 200, 400] },
    { value: 7.5, minLevel: 1, blockedLevel: null, display: '€7,50', factors: [1, 1.25, 80, 100, 200, 400] },
    { value: 75, minLevel: 20, blockedLevel: 15, display: '€75,00', factors: [1, 80, 100, 200, 400] },
    { value: 750, minLevel: 75, blockedLevel: 50, display: '€750,00', factors: [1, 80, 100, 200, 400] },
    { value: 15_000, minLevel: 200, blockedLevel: 150, display: '€15.000,00', factors: [1, 80, 100, 200, 400] },
    { value: 20_000, minLevel: 200, blockedLevel: 150, display: '€20.000,00', factors: [1, 80, 100, 200, 400] },
    { value: 30_000, minLevel: 250, blockedLevel: 200, display: '€30.000,00', factors: [1, 80, 100, 200, 400] },
    { value: 40_000, minLevel: 250, blockedLevel: 200, display: '€40.000,00', factors: [1, 80, 100, 200, 400] },
  ];

  for (const c of intermediateCases) {
    assert.ok(EURO_STEPS.includes(c.value), `${c.value} deve estar na escada`);
    assert.equal(formatCoins(c.value), c.display);
    assert.equal(parseBetInput(c.display), c.value);
    assert.ok(fullBetLadder(c.minLevel).includes(c.value), `${c.value} deve desbloquear no nível ${c.minLevel}`);

    if (c.blockedLevel !== null) {
      assert.equal(fullBetLadder(c.blockedLevel).includes(c.value), false);
      assert.deepEqual(
        validateBet(c.value, { level: c.blockedLevel, balance: 1e12, stakeMultiplier: 1 }),
        { ok: false, error: 'above_cap' },
      );
    }

    for (const stakeMultiplier of c.factors) {
      const exactCost = multiply(c.value, stakeMultiplier);
      assert.deepEqual(
        validateBet(c.value, { level: c.minLevel, balance: exactCost, stakeMultiplier }),
        { ok: true, value: c.value },
      );
      assert.deepEqual(
        validateBet(c.value, { level: c.minLevel, balance: subtract(exactCost, 0.01), stakeMultiplier }),
        { ok: false, error: 'above_balance' },
      );
    }
  }
});

test('entrada em euros e apresentação PT',()=>{
  for(const [value, display] of [[.1,'€0,10'],[1250,'€1.250,00'],[49999.99,'€49.999,99']]){
    assert.equal(formatCoins(value),display);
    assert.equal(parseBetInput(display),value);
  }
  assert.equal(formatMissionProgress({metric:'spins',progress:2,target:15}), '2 / 15');
  assert.equal(formatMissionProgress({metric:'total_bet',progress:.1,target:400}), '€0,10 / €400,00');
  assert.equal(formatCompactCoins(1250000),'€1,25M');
  assert.equal(formatCompactCoins(1050000000),'€1,05B');
  assert.equal(maxBaseBet(1,3.19),3.19);
  for(const invalid of ['0.009','1,222','5Qa','-1','2..3','1e4']) assert.equal(parseBetInput(invalid),null);
  assert.equal(validateBet(.09,{level:1,balance:20}).error,'below_min');
  assert.ok(validateBet(1.23,{level:1,balance:1.23}).ok);
});

test('XP por euro de custo pago',()=>{
  assert.equal(xpFromSpinBet(.1),.1);
  assert.equal(xpFromSpinBet(5000,{isBonusBuy:true}),2500);
  assert.equal(xpFromSpinBet(1.01,{isBonusBuy:true}),.505);
  assert.equal(xpFromSpinBet(1,{isFreeSpin:true}),0);
});
