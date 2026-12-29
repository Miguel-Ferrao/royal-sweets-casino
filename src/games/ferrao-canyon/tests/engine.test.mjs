import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate, forms, refill, resolveRound, settle } from '../engine.ts';

let serial = 0;
const tile = (symbol, factor = 1) => ({ id: serial++, symbol, factor });
function board(symbol, length) {
  const reels = Array.from({ length: 6 }, (_, i) =>
    [tile(i < length ? symbol : 'bonus'), tile('bonus')]);
  return { reels, ridge: Array.from({length: 4}, () => tile('bonus')) };
}

test('pagamentos por 2 a 6 rolos e produto de ocorrências', () => {
  const table = {
    buffalo: [.8,1.8,4.5,11,24], eagle: [0,.65,1.4,3,7], cougar: [0,.45,.9,1.6,4],
    wolf: [0,.32,.6,.9,2], moose: [0,.28,.55,.8,1.8], a: [0,.18,.35,.6,1.2],
    k: [0,.16,.32,.55,1], q: [0,.12,.24,.45,.85], j: [0,.09,.18,.36,.7], 10: [0,.08,.16,.32,.55],
  };
  for (const [symbol, values] of Object.entries(table)) {
    values.forEach((value,i) => assert.equal(evaluate(board(symbol,i+2)).payout,value));
  }
  const full = {
    reels: Array.from({length:6}, () => Array.from({length:7}, () => tile('a'))),
    ridge: Array.from({length:4}, () => tile('wild')),
  };
  assert.equal(forms(full), 200704);
  assert.equal(evaluate(full).ways, 200704);
  assert.equal(settle(full, () => tile('k'), 1, false, 5000).totalWin, 5000);
});

test('gravidade vertical, faixa da direita para a esquerda e persistência das moedas', () => {
  const grid = board('a', 4);
  grid.ridge = ['a','k','q','j'].map(s => tile(s));
  const next = refill(grid, [grid.ridge[1].id,grid.reels[1][0].id], () => tile('wolf'));
  assert.deepEqual(next.ridge.map(t => t.symbol), ['a','q','j','wolf']);
  assert.deepEqual(next.reels[1], [next.reels[1][0],grid.reels[1][1]]);
  assert.equal(next.reels[1][0].symbol, 'wolf');
});

test('dois Wilds partilhados contam uma vez cada e o terceiro multiplica toda a sequência', () => {
  const grid = {
    reels: [[tile('a'),tile('k')],[tile('wild',2),tile('j')],[tile('wild',3),tile('q')],
      [tile('wolf'),tile('wolf')],[tile('wolf'),tile('wolf')],[tile('j'),tile('j')]],
    ridge: ['q','j','q','j'].map(s => tile(s)),
  };
  const draws = [tile('buffalo'),tile('moose'),tile('wild',5),tile('wolf'),tile('eagle'),tile('wolf')];
  const spin = settle(grid, () => draws.shift() ?? tile('wolf'), 1, true, 5000);
  assert.deepEqual(spin.tumbles.map(s => s.multiplier),[6,30]);
  assert.equal(spin.totalWin,34.2);
  assert.equal(settle(spin.final, () => tile('k'), 1, true, 5000).multiplier,1);
});

test('determinismo, alturas, Wilds, prémios de moedas e limite em todas as rondas', () => {
  const seen = new Set();
  for (let i=0;i<800;i++) {
    const options = {baseBet: 2,seed:'ui'+i,buyBonus:true};
    const result = resolveRound(options);
    if (!i) assert.deepEqual(resolveRound(options),result);
    assert.equal(result.cost,200);
    const {base,freeSpins,totalWin} = result;
    seen.add(base.scatter);
    assert.equal(base.awarded, [12,17,22][base.scatter-4]);
    assert.equal(base.totalWin,Math.min(10000,Math.round(100*(base.tumbles.reduce((sum,s) => sum+s.stepWin,0)
      + [10,40,200][base.scatter-4]))/100));
    assert.ok(totalWin <= 10000);
    for (const spin of [base,...freeSpins.spins]) {
      const heights = spin.final.reels.map(c => c.length);
      assert.equal(heights.length,6);
      assert.ok(heights.every(h => h>=2 && h<=7));
      for (const grid of [spin.final,...spin.tumbles.map(s => s.board)]) {
        assert.deepEqual(grid.reels.map(c => c.length),heights);
        assert.equal(grid.ridge.length,4);
        assert.ok(![...grid.reels[0],...grid.reels[5]].some(t=>t.symbol==='wild'));
        for (const t of [...grid.reels.flat(),...grid.ridge]) {
          if (t.symbol==='wild') assert.ok((spin===base?[1]:[2,3,5]).includes(t.factor));
        }
      }
    }
  }
  assert.deepEqual([...seen].sort(),[4,5,6]);
});

