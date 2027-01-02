import assert from 'node:assert/strict';
import test from 'node:test';
import { fullBetLadder, maxBaseBet, parseBetInput, validateBet } from '../betLadder.ts';
import { maxBetForLevel, xpFromSpinBet, computeLevelFromTotalXp, cumulativeXpForLevel } from '../progression/progressionConfig.ts';
import { formatCoins, formatCompactCoins, formatMissionProgress } from '../formatMoney.ts';
import { multiply, subtract } from '../money.ts';

const steps = [.1,.2,.4,.5,.8,1,2,3,5,10,20,25,50,100,200,250,500,1000,2500,5000,10000,25000,50000];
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
