import assert from 'node:assert/strict'
import test from 'node:test'
import { LINES, PAY, evaluate, spin, playRound, seeded, MAX_SERIES, SERIES_LENGTH, MYSTERY_PERCENT, uniform } from '../engine.ts'
import { BASE, FREE, SYMBOLS } from '../strips.ts'
import { STEPS, odds, startRisk, climb, canPlay, turnCard, split, payout, eligible } from '../risk.ts'
import { schedule } from '../motion.ts'

const items = Object.keys(PAY).filter(s => s !== 'scatter')
const isolated = () => Array.from({ length:15 }, (_, i) => items[Math.floor(i/3)])
test('10 linhas distintas: todos os símbolos e comprimentos, sem somar prefixos', () => {
  assert.equal(new Set(LINES.map(l => l.join(''))).size, 10)
  for (const [i, rows] of LINES.entries()) for (const symbol of items) for (let n=3;n<=5;n++) {
    const grid = isolated().map(tile => tile === symbol ? (symbol === 'lemon' ? 'orange' : 'lemon') : tile)
    const cells = rows.slice(0,n).map((r,c) => 3*c+r)
    cells.forEach(k => {grid[k] = symbol})
    const win = evaluate(grid).wins.find(w => w.line === i+1)
    assert.deepEqual(win, { symbol, line:i+1, cells, multiplier:PAY[symbol][n-3] })
  }
  assert.equal(evaluate(Array(15).fill('seven')).multiplier, 2000)
  const grid = isolated()
  for (const k of [4,7,10,13]) grid[k]='cherries'
  assert.equal(evaluate(grid).multiplier,0)
})

test('diamantes não substituem raios; raios pagam uma vez em qualquer fila', () => {
  const grid=isolated()
  ;[1,7,13].forEach(k=>{grid[k]='wild'})
  grid[4]=grid[10]='seven'
  assert.equal(evaluate(grid).wins.find(w=>w.line===1).multiplier,200)
  grid[4]='scatter'
  assert.equal(evaluate(grid).wins.some(w=>w.line===1),false)
  for(let n=2;n<=5;n++){
    const g=isolated()
    ;[1,3,8,9,13].slice(0,n).forEach(k=>{g[k]='scatter'})
    assert.equal(evaluate(g).multiplier, [0,2,10,100][n-2])
  }
})

test('fitas circulares explícitas: uma paragem por rolo, W apenas nos ímpares e S só na base', () => {
  for(const [free,tapes] of [[false,BASE],[true,FREE]]) {
    assert.deepEqual(tapes.map(t=>t.length),free?[124,126,124,126,124]:[128,128,128,128,128])
    tapes.forEach((t,c)=>{
      assert.equal(t.includes('W'),c%2===0)
      assert.equal(t.split('S').length-1,free?0:4)
      for(let i=0;i<t.length;i++){
        const window=(t+t).slice(i,i+3)
        assert.ok((window.match(/S/g)??[]).length<=1)
        let draws=0
        const r=spin(size=>{draws++; return i%size},free)
        assert.equal(draws,5)
        assert.deepEqual(r.grid.slice(c*3,c*3+3),Array.from(window,k=>SYMBOLS[k]))
        assert.ok(!r.grid.includes(undefined))
      }
    })
  }
})

