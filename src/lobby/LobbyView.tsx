import {
  CheckCircle2,
  Crown,
  Flame,
  Gamepad2,
  Gift,
  Heart,
  Lock,
  Map,
  Play,
  Sparkles,
  Target,
  Trophy,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { audioManager } from '../core/audio/audioManager';
import { useProgressionStore } from '../core/progression/progressionStore';
import { SLOT_TOUR_STAGES } from '../core/progression/slotTourConfig';
import {
  CASINO_GAMES,
  formatCoins,
  type SlotGameMeta,
} from '../core/types/game';
import { useWalletStore } from '../core/wallet/walletStore';
import { FortuneWheelPanel } from './components/FortuneWheelPanel';
import { GlobalHeader } from './components/GlobalHeader';
import { MissionsBoostersPanel } from './components/MissionsBoostersPanel';
import { SlotTourPanel } from './components/SlotTourPanel';
import { VipProfilePanel } from './components/VipProfilePanel';

export type LobbyTab = 'slots' | 'missions' | 'wheel' | 'tour' | 'vip';

interface LobbyViewProps {
  activeTab: LobbyTab;
  onChangeTab: (tab: LobbyTab) => void;
  onSelectGame: (game: SlotGameMeta) => void;
  onOpenRefill: () => void;
  onOpenHistory: () => void;
}

const VOLATILITY_LABELS: Record<SlotGameMeta['volatility'], string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  extreme: 'Muito Alta',
};

const VOLATILITY_STYLE: Record<SlotGameMeta['volatility'], string> = {
  low: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200',
  medium: 'border-sky-400/30 bg-sky-500/15 text-sky-200',
  high: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
  extreme: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
};

