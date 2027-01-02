import { Battles } from './Battles';
import type { Match } from '../../core/battles/actions';
import type { Battle } from '../../core/battles/model';
import { ArrowRight, Check, Medal, Pause, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  allDone,
  claimEntry,
  claimHunt,
  huntPrize,
  prize,
  ready,
  refreshHunts,
  start,
} from '../../core/challenges/actions';
import {
  dayUTC,
  featured,
  formats,
  initialBank,
  modes,
  periods,
  score,
  tier,
  tierNames,
  top,
  type Entry,
  type Mode,
  type Session,
} from '../../core/challenges/model';
import { formatIntPt, formatMultiplierPt } from '../../core/formatPt';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { CASINO_GAMES, formatCompactCoins as coins, type SlotGameMeta } from '../../core/types/game';
import { ChallengesIcon, DiamondIcon, MissionsIcon, TrophyIcon } from '../../core/ui/CasinoIcons';
import { NotificationBadge, StatusPill } from '../../core/ui/NotificationBadge';
import { useWalletStore } from '../../core/wallet/walletStore';
import './challenges.css';

const game = (id: string) => CASINO_GAMES.find((g) => g.id === id)!;
const result = (s: Session) =>
  score(s).toLocaleString('pt-PT', { maximumFractionDigits: 2 }) + (s.mode === 'multi' ? '×' : '% ROI');
type Play = (game: SlotGameMeta, session?: Session) => void;

export function ChallengeLink({ open, banner }: { open: () => void; banner?: boolean }) {
  const pending = useProgressionStore(
    (s) => s.tournamentHistory.some((e) => !e.claimed) || periods.some((k) => ready(s.mechanicHunts[k]))
  );
  const session = useProgressionStore((s) => s.tournamentState.tournamentSession);

  if (banner) {
    return (
      <button id="lobby-challenges" type="button" onClick={open} className="challenge-banner group">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-coral/35 bg-coral/14 text-coral shadow-[0_0_16px_rgba(255,94,75,0.16)]">
          <ChallengesIcon size={20} active />
        </div>
        <div className="min-w-0 flex-1 text-left">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-extrabold tracking-tight text-white">Desafios</span>
            {pending && (
              <StatusPill tone="gold" solid>
                Prémio pronto
              </StatusPill>
            )}
          </div>
          <small className="mt-0.5 block truncate text-xs font-medium text-[#CBD5E1]">
            {session ? `Retomar · ${session.remaining} rodadas` : 'Batalhas CPU · Torneios · Caçadas'}
          </small>
        </div>
        <ArrowRight className="h-4 w-4 shrink-0 text-coral transition group-hover:translate-x-0.5" />
      </button>
    );
  }

  return (
    <button
      id="nav-challenges"
      type="button"
      onClick={open}
      className="relative flex flex-col items-center justify-center gap-1 rounded-xl border border-transparent px-1 py-1.5 text-[10px] font-semibold text-coral transition hover:border-coral/25 hover:bg-coral/10 lg:flex-row lg:gap-2 lg:px-3.5 lg:py-2 lg:text-xs"
    >
      <span className="relative inline-flex items-center justify-center">
        <ChallengesIcon size={17} active={pending} className="text-coral" />
        {pending && <NotificationBadge dot tone="gold" cutout="night" label="Prémio disponível" />}
      </span>
      <span className="truncate">Desafios</span>
    </button>
  );
}

export function TournamentBar({
  session,
  busy,
  pause,
}: {
  session: Session;
  busy: boolean;
  pause: () => void;
}) {
  const compact = coins;
  return (
    <div className="tournament-bar">
      <b>TORNEIO</b>
      <span>{session.remaining} spins</span>
      <span>
        Banca <strong>{compact(session.bank)}</strong>
      </span>
      <span>{session.mode === 'multi' ? result(session) : 'Lucro ' + compact(session.profit)}</span>
      <button disabled={busy} onClick={pause}>
        <Pause size={12} /> Pausar
      </button>
    </div>
  );
}