test('Aposta Extra altera o custo e duplica a probabilidade sem aumentar prémios', () => {
  const options = {baseBet:20,seed:'ante',ante:true};
  assert.throws(()=>resolveRound({...options,buyBonus:true}));
  let hits = 0, extra = 0;
  for(let i=0;i<30000;i++) {
    const seed = 'paired'+i;
    const normal = resolveRound({...options,seed,ante:false});
    const ante = resolveRound({...options,seed});
    assert.equal(ante.cost,25);
    if (normal.freeSpins) hits++;
    if (ante.freeSpins) extra++;
    if (normal.freeSpins || !ante.freeSpins) assert.equal(ante.totalWin,normal.totalWin);
  }
  assert.ok(extra/hits > 1.5 && extra/hits < 2.5);
});

test('Wild sobrevivente e novo sem ligação contam uma vez, apenas com vitória', () => {
  const grid = {
    reels: [[tile('buffalo')],[tile('wild',2)],[tile('k')],[tile('q')],[tile('wild',5)],[tile('j')]],
    ridge: ['a','a','a','a'].map(s => tile(s)),
  };
  const spin = settle(grid, i => i === 1 ? tile('wild',3) : tile('eagle'), 1, true, 5000);
  assert.equal(spin.multiplier,30);
  assert.equal(spin.totalWin,24);
  assert.equal(new Set(spin.collected).size,2);
  const empty = settle(spin.final, () => assert.fail(), 1, true, 5000);
  assert.deepEqual([empty.multiplier,empty.totalWin,empty.collected],[1,0,[]]);
});

test('conta moedas físicas, incluindo duas no mesmo rolo e a faixa', () => {
  for (const [count, award, pay] of [[3,0,0],[4,12,5],[5,17,20],[6,22,100]]) {
    const grid = {reels: [[tile('bonus'),tile('bonus')],...Array.from({length:5},(_,i)=>[tile(i<count-3?'bonus':'k')])],
      ridge: [tile('bonus'),tile('a'),tile('q'),tile('j')]};
    const spin = settle(grid, () => assert.fail(), 1, false, 5000);
    assert.deepEqual([spin.scatter,spin.awarded,spin.totalWin],[count,award,pay]);
    assert.equal(settle(grid, () => assert.fail(), 1, true, 5000).awarded,5);
  }
});

test('entradas naturais com quatro, cinco e seis moedas', () => {
  for (const [id, count, spins, pay] of [[2342,4,12,5],[4542,5,17,20],[10778,6,22,100]]) {
    const { base, freeSpins } = resolveRound({ seed: 'canyon-base'+id, baseBet: 1 });
    const regular = base.tumbles.reduce((sum, step) => sum + step.stepWin, 0);
    assert.deepEqual([base.scatter, base.awarded, freeSpins.initialFreeSpins], [count, spins, spins]);
    assert.equal(base.totalWin, Math.round((regular + pay)*100)/100);
  }
});

test('compras preservam a maioria de quatro moedas e as entradas raras de cinco e seis', () => {
  const n = 15000;
  const counts = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const { base } = resolveRound({ baseBet: 2, seed: 'canyon/mix/' + i, buyBonus: true });
    assert.ok(base.scatter >= 4 && base.scatter <= 6);
    counts[base.scatter - 4]++;
  }
  for (const [i, min, max] of [[0, .78, .82], [1, .17, .20], [2, .01, .02]]) {
    assert.ok(counts[i] / n >= min && counts[i] / n <= max);
  }
});