export function LobbyView({
  activeTab,
  onChangeTab,
  onSelectGame,
  onOpenRefill,
  onOpenHistory,
}: LobbyViewProps) {
  const biggestWin = useWalletStore((s) => s.biggestWin);
  const totalSpins = useWalletStore((s) => s.totalSpins);

  const missions = useProgressionStore((s) => s.missions);
  const dailyChestClaimed = useProgressionStore((s) => s.dailyChestClaimed);
  const missionToast = useProgressionStore((s) => s.missionToast);
  const claimMission = useProgressionStore((s) => s.claimMission);
  const dismissMissionToast = useProgressionStore((s) => s.dismissMissionToast);
  const canClaimDailyStreak = useProgressionStore((s) => s.canClaimDailyStreak);
  const canFreeWheelSpin = useProgressionStore((s) => s.canFreeWheelSpin);
  const lastDailyClaimDate = useProgressionStore((s) => s.lastDailyClaimDate);
  const lastFreeWheelDate = useProgressionStore((s) => s.lastFreeWheelDate);
  const tourPoints = useProgressionStore((s) => s.tourPoints);
  const tourSeason = useProgressionStore((s) => s.tourSeason);
  const claimedTourStages = useProgressionStore((s) => s.claimedTourStages);
  const favoriteGameIds = useProgressionStore((s) => s.favoriteGameIds);
  const toggleFavoriteGame = useProgressionStore((s) => s.toggleFavoriteGame);

  const [slotFilter, setSlotFilter] = useState<'all' | 'favorites'>('all');

  const featured = CASINO_GAMES[0];

  // Notification counters for navigation badges (reactive via lastDailyClaimDate & lastFreeWheelDate)
  const unclaimedMissions = missions.filter((m) => m.completed && !m.claimed).length;
  const allMissionsClaimed =
    missions.length === 3 && missions.every((m) => m.claimed);
  const missionsBadge =
    unclaimedMissions + (allMissionsClaimed && !dailyChestClaimed ? 1 : 0);

  const wheelFreeReady = lastFreeWheelDate !== undefined && canFreeWheelSpin();
  const streakReady = lastDailyClaimDate !== undefined && canClaimDailyStreak();
  const wheelBadge = (wheelFreeReady ? 1 : 0) + (streakReady ? 1 : 0);

  const unclaimedTourStages = SLOT_TOUR_STAGES.filter(
    (st) => tourPoints >= st.pointsRequired && !claimedTourStages.includes(st.stage)
  ).length;
  const maxTourPoints =
    SLOT_TOUR_STAGES[SLOT_TOUR_STAGES.length - 1].pointsRequired;
  const tourBadge =
    unclaimedTourStages + (tourPoints >= maxTourPoints ? 1 : 0);

  const tourPct = Math.min(100, Math.round((tourPoints / maxTourPoints) * 100));
  const completedMissionsCount = missions.filter((m) => m.completed).length;

  const visibleGames =
    slotFilter === 'favorites'
      ? CASINO_GAMES.filter((g) => favoriteGameIds.includes(g.id))
      : CASINO_GAMES;

  const handleLaunch = (game: SlotGameMeta) => {
    if (game.status !== 'playable') return;
    audioManager.unlockAndStartMusic();
    audioManager.play('click');
    onSelectGame(game);
  };

  const navItems: {
    id: LobbyTab;
    label: string;
    shortLabel: string;
    icon: typeof Gamepad2;
    badge?: number;
  }[] = [
    { id: 'slots', label: 'Slots', shortLabel: 'Slots', icon: Gamepad2 },
    {
      id: 'missions',
      label: 'Missões & Boosters',
      shortLabel: 'Missões',
      icon: Target,
      badge: missionsBadge,
    },
    {
      id: 'wheel',
      label: 'Roda da Fortuna',
      shortLabel: 'Roda',
      icon: Sparkles,
      badge: wheelBadge,
    },
    {
      id: 'tour',
      label: 'Slot Tour',
      shortLabel: 'Tour',
      icon: Map,
      badge: tourBadge,
    },
    { id: 'vip', label: 'Perfil & VIP', shortLabel: 'VIP', icon: Crown },
  ];

  return (
    <div className="min-h-screen bg-[#080c14] text-[#f8f5ef]">
      <GlobalHeader
        onOpenRefill={onOpenRefill}
        onOpenHistory={onOpenHistory}
        onGoHome={() => onChangeTab('slots')}
        onOpenVip={() => onChangeTab('vip')}
      />

      {/* Premium Casino Navigation Bar */}
      <nav
        aria-label="Navegação do Casino"
        className="sticky top-[93px] z-30 border-b border-white/8 bg-[#0c121e]/94 backdrop-blur-lg lg:top-[61px]"
      >
        <div className="mx-auto grid max-w-7xl grid-cols-5 gap-1 px-2 py-2 sm:flex sm:items-center sm:gap-2 sm:px-6">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                id={`lobby-nav-${item.id}`}
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  onChangeTab(item.id);
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-bold transition sm:flex-row sm:gap-2 sm:px-4 sm:py-2 sm:text-sm ${
                  active
                    ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-500 text-slate-950 shadow-lg shadow-amber-500/20'
                    : 'border border-white/8 bg-white/[0.03] text-slate-300 hover:border-amber-300/30 hover:bg-white/[0.07] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{item.label}</span>
                <span className="truncate sm:hidden">{item.shortLabel}</span>
                {item.badge && item.badge > 0 ? (
                  <span
                    className={`absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-extrabold sm:static sm:text-[10px] ${
                      active
                        ? 'bg-slate-950 text-amber-300'
                        : 'bg-emerald-500 text-slate-950'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-3 pb-16 pt-5 sm:px-6 sm:pt-7">
        {/* Mission Completed Floating Banner */}
        {missionToast && (
          <div
            id="lobby-mission-toast"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/45 bg-gradient-to-r from-emerald-950/90 via-[#10221d] to-emerald-950/80 px-4 py-3 shadow-lg shadow-emerald-500/15"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-300" />
              <div className="text-xs sm:text-sm">
                <span className="font-bold text-emerald-200">Missão Concluída!</span>{' '}
                <span className="text-slate-200">{missionToast.title}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const res = claimMission(missionToast.uid);
                  if (res.ok) audioManager.play('free_spins_trigger');
                }}
                className="btn-candy-spin rounded-xl px-3.5 py-1.5 text-xs font-bold text-slate-950"
              >
                Resgatar
              </button>
              <button
                type="button"
                onClick={dismissMissionToast}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Fechar notificação"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: SLOTS CATALOG */}
        {activeTab === 'slots' && (
          <div className="space-y-6">
            {/* Quick Progression Strip (Missions + Slot Tour + Wheel/Daily Streak) */}
            <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <button
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  onChangeTab('missions');
                }}
                className="group flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-gradient-to-br from-[#121a28] to-[#0d1320] p-4 text-left transition hover:border-amber-300/35"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    <Target className="h-3.5 w-3.5" />
                    <span>Missões Diárias</span>
                  </div>
                  <div className="font-display mt-1 text-lg font-bold text-white">
                    {completedMissionsCount}/3 Concluídas
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {missionsBadge > 0
                      ? `${missionsBadge} recompensa(s) pronta(s) a resgatar!`
                      : 'Completa as 3 para abrir o Baú Diário'}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold ${
                    missionsBadge > 0
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-white/8 text-slate-200 group-hover:bg-white/14'
                  }`}
                >
                  {missionsBadge > 0 ? 'Resgatar' : 'Ver'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  onChangeTab('tour');
                }}
                className="group flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-gradient-to-br from-[#121a28] to-[#0d1320] p-4 text-left transition hover:border-amber-300/35"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                    <Map className="h-3.5 w-3.5" />
                    <span>Slot Tour • T{tourSeason}</span>
                  </div>
                  <div className="font-display mt-1 text-lg font-bold text-white">
                    {tourPct}% do Percurso
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-cyan-400"
                      style={{ width: `${tourPct}%` }}
                    />
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold ${
                    tourBadge > 0
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/8 text-slate-200 group-hover:bg-white/14'
                  }`}
                >
                  {tourBadge > 0 ? `${tourBadge} Pronta` : 'Mapa'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  onChangeTab('wheel');
                }}
                className="group flex items-center justify-between gap-3 rounded-2xl border border-amber-300/20 bg-gradient-to-br from-[#1b1725] via-[#131926] to-[#0d1320] p-4 text-left transition hover:border-amber-300/45"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    <Gift className="h-3.5 w-3.5" />
                    <span>Roda & Bónus Diário</span>
                  </div>
                  <div className="font-display mt-1 text-lg font-bold text-amber-100">
                    {wheelBadge > 0 ? 'Prémios Disponíveis!' : 'Roda da Fortuna'}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {canFreeWheelSpin()
                      ? '1 Giro Grátis pronto hoje + Streak 7 Dias'
                      : 'Gira extra com Diamantes ou vê o Streak'}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold ${
                    wheelBadge > 0
                      ? 'btn-candy-gold text-slate-950'
                      : 'bg-white/8 text-slate-200 group-hover:bg-white/14'
                  }`}
                >
                  Abrir
                </span>
              </button>
            </section>

            {/* Featured Hero Game — Sweet Bonanza 2500 */}
            <section className="relative overflow-hidden rounded-3xl border border-amber-300/20 bg-[#111826] shadow-2xl">
              <div className="grid items-stretch lg:grid-cols-12">
                {/* Hero Visual */}
                <div className="relative min-h-[240px] overflow-hidden lg:col-span-7 lg:min-h-[370px]">
                  <img
                    src={featured.thumbnail}
                    alt={featured.title}
                    className="h-full w-full object-cover transition duration-700 hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#111826] via-transparent to-black/25 lg:bg-gradient-to-r lg:from-transparent lg:via-[#111826]/25 lg:to-[#111826]" />
                  <div className="absolute left-4 top-4 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600/95 px-3 py-1 text-xs font-bold tracking-wide text-white shadow-lg">
                      <Flame className="h-3.5 w-3.5" />
                      EM DESTAQUE
                    </span>
                    <span className="rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-amber-200 backdrop-blur-md">
                      {featured.gridLabel}
                    </span>
                  </div>
                </div>

                {/* Hero Copy & CTA */}
                <div className="flex flex-col justify-between p-5 sm:p-7 lg:col-span-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
                        {featured.provider}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          audioManager.play('click');
                          toggleFavoriteGame(featured.id);
                        }}
                        className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                          favoriteGameIds.includes(featured.id)
                            ? 'border-rose-400/50 bg-rose-500/20 text-rose-300'
                            : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                        }`}
                        title="Favorito"
                        aria-label="Alternar Favorito"
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            favoriteGameIds.includes(featured.id) ? 'fill-rose-400' : ''
                          }`}
                        />
                      </button>
                    </div>
                    <h1 className="font-display mt-1.5 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                      {featured.title}
                    </h1>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                      Motor WebGL 3D com pagamentos Pay-Anywhere, cascatas musicais
                      contínuas, antecipação nos Scatters e Bombas até{' '}
                      <strong className="text-amber-300">2.500×</strong> — totalmente
                      ligado a Missões, XP VIP e Slot Tour!
                    </p>

                    <div className="mt-5 grid grid-cols-3 gap-2">
                      <div className="rounded-2xl border border-white/8 bg-[#0a0f18] px-3 py-2.5">
                        <div className="text-[10px] uppercase text-slate-400">RTP Real</div>
                        <div className="font-display mt-0.5 text-base font-bold text-emerald-300">
                          {featured.rtp.toFixed(2)}%
                        </div>
                      </div>
                      <div className="rounded-2xl border border-white/8 bg-[#0a0f18] px-3 py-2.5">
                        <div className="text-[10px] uppercase text-slate-400">Máximo</div>
                        <div className="font-display mt-0.5 text-base font-bold text-amber-300">
                          25.000×
                        </div>
                      </div>
                      <div className="rounded-2xl border border-white/8 bg-[#0a0f18] px-3 py-2.5">
                        <div className="text-[10px] uppercase text-slate-400">
                          Volatilidade
                        </div>
                        <div className="font-display mt-0.5 text-base font-bold text-rose-300">
                          {VOLATILITY_LABELS[featured.volatility]}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-2.5">
                    <button
                      id="hero-play-sweet-bonanza-btn"
                      type="button"
                      onClick={() => handleLaunch(featured)}
                      className="btn-candy-spin flex flex-1 items-center justify-center gap-2.5 rounded-2xl px-6 py-3.5 font-display text-lg font-bold text-slate-950"
                    >
                      <Play className="h-5 w-5 fill-slate-950" />
                      <span>Jogar Agora</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        audioManager.play('click');
                        onChangeTab('wheel');
                      }}
                      className="flex items-center gap-1.5 rounded-2xl border border-amber-300/25 bg-amber-400/10 px-4 py-3.5 text-xs font-bold text-amber-200 transition hover:bg-amber-400/20"
                    >
                      <Sparkles className="h-4 w-4" />
                      <span>Roda</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Modular Slot Catalog */}
            <section>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">
                    Catálogo de Slots
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400 sm:text-sm">
                    {totalSpins} rodadas jogadas • Recorde:{' '}
                    <strong className="text-emerald-300">{formatCoins(biggestWin)}</strong>
                  </p>
                </div>

                {/* Filter All / Favorites */}
                <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#101724] p-1">
                  <button
                    id="filter-slots-all"
                    type="button"
                    onClick={() => setSlotFilter('all')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      slotFilter === 'all'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Todas ({CASINO_GAMES.length})
                  </button>
                  <button
                    id="filter-slots-favorites"
                    type="button"
                    onClick={() => setSlotFilter('favorites')}
                    className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      slotFilter === 'favorites'
                        ? 'bg-rose-500 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Heart className="h-3.5 w-3.5" />
                    Favoritos ({favoriteGameIds.length})
                  </button>
                </div>
              </div>

              {visibleGames.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-[#101724] p-10 text-center">
                  <Heart className="mx-auto h-8 w-8 text-slate-500" />
                  <p className="mt-2 text-sm text-slate-300">
                    Ainda não tens slots nos Favoritos. Clica no coração em qualquer jogo!
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {visibleGames.map((game) => {
                    const isPlayable = game.status === 'playable';
                    const isFav = favoriteGameIds.includes(game.id);
                    return (
                      <article
                        key={game.id}
                        className={`group flex flex-col overflow-hidden rounded-3xl border transition duration-300 ${
                          isPlayable
                            ? 'border-amber-300/30 bg-[#111826] shadow-xl hover:-translate-y-1 hover:border-amber-300/60'
                            : 'border-white/8 bg-[#0f1522]/90'
                        }`}
                      >
                        <div className="relative aspect-[16/10] overflow-hidden bg-slate-900">
                          <img
                            src={game.thumbnail}
                            alt={game.title}
                            className={`h-full w-full object-cover transition duration-500 ${
                              isPlayable ? 'group-hover:scale-105' : 'grayscale-[35%] opacity-85'
                            }`}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#111826] via-transparent to-black/30" />

                          {/* Status Pill */}
                          <div className="absolute left-3 top-3">
                            {isPlayable ? (
                              <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow">
                                DISPONÍVEL
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-bold text-slate-200 backdrop-blur">
                                <Lock className="h-3 w-3" />
                                EM BREVE
                              </span>
                            )}
                          </div>

                          {/* Favorite Heart Toggle */}
                          <button
                            id={`fav-toggle-${game.id}`}
                            type="button"
                            onClick={() => {
                              audioManager.play('click');
                              toggleFavoriteGame(game.id);
                            }}
                            className={`absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-md transition ${
                              isFav
                                ? 'bg-rose-500/90 text-white shadow-lg'
                                : 'bg-black/55 text-slate-300 hover:bg-black/80 hover:text-white'
                            }`}
                            aria-label={`Favorito ${game.title}`}
                          >
                            <Heart className={`h-4 w-4 ${isFav ? 'fill-white' : ''}`} />
                          </button>

                          {/* RTP & Volatility Pills */}
                          <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold backdrop-blur ${VOLATILITY_STYLE[game.volatility]}`}
                            >
                              Vol. {VOLATILITY_LABELS[game.volatility]}
                            </span>
                            <span className="rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-bold text-amber-200 backdrop-blur">
                              RTP {game.rtp.toFixed(2)}%
                            </span>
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
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                                <Trophy className="h-3 w-3" />
                                {game.maxWinMultiplier.toLocaleString('pt-PT')}×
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
                                <span>Próximo Lançamento</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: MISSÕES DIÁRIAS & BOOSTERS */}
        {activeTab === 'missions' && <MissionsBoostersPanel />}

        {/* TAB 3: RODA DA FORTUNA, BÓNUS DIÁRIO & RECARGA 2H */}
        {activeTab === 'wheel' && <FortuneWheelPanel />}

        {/* TAB 4: SLOT TOUR */}
        {activeTab === 'tour' && <SlotTourPanel />}

        {/* TAB 5: PERFIL & VIP */}
        {activeTab === 'vip' && <VipProfilePanel />}
      </main>
    </div>
  );
}
