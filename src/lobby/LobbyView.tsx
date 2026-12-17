import {
  Flame,
  Gift,
  Lock,
  Play,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { audioManager } from '../core/audio/audioManager';
import {
  CASINO_GAMES,
  formatCoins,
  type SlotGameMeta,
} from '../core/types/game';
import { useWalletStore } from '../core/wallet/walletStore';
import { GlobalHeader } from './components/GlobalHeader';

interface LobbyViewProps {
  onSelectGame: (game: SlotGameMeta) => void;
  onOpenRefill: () => void;
  onOpenHistory: () => void;
}

const VOLATILITY_LABELS: Record<SlotGameMeta['volatility'], string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  extreme: 'Extrema',
};

export function LobbyView({
  onSelectGame,
  onOpenRefill,
  onOpenHistory,
}: LobbyViewProps) {
  const biggestWin = useWalletStore((s) => s.biggestWin);
  const totalSpins = useWalletStore((s) => s.totalSpins);
  const featured = CASINO_GAMES[0];

  const handleLaunch = (game: SlotGameMeta) => {
    if (game.status !== 'playable') return;
    audioManager.unlockAndStartMusic();
    audioManager.play('click');
    onSelectGame(game);
  };

  return (
    <div className="min-h-screen bg-[#0c1118] text-[#f8f5ef]">
      <GlobalHeader
        onOpenRefill={onOpenRefill}
        onOpenHistory={onOpenHistory}
      />

      <main className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
        {/* Featured Hero Game — Sweet Bonanza 2500 */}
        <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#151e2c] shadow-2xl">
          <div className="grid items-stretch lg:grid-cols-12">
            {/* Hero Visual */}
            <div className="relative min-h-[260px] overflow-hidden lg:col-span-7 lg:min-h-[390px]">
              <img
                src={featured.thumbnail}
                alt={featured.title}
                className="h-full w-full object-cover transition duration-700 hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#151e2c] via-transparent to-black/25 lg:bg-gradient-to-r lg:from-transparent lg:via-[#151e2c]/25 lg:to-[#151e2c]" />
              <div className="absolute left-5 top-5 flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600/95 px-3 py-1 text-xs font-bold tracking-wide text-white shadow-lg">
                  <Flame className="h-3.5 w-3.5" />
                  EM DESTAQUE
                </span>
                <span className="rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-amber-200 backdrop-blur-md">
                  {featured.gridLabel}
                </span>
              </div>
            </div>

            {/* Hero Copy & CTA */}
            <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
                  {featured.provider}
                </p>
                <h1 className="font-display mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  {featured.title}
                </h1>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">
                  Grelha WebGL 6×5 com pagamentos Pay-Anywhere (8+ símbolos), cascatas
                  contínuas com áudio crescente, antecipação nos Scatters e Bombas
                  Multiplicadoras até <strong className="text-amber-300">2.500×</strong>{' '}
                  nas Rodadas Grátis.
                </p>

                <div className="mt-6 grid grid-cols-3 gap-2.5">
                  <div className="rounded-2xl border border-white/8 bg-[#0e1520] px-3 py-2.5">
                    <div className="text-[11px] text-slate-400">RTP Alvo</div>
                    <div className="font-display mt-0.5 text-base font-bold text-emerald-300">
                      {featured.rtp.toFixed(2)}%
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/8 bg-[#0e1520] px-3 py-2.5">
                    <div className="text-[11px] text-slate-400">Prémio Máx.</div>
                    <div className="font-display mt-0.5 text-base font-bold text-amber-300">
                      25.000×
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/8 bg-[#0e1520] px-3 py-2.5">
                    <div className="text-[11px] text-slate-400">Volatilidade</div>
                    <div className="font-display mt-0.5 text-base font-bold text-rose-300">
                      {VOLATILITY_LABELS[featured.volatility]}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  id="hero-play-sweet-bonanza-btn"
                  type="button"
                  onClick={() => handleLaunch(featured)}
                  className="btn-candy-spin flex flex-1 items-center justify-center gap-2.5 rounded-2xl px-6 py-4 font-display text-lg font-bold text-slate-950"
                >
                  <Play className="h-5 w-5 fill-slate-950" />
                  <span>Jogar Agora</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    onOpenRefill();
                  }}
                  className="flex items-center gap-2 rounded-2xl border border-amber-300/25 bg-amber-400/10 px-4 py-4 text-sm font-bold text-amber-200 transition hover:bg-amber-400/20"
                >
                  <Gift className="h-4 w-4" />
                  <span>Recarga Grátis</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Session Stats Strip */}
        <section className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex items-center justify-between rounded-2xl border border-white/8 bg-[#131b27] px-5 py-4">
            <div>
              <div className="text-xs text-slate-400">Rodadas Jogadas</div>
              <div className="font-display mt-0.5 text-xl font-bold text-white">
                {totalSpins}
              </div>
            </div>
            <Zap className="h-5 w-5 text-amber-400" />
          </div>
          <div className="flex items-center justify-between rounded-2xl border border-white/8 bg-[#131b27] px-5 py-4">
            <div>
              <div className="text-xs text-slate-400">Maior Prémio Registado</div>
              <div className="font-display mt-0.5 text-xl font-bold text-emerald-300">
                {formatCoins(biggestWin)}
              </div>
            </div>
            <Trophy className="h-5 w-5 text-emerald-400" />
          </div>
          <div className="flex items-center justify-between rounded-2xl border border-white/8 bg-[#131b27] px-5 py-4">
            <div>
              <div className="text-xs text-slate-400">Carteira Unificada</div>
              <div className="font-display mt-0.5 text-base font-bold text-amber-200">
                100% Gratuito • Persistente
              </div>
            </div>
            <Sparkles className="h-5 w-5 text-rose-400" />
          </div>
        </section>

        {/* Modular Slot Catalog */}
        <section className="mt-10">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">
                Catálogo de Slots
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Arquitetura modular preparada para múltiplas slots ligadas à mesma
                carteira de moedas.
              </p>
            </div>
            <span className="hidden rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-medium text-slate-300 sm:inline-block">
              {CASINO_GAMES.length} títulos registados
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {CASINO_GAMES.map((game) => {
              const isPlayable = game.status === 'playable';
              return (
                <article
                  key={game.id}
                  className={`group flex flex-col overflow-hidden rounded-3xl border transition duration-300 ${
                    isPlayable
                      ? 'border-amber-300/25 bg-[#151e2c] shadow-xl hover:-translate-y-1 hover:border-amber-300/50'
                      : 'border-white/8 bg-[#121925]/85 opacity-85'
                  }`}
                >
                  <div className="relative aspect-[16/10] overflow-hidden bg-slate-900">
                    <img
                      src={game.thumbnail}
                      alt={game.title}
                      className={`h-full w-full object-cover transition duration-500 ${
                        isPlayable ? 'group-hover:scale-105' : 'grayscale-[30%]'
                      }`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#151e2c] via-transparent to-black/20" />

                    <div className="absolute left-3 top-3">
                      {isPlayable ? (
                        <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-[11px] font-bold text-slate-950 shadow">
                          DISPONÍVEL
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300 backdrop-blur">
                          <Lock className="h-3 w-3" />
                          EM BREVE
                        </span>
                      )}
                    </div>

                    <div className="absolute bottom-2.5 right-3 rounded-lg bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-amber-200 backdrop-blur">
                      RTP {game.rtp.toFixed(2)}%
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <h3 className="font-display text-lg font-bold text-white">
                        {game.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">
                        {game.subtitle}
                      </p>
                    </div>

                    <div className="mt-4">
                      <div className="mb-3 flex items-center justify-between text-[11px] text-slate-400">
                        <span>{game.gridLabel}</span>
                        <span className="font-semibold text-amber-300">
                          Máx. {game.maxWinMultiplier.toLocaleString('pt-PT')}×
                        </span>
                      </div>

                      {isPlayable ? (
                        <button
                          id={`lobby-card-play-${game.id}`}
                          type="button"
                          onClick={() => handleLaunch(game)}
                          className="btn-candy-spin flex w-full items-center justify-center gap-2 rounded-xl py-2.5 font-display text-sm font-bold text-slate-950"
                        >
                          <Play className="h-4 w-4 fill-slate-950" />
                          <span>Entrar na Slot</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-semibold text-slate-400"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          <span>Em Desenvolvimento</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
