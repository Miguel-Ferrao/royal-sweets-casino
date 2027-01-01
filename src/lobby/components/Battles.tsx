import { affordable, compare, multiply } from '../../core/money';
import { ArrowLeft, ChevronDown, ChevronRight, Coins, Medal, Minus, Plus, RotateCcw, Swords, Trophy, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { useCloudStore } from '../../core/api/cloudStore';
import { bets, startBattle, type Match } from '../../core/battles/actions';
import { games, purchases, type Settings } from '../../core/battles/engines';
import { rank, rivals, type Battle } from '../../core/battles/model';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { formatCompactCoins } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';
import './battles.css';

const number = (n: number) => n.toLocaleString('pt-PT', { maximumFractionDigits: 4 });
const format = (n: number) => n === 2 ? 'Duelo 1v1' : 'Torneio de 4';
const slotName = (id: string) => games.find(g => g.id === id)?.title.split(' – ')[0] ?? id;
const bonusName = (b: Battle) => purchases[b.slot]?.find(o => o.id === b.option)?.name ?? b.option;
const date = (time: number) => new Date(time).toLocaleString('pt-PT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export function BattleBar({ battle, amount, finish }: { battle: Battle; amount: number; finish: () => void }) {
  return <aside className="battle-bar" aria-label="Batalha em curso">
    <b><Swords size={15} />{battle.size === 2 ? '1v1' : 'Torneio de 4'}</b>
    <span>Tu <strong>{number(amount / battle.bet)}×</strong> · {formatCompactCoins(amount)}</span>
    <span className="battle-hidden"><b>CPU</b> {rivals.slice(0, battle.size - 1).join(' · ')} <span>•••</span></span>
    <button onClick={finish} title="Terminar a animação e ver o resultado">Concluir <ChevronRight size={13} /></button>
  </aside>;
}

type Props = { last?: Battle; launch: (match: Match) => void; classic: () => void };
export function Battles({ last, launch, classic }: Props) {
  const { balance, battles } = useWalletStore();
  const connecting = useCloudStore(s => s.status === 'connecting');
  const level = useProgressionStore(s => s.level);
  const [result, setResult] = useState(last);
  const [config, setConfig] = useState<Settings>({ slot: 'hand-of-anubis', option: 'underworld', size: 2, bet: 2 });
  const [error, setError] = useState('');
  const { slot, option, size, bet } = config;
  const game = games.find(g => g.id === slot)!;
  const options = purchases[slot];
  const price = options.find(p => p.id === option)!.price;
  const cost = multiply(bet, price);
  const steps = bets(slot, level).filter(n => n === bet || affordable(balance, n, price));
  const index = steps.indexOf(bet);
  function change(patch: Partial<Settings>) {
    setConfig(c => ({ ...c, ...patch }));
    setError('');
  }
  function play(settings: Settings) {
    const match = startBattle(settings);
    if (match) launch(match);
    else setError('Entrada indisponível. Verifica o saldo e a aposta.');
  }
  if (result) {
    const { player, standings, pot } = rank(result.scores);
    const tied = standings.filter(s => s.place === player.place).length > 1;
    const outcome = player.place === 1 ? 'Vitória' : player.place === 2 && result.size === 4 ? '2.º lugar' : 'Derrota';
    const rematch = purchases[result.slot]?.some(p => p.id === result.option) &&
      bets(result.slot, level).includes(result.bet) && compare(balance, result.cost) >= 0;
    return <section className="battle-panel" aria-label="Resumo da batalha">
      <div className="battle-hero">
        <Trophy size={31} />
        <div><small>Resumo da batalha · {format(result.size)}</small>
          <h2>{tied ? 'Empate no ' + player.place + '.º lugar' : outcome}</h2>
          <p>{slotName(result.slot)} · {bonusName(result)}</p>
        </div>
      </div>
      <div className="battle-totals">
        <div>Pote total<b>{formatCompactCoins(pot)}</b></div>
        <div>O teu prémio<b>{formatCompactCoins(player.prize)}</b></div>
        <div>Progresso<b>+{number(result.xp)} XP</b></div>
      </div>
      <ol className="battle-ranking">
        {standings.map(s => <li key={s.seat} className={s.seat === 0 ? 'mine' : ''}>
          <b>{s.place}.º</b>
          <div><b>{s.seat === 0 ? 'Tu' : rivals[s.seat - 1]}</b> {s.seat > 0 && <em>CPU</em>}
            <small>{s.detail}</small></div>
          <div><strong>{number(Number(s.total) / result.bet)}×</strong><small>{formatCompactCoins(s.total)} para o pote</small></div>
          <div><small>Prémio</small><b>{formatCompactCoins(s.prize)}</b></div>
        </li>)}
      </ol>
      <p>{date(result.time)} · Aposta {formatCompactCoins(result.bet)} · Entrada {formatCompactCoins(result.cost)} · Saldo {formatCompactCoins(balance)}</p>
      {error && <p role="alert">{error}</p>}
      <div className="battle-actions">
        <button className="action" disabled={connecting || !rematch} onClick={() => play(result)}><RotateCcw size={15} /> Revanche</button>
        <button onClick={() => { setResult(undefined); setError(''); }}>Nova batalha</button>
        <button onClick={classic}><ArrowLeft size={14} /> Voltar aos torneios</button>
      </div>
      {!rematch && <small>Revanche indisponível com esta aposta e o saldo atual.</small>}
    </section>;
  }
  return <section className="battle-panel" aria-label="Batalhas de bónus">
    <div className="battle-heading"><h3>Batalhas de bónus</h3><span><Coins size={15} /> {formatCompactCoins(balance)}</span></div>
    <div className="battle-formats">
      {([2,4] as const).map(n => <button key={n} aria-pressed={size === n} onClick={() => change({ size: n })}>
        {n === 2 ? <Swords size={21} /> : <UsersRound size={21} />}
        <span>{format(n)}<small>{n === 2 ? '1.º recebe 100%' : '1.º 75% · 2.º 25%'}</small></span>
      </button>)}
    </div>
    <div className="battle-machine">
      <img src={game.thumbnail} alt="" />
      <div>
        <label>Slot<select value={slot} onChange={e => {
          const id = e.target.value;
          const allowed = bets(id, level);
          change({ slot: id, option: purchases[id][0].id, bet: allowed.includes(bet) ? bet : allowed[0] });
        }}>{games.map(g => <option key={g.id} value={g.id}>{slotName(g.id)}</option>)}</select><ChevronDown /></label>
        <label>Bónus<select value={option} onChange={e => change({ option: e.target.value })}>
          {options.map(p => <option key={p.id} value={p.id}>{number(p.price)}× · {p.name}</option>)}
        </select><ChevronDown /></label>
      </div>
    </div>
    <div className="battle-rivals"><small>Rivais</small>{rivals.slice(0, size - 1).map(name =>
      <span key={name}>{name} <em>CPU</em></span>)}</div>
    <div className="battle-entry">
      <div><small>Aposta base</small><div className="battle-step">
        <button aria-label="Diminuir aposta" disabled={index <= 0} onClick={() => change({ bet: steps[index-1] })}><Minus size={14} /></button>
        <select aria-label="Aposta base" value={bet} onChange={e => change({ bet: Number(e.target.value) })}>
          {steps.map(n => <option key={n} value={n}>{formatCompactCoins(n)}</option>)}
        </select>
        <button aria-label="Aumentar aposta" disabled={index >= steps.length - 1} onClick={() => change({ bet: steps[index+1] })}><Plus size={14} /></button>
      </div></div>
      <div><small>Entrada · {number(price)}×</small><b>{formatCompactCoins(cost)}</b></div>
      <button className="action" disabled={connecting || !!battles.active || !affordable(balance, bet, price) || index < 0} onClick={() => play(config)}>
        <Swords size={16} /> Iniciar batalha
      </button>
    </div>
    {(error || !affordable(balance, bet, price)) && <p role="alert">{error || 'Saldo insuficiente. Escolhe uma aposta ou um bónus de menor valor.'}</p>}
    <p>Todos jogam o mesmo bónus com a mesma aposta. O pote soma os prémios gerados. Em caso de empate, dividem-se as parcelas dos lugares ocupados. Se saíres, a batalha é liquidada automaticamente.</p>
    <div className="battle-heading"><h3>O teu histórico</h3><small>{battles.played} {battles.played === 1 ? 'batalha' : 'batalhas'}</small></div>
    <div className="battle-totals">
      <div>Vitórias<b>{battles.wins}</b></div>
      <div>2.ºs lugares<b>{battles.seconds}</b></div>
      <div>Derrotas<b>{battles.played - battles.wins - battles.seconds}</b></div>
      <div>Taxa de vitória<b>{battles.played ? number(Math.round(1000 * battles.wins / battles.played) / 10) : '0'}%</b></div>
      <div>Maior pote ganho<b>{formatCompactCoins(battles.bestPot)}</b></div>
    </div>
    {battles.recent.map(b => {
      const { player } = rank(b.scores);
      return <button className="battle-history" key={b.id} onClick={e => { e.currentTarget.closest('.challenge-content')?.scrollTo(0,0); setResult(b); setError(''); }}>
        <Medal size={16} /> {player.place}.º <span>{slotName(b.slot)}<small>{format(b.size)} · {date(b.time)}</small></span>
        <strong>{formatCompactCoins(player.prize)}</strong><ChevronRight size={14} />
      </button>;
    })}
  </section>;
}