export function ChallengeToast() {
  const [message, setMessage] = useState('');
  useEffect(() => {
    refreshHunts();
    const interval = window.setInterval(refreshHunts, 1000);
    let timer: number;
    const notify = (event: Event) => {
      setMessage((event as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(''), 3500);
    };
    window.addEventListener('hunt-complete', notify);
    return () => {
      clearInterval(interval);
      clearTimeout(timer);
      window.removeEventListener('hunt-complete', notify);
    };
  }, []);
  return (
    message && (
      <div className="challenge-toast" role="status">
        Caçada concluída · {message}
      </div>
    )
  );
}

function Reward({ value }: { value: ReturnType<typeof huntPrize> & { coins?: number } }) {
  return (
    <span className="challenge-reward" title={value.coins === undefined ? undefined : coins(value.coins)}>
      {value.xp > 0 && formatIntPt(value.xp) + ' XP · '}
      <DiamondIcon size={13} active className="text-coral" /> {formatIntPt(value.diamonds)}
      {value.coins && ' · ' + coins(value.coins)}
      {value.voucher && ' · 1 Voucher de Bónus Grátis'}
    </span>
  );
}

function Summary({ entry, history }: { entry: Entry; history: Entry[] }) {
  const level = useProgressionStore((s) => s.level);
  return (
    <article className="challenge-summary">
      <Medal size={36} />
      <strong>
        {tierNames[tier(entry)]} · {formats[entry.mode].name}
      </strong>
      <h2>{result(entry)}</h2>
      <p>
        Banca final {coins(entry.bank)} · Lucro {coins(entry.profit)} · Melhor {formatMultiplierPt(entry.best, 2)}
      </p>
      <p>Recorde pessoal · {result(top(history, entry.mode)[0])}</p>
      <Reward value={prize(entry, level)} />
      <button className="action" onClick={() => claimEntry(entry.id)}>
        Resgatar Prémio
      </button>
    </article>
  );
}

function Tournaments({ play }: { play: Play }) {
  const { tournamentSession: session, attempts } = useProgressionStore((s) => s.tournamentState);
  const history = useProgressionStore((s) => s.tournamentHistory);
  const diamonds = useWalletStore((s) => s.diamonds);
  const [filter, setFilter] = useState<Mode | 'recent'>('recent');
  const [day, setDay] = useState(dayUTC);
  useEffect(() => {
    const timer = window.setInterval(() => setDay(dayUTC()), 1000);
    return () => clearInterval(timer);
  }, []);
  const entries = filter === 'recent' ? history.slice(0, 10) : top(history, filter);
  return (
    <>
      {history
        .filter((e) => !e.claimed)
        .map((entry) => (
          <Summary key={entry.id} entry={entry} history={history} />
        ))}
      {session && (
        <article className="challenge-row active">
          <div>
            <strong>
              {formats[session.mode].name} · {game(session.slotId).title}
            </strong>
            <p>
              {session.remaining} spins · Banca {coins(session.bank)} · {result(session)}
            </p>
          </div>
          <button className="action" onClick={() => play(game(session.slotId), session)}>
            Retomar
          </button>
        </article>
      )}
      <p>Banca isolada · Aposta fixa · Uma entrada grátis por dia (UTC)</p>
      {modes.map((mode) => {
        const slot = game(featured(mode, day));
        const { name, spins, bet } = formats[mode];
        const used = attempts[mode] === day;
        const paid = used && mode === 'high';
        return (
          <article key={mode} className="challenge-row">
            <img alt="" src={slot.thumbnail} />
            <div>
              <h3>{name}</h3>
              <strong>
                {slot.title} · {mode === 'high' ? 'Semanal' : 'Hoje'}
              </strong>
              <p>
                {spins} spins × {coins(bet)} · Banca {coins(initialBank(mode))}
              </p>
              <small>
                {mode === 'multi' ? 'Melhor rodada · 5× / 15× / 30×' : 'ROI · −25% / 0% / 50%'}
              </small>
            </div>
            <button
              id={'start-' + mode}
              className="action"
              disabled={!!session || (used && (!paid || diamonds < 20))}
              onClick={() => {
                const s = start(mode);
                if (s) play(game(s.slotId), s);
              }}
            >
              {paid ? 'Reentrar · 20 ◆' : used ? 'Amanhã' : 'Iniciar'}
            </button>
          </article>
        );
      })}
      <p>Bronze ao concluir. Os três limites indicam Prata, Ouro e Platina.</p>
      <h3>Top 10 Pessoal</h3>
      <div className="challenge-filters">
        <button aria-pressed={filter === 'recent'} onClick={() => setFilter('recent')}>
          Recentes
        </button>
        {modes.map((m) => (
          <button key={m} aria-pressed={filter === m} onClick={() => setFilter(m)}>
            {formats[m].name}
          </button>
        ))}
      </div>
      {entries.length === 0 && <p>Ainda não há sessões concluídas.</p>}
      {entries.map((e, i) => (
        <div className="challenge-row" key={e.id}>
          <b>{i + 1}</b>
          <div>
            {formats[e.mode].name} · {game(e.slotId).title}
            <p>
              {new Date(e.ended).toLocaleDateString('pt-PT')} · {tierNames[tier(e)]}
            </p>
          </div>
          <strong>{result(e)}</strong>
        </div>
      ))}
    </>
  );
}

function Hunts({ play }: { play: Play }) {
  const hunts = useProgressionStore((s) => s.mechanicHunts);
  return periods.map((key) => {
    const set = hunts[key];
    return (
      <section key={key}>
        <h3>{key === 'daily' ? 'Diárias · 00:00 UTC' : 'Semanais · Segunda às 00:00 UTC'}</h3>
        {set.items.map((h, i) => {
          const target = game(h.slotId);
          return (
            <article className="challenge-row" key={h.slotId}>
              <img alt="" src={target.thumbnail} />
              <div>
                <strong>{target.title}</strong>
                <h4>{h.label}</h4>
                <div className="challenge-progress">
                  <progress max={h.target} value={h.progress} /> {h.progress}/{h.target}
                </div>
                <Reward value={huntPrize(key, false)} />
              </div>
              <aside>
                <button onClick={() => play(target)}>Jogar</button>
                <button
                  className="action"
                  disabled={h.claimed || h.progress < h.target}
                  onClick={() => claimHunt(key, set.period, i)}
                >
                  {h.claimed ? 'Resgatado' : 'Resgatar'}
                </button>
              </aside>
            </article>
          );
        })}
        <article className="challenge-row active">
          <Check size={18} />
          <div>
            Bónus de conclusão · {set.items.filter((h) => h.progress === h.target).length}/3
            <Reward value={huntPrize(key, true)} />
          </div>
          <button
            className="action"
            disabled={set.claimed || !allDone(set)}
            onClick={() => claimHunt(key, set.period)}
          >
            {set.claimed ? 'Resgatado' : 'Resgatar'}
          </button>
        </article>
      </section>
    );
  });
}

export function Challenges({ close, play, launch, last, classic }: {
  close: () => void; play: Play; launch: (match: Match) => void; last?: Battle; classic: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(classic ? 'classic' : 'battle');
  const pending = useProgressionStore((s) => s.tournamentHistory.some((e) => !e.claimed));
  const huntPending = useProgressionStore((s) => periods.some((k) => ready(s.mechanicHunts[k])));
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} className="challenges" aria-label="Desafios" onCancel={close}>
      <header>
        <div>
          <h2>Torneios e caçadas</h2>
          <button onClick={close} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>
        <nav>
          <button aria-pressed={tab === 'battle'} onClick={() => setTab('battle')}>
            <ChallengesIcon size={16} active={tab === 'battle'} /> Batalhas CPU
          </button>
          <button aria-pressed={tab === 'classic'} onClick={() => setTab('classic')}>
            <TrophyIcon size={16} active={tab === 'classic'} /> Torneios
            {pending && <NotificationBadge dot tone="gold" cutout="none" placement="inline" />}
          </button>
          <button aria-pressed={tab === 'hunt'} onClick={() => setTab('hunt')}>
            <MissionsIcon size={16} active={tab === 'hunt'} /> Caçadas
            {huntPending && <NotificationBadge dot tone="gold" cutout="none" placement="inline" />}
          </button>
        </nav>
      </header>
      <div className="challenge-content" key={tab}>
        {tab === 'battle' ? <Battles launch={launch} last={last} classic={() => setTab('classic')} />
          : tab === 'hunt' ? <Hunts play={play} /> : <Tournaments play={play} />}
      </div>
    </dialog>
  );
}