function forced(repeat) {
  let pulls=0, decisions=0
  const r=playRound(size=>{
    if(size===100) { decisions++; assert.equal(pulls,5+55*decisions); return repeat(decisions) }
    const c=pulls++%5
    if(pulls<=5) return BASE[c].indexOf('S')
    if(pulls===6) return FREE[0].indexOf('W')
    return FREE[c].search(/^[^W]{3}/) === 0 ? 0 : FREE[c].search(/[^W]{3}/)
  })
  return {r,decisions}
}
test('11 rodadas, diamante preso, decisão apenas no fim, limpeza e nova série',()=>{
  const {r,decisions}=forced(i=>i===1?11:12)
  assert.equal(decisions,2)
  assert.equal(r.series.length,2)
  assert.equal(r.base.scatters.length,5)
  assert.equal(r.base.multiplier,100)
  assert.equal(r.series[0].length,11)
  assert.ok(r.series[0].every(s=>s.grid[0]==='wild' && !s.scatters.length))
  assert.deepEqual(r.series[1][0].held,[])
  assert.ok(r.series[1].every(s=>!s.locked.length))
  assert.equal(r.multiplier,100+r.series.flat().reduce((a,s)=>a+s.multiplier,0))
  assert.equal(forced(()=>12).r.series.length,1)
  assert.equal(forced(()=>0).r.series.length,MAX_SERIES)
})
test('determinismo e amostragem inteira sem enviesamento',()=>{
  const a=seeded(123), b=seeded(123)
  for(let i=0;i<500;i++)assert.deepEqual(playRound(a),playRound(b))
  const words=[4294967295,0,99]
  const draw=uniform(()=>words.shift())
  assert.equal(draw(100),0)
  assert.equal(draw(100),99)
  assert.throws(()=>draw(0))
})
test('valor esperado exato em cada degrau e em todas as 52 cartas',()=>{
  for(let step=1;step<STEPS.length-1;step++){
    const p={...startRisk(3),step,stake:300*STEPS[step]}
    const {denominator}=odds(step)
    let total=0
    for(let n=0;n<denominator;n++)total+=payout(climb(p,()=>n))
    assert.equal(total,payout(p)*denominator)
  }
  for(const colour of ['red','black']){
    const p=split(startRisk(2.5))
    const cards=Array.from({length:52},(_,i)=>turnCard(p,colour,()=>i))
    assert.equal(new Set(cards.map(({card})=>card.rank+card.suit)).size,52)
    assert.equal(cards.filter(r=>r.pot.stake>0).length,26)
    assert.equal(cards.reduce((a,{pot})=>a+payout(pot),0),payout(p)*52)
  }
})
test('recolha parcial conserva cêntimos ímpares, limites impedem nova jogada sem cortar o prémio',()=>{
  const p=split(split(startRisk(2.5)))
  assert.equal(payout(p),250)
  assert.equal(p.bank,187)
  assert.equal(p.stake,63)
  assert.equal(payout(climb(p,()=>1)),187)
  assert.equal(canPlay({...p,tries:10},'cards'),false)
  assert.equal(canPlay({...p,step:STEPS.length-1},'ladder'),false)
  assert.throws(()=>climb({...p,stake:0}))
  const win={series:[],base:{multiplier:2}}
  assert.equal(eligible(win,5,false),true)
  for(const [r,b,a] of [[win,5,true],[win,10001,false],[{...win,base:{multiplier:0}},2,false],[forced(()=>12).r,2,false]])assert.equal(eligible(r,b,a),false)
})
test('cadência, antecipação apenas após ver o segundo raio e bloqueio único',()=>{
  const s={...spin(seeded(7)),scatters:[]}
  assert.equal(schedule(s,false)[4].time,1600)
  assert.ok(schedule(s,true)[4].time<500)
  const plan=schedule({...s,scatters:[0,7,13]},false)
  assert.deepEqual(plan.map(p=>p.anticipation),[false,false,false,true,true])
  assert.ok(plan[4].time>2500)
  assert.deepEqual(schedule({...s,locked:[0,1],held:[1]},false)[0].locks,[0])
})

test('RTP analítico calculado das dez fitas e da persistência marginal por célula',()=>{
  const rate=(t,c)=>t.split(c).length/t.length-1/t.length
  function expectation(tapes,n){
    let ev=0
    for(const [code,symbol] of Object.entries(SYMBOLS)){
      if(symbol==='wild'||symbol==='scatter')continue
      const p=tapes.map(t=>1-(1-rate(t,'W'))**(n-1)*(1-rate(t,'W')-rate(t,code)))
      const [x,y,z]=PAY[symbol]
      ev+=LINES.length*p[0]*p[1]*p[2]*(x+p[3]*(y-x)+p[3]*p[4]*(z-y))
    }
    return ev
  }
  const p=3*rate(BASE[0],'S')
  const freq=[10*p**3*(1-p)**2,5*p**4*(1-p),p**5]
  const trigger=freq.reduce((a,b)=>a+b)
  const base=expectation(BASE,1)+freq.reduce((a,b,i)=>a+b*PAY.scatter[i],0)
  const set=Array.from({length:SERIES_LENGTH},(_,i)=>expectation(FREE,i+1)).reduce((a,b)=>a+b)
  const r=MYSTERY_PERCENT/100
  const bonus=trigger*set*(1-r**MAX_SERIES)/(1-r)
  assert.ok(Math.abs(base-0.6186741311103106)<1e-12)
  assert.ok(Math.abs(bonus-0.3429660984940722)<1e-12)
  assert.ok(base+bonus>=0.9608 && base+bonus<=0.9625)
  assert.ok(1/trigger>120 && 1/trigger<160)
})
