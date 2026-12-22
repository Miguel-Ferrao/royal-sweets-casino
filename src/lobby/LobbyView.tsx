import { ChallengeLink } from './components/Challenges';
import {
  CheckCircle2,
  ChevronRight,
  Crown,
  Gamepad2,
  Gem,
  Gift,
  Heart,
  Lock,
  Map,
  Play,
  Sparkles,
  Target,
  Trophy,
  Vault,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { audioManager } from '../core/audio/audioManager';
import { useProgressionStore } from '../core/progression/progressionStore';
import { SLOT_TOUR_STAGES } from '../core/progression/slotTourConfig';
import { getVipTierForXp } from '../core/progression/vipConfig';
import { ACHIEVEMENTS_CATALOG } from '../core/progression/vipEconomyConfig';
import {
  CASINO_GAMES,
  formatCoins,
  type SlotGameMeta,
} from '../core/types/game';
import { useWalletStore } from '../core/wallet/walletStore';
import { FortuneWheelPanel } from './components/FortuneWheelPanel';
import { GlobalHeader } from './components/GlobalHeader';
import { MissionsBoostersPanel } from './components/MissionsBoostersPanel';
import type { RecordsModalTab } from './components/RecordsAchievementsModal';
import { SlotTourPanel } from './components/SlotTourPanel';
import { VipProfilePanel } from './components/VipProfilePanel';
import type { VipShopTab } from './components/VipShopModal';
import type { VipVaultModalTab } from './components/VipVaultModal';

export type LobbyTab = 'slots' | 'missions' | 'wheel' | 'tour' | 'vip';

interface LobbyViewProps {
  activeTab: LobbyTab;
  onChangeTab: (tab: LobbyTab) => void;
  onSelectGame: (game: SlotGameMeta) => void;
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onOpenAccount?: () => void;
  onOpenVault?: (tab?: VipVaultModalTab) => void;
  onOpenShop?: (tab?: VipShopTab) => void;
  onChallenges: () => void;
  onOpenRecords?: (tab?: RecordsModalTab) => void;
}

const VOLATILITY_LABELS: Record<SlotGameMeta['volatility'], string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  extreme: 'Muito Alta',
};

export function LobbyView({
  activeTab,
  onChangeTab,
  onSelectGame,
  onOpenRefill,
  onOpenHistory,
  onOpenAccount,
  onOpenVault,
  onOpenShop,
  onChallenges,
  onOpenRecords,
}: LobbyViewProps) {
  const biggestWin = useWalletStore((s) => s.biggestWin);
  const totalSpins = useWalletStore((s) => s.totalSpins);
  const diamonds = useWalletStore((s) => s.diamonds);
  const vaultBalance = useWalletStore((s) => s.vaultBalance);
  const rakebackBalance = useWalletStore((s) => s.rakebackBalance);
  const level = useProgressionStore((s) => s.level);
  const totalXp = useProgressionStore((s) => s.totalXp);
  const currentVip = getVipTierForXp(totalXp, level);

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
  const bonusVouchers = useProgressionStore((s) => s.bonusVouchers);
  const records = useProgressionStore((s) => s.records);
  const achievements = useProgressionStore((s) => s.achievements);

  const [slotFilter, setSlotFilter] = useState<'all' | 'favorites'>('all');

  const claimableAchievements = ACHIEVEMENTS_CATALOG.filter((def) => {
    const st = achievements[def.id];
    return Boolean(st && st.unlockedAt && !st.claimed);
  }).length;
  const bestMult = Math.max(
    0,
    ...(records.topWins ?? []).map((w) => w.multiplier),
    ...Object.values(records.perSlot ?? {}).map((s) => s.bestMultiplier)
  );

  // Highlight our newest flagship 5 Lions Megaways in the editorial hero, alongside Sugar Rush 1000 & Sweet Bonanza 2500
  const featured = CASINO_GAMES[2] ?? CASINO_GAMES[0];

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
    const track =
      game.id === 'power-of-merlin-megaways'
        ? 'merlin'
        : game.id === 'zeus-vs-hades'
          ? 'zeus-olympus'
          : game.id === 'le-bandit'
            ? 'le-bandit'
            : game.id === '5-lions-megaways'
              ? 'five-lions'
              : game.id === 'sugar-rush-1000'
                ? 'sugar-rush'
                : 'sweet-bonanza';
    audioManager.enterSlotAudio(track);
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
      label: 'Missões',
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
    { id: 'vip', label: 'Perfil / VIP', shortLabel: 'VIP', icon: Crown },
  ];

  return (
    <div className="neo-backdrop min-h-screen text-ink">
      <div className="sticky top-0 z-40">
        <GlobalHeader
          onOpenRefill={onOpenRefill}
          onOpenHistory={onOpenHistory}
          onOpenAccount={onOpenAccount}
          onOpenVault={onOpenVault}
          onOpenShop={onOpenShop}
          onOpenRecords={onOpenRecords}
          onGoHome={() => onChangeTab('slots')}
          onOpenVip={() => onChangeTab('vip')}
        />

        {/* Futuristic Luxury Glass Navigation Strip */}
        <nav
          aria-label="Navegação do Casino"
          className="border-b border-edge bg-night/95 backdrop-blur-xl"
        >
          <div className="mx-auto grid max-w-7xl grid-cols-6 gap-1 px-2 py-2 lg:flex lg:items-center lg:gap-1.5 lg:px-6">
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
                  className={`relative flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition lg:flex-row lg:gap-2 lg:px-4 lg:py-2 lg:text-xs ${
                    active
                      ? 'border border-coral/40 bg-panel/85 text-white shadow-[0_0_20px_rgba(58,12,163,0.14)]'
                      : 'border border-transparent text-muted hover:border-white/[0.08] hover:bg-white/[0.03] hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-coral' : 'text-muted'}`}
                  />
                  <span className="hidden lg:inline">{item.label}</span>
                  <span className="truncate lg:hidden">{item.shortLabel}</span>
                  {item.badge && item.badge > 0 ? (
                    <span className="tabular absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-reward px-1 text-[9px] font-bold text-night shadow-[0_0_10px_rgba(242,166,84,0.45)] lg:static">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
            <ChallengeLink open={onChallenges} />
          </div>
        </nav>
      </div>

      <main className="mx-auto max-w-7xl px-3 pb-16 pt-5 sm:px-6 sm:pt-7">
        {/* Clean Mission Completed Notification */}
        {missionToast && (
          <div
            id="lobby-mission-toast"
            className="neo-glass mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border-reward/40 px-4 py-3"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-reward" />
              <div className="text-xs sm:text-sm">
                <span className="font-semibold text-white">Missão Concluída</span>
                <span className="mx-1.5 text-muted">•</span>
                <span className="text-[#CBD5E1]">{missionToast.title}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const res = claimMission(missionToast.uid);
                  if (res.ok) audioManager.play('free_spins_trigger');
                }}
                className="btn-action rounded-lg px-3 py-1.5 text-xs font-semibold"
              >
                Resgatar
              </button>
              <button
                type="button"
                onClick={dismissMissionToast}
                className="rounded-lg p-1 text-muted hover:bg-white/[0.06] hover:text-white"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: SLOTS CATALOG */}
        {activeTab === 'slots' && (
          <div className="space-y-7">
            <ChallengeLink open={onChallenges} banner />
            {/* VIP shortcuts */}
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {onOpenVault && (
                <button
                  id="lobby-vault-rakeback-card"
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    onOpenVault(rakebackBalance >= 0.01 ? 'rakeback' : 'vault');
                  }}
                  className="neo-glass group flex items-center justify-between gap-3 rounded-2xl border-reward/28 p-4 text-left transition hover:border-reward/55 hover:shadow-[0_12px_32px_rgba(242,166,84,0.10)]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-reward">
                      <Vault className="h-3.5 w-3.5 text-reward" />
                      <span>Cofre & Rakeback</span>
                    </div>
                    <div className="tabular mt-1 truncate text-base font-bold text-white">
                      {rakebackBalance >= 0.01
                        ? `+${formatCoins(rakebackBalance)}`
                        : formatCoins(vaultBalance)}
                    </div>
                    <div className="tabular mt-0.5 truncate text-xs text-muted">
                      {rakebackBalance >= 0.01
                        ? `Rakeback ${(currentVip.rakebackRate * 100).toFixed(1)}% pronto a resgatar`
                        : `VIP ${currentVip.name} • ${(currentVip.rakebackRate * 100).toFixed(1)}% Rakeback`}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      rakebackBalance >= 0.01
                        ? 'bg-reward/18 text-reward ring-1 ring-reward/45'
                        : 'border border-reward/30 bg-reward/12 text-reward'
                    }`}
                  >
                    {rakebackBalance >= 0.01 ? 'Resgatar' : 'Cofre'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  onChangeTab('missions');
                }}
                className="neo-glass group flex items-center justify-between gap-3 rounded-2xl p-4 text-left transition hover:border-coral/35 hover:shadow-[0_12px_32px_rgba(58,12,163,0.08)]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-coral/85">
                    <Target className="h-3.5 w-3.5 text-coral" />
                    <span>Missões Diárias</span>
                  </div>
                  <div className="tabular mt-1 text-base font-bold text-white">
                    {completedMissionsCount}/3 concluídas
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {missionsBadge > 0
                      ? `${missionsBadge} recompensa(s) por resgatar`
                      : 'Completa as 3 para abrir o Baú Diário'}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-coral" />
              </button>

              <button
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  onChangeTab('tour');
                }}
                className="neo-glass group flex items-center justify-between gap-3 rounded-2xl p-4 text-left transition hover:border-coral/40 hover:shadow-[0_12px_32px_rgba(58,12,163,0.09)]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-coral">
                    <Map className="h-3.5 w-3.5 text-coral" />
                    <span>Slot Tour • Temporada {tourSeason}</span>
                  </div>
                  <div className="tabular mt-1 text-base font-bold text-white">
                    {tourPct}% completo
                  </div>
                  <div className="neo-xp-track mt-2 h-1.5 overflow-hidden rounded-full">
                    <div
                      className="neo-xp-fill h-full rounded-full"
                      style={{ width: `${Math.max(4, tourPct)}%` }}
                    />
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-coral" />
              </button>

              <button
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  onChangeTab('wheel');
                }}
                className="neo-glass group flex items-center justify-between gap-3 rounded-2xl p-4 text-left transition hover:border-reward/42 hover:shadow-[0_12px_32px_rgba(242,166,84,0.09)]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-reward">
                    <Gift className="h-3.5 w-3.5 text-reward" />
                    <span>Roda & Streak Diário</span>
                  </div>
                  <div className="mt-1 text-base font-bold text-white">
                    {wheelBadge > 0 ? 'Bónus Disponível' : 'Roda da Fortuna'}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {wheelFreeReady
                      ? '1 giro grátis disponível hoje'
                      : 'Giro extra com Diamantes e recarga 2h'}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    wheelBadge > 0
                      ? 'bg-reward/15 text-reward ring-1 ring-reward/40'
                      : 'border border-white/[0.08] bg-white/[0.04] text-[#CBD5E1]'
                  }`}
                >
                  Abrir
                </span>
              </button>
            </section>

            {/* Phase 2 Quick Access: VIP Diamond Shop + Hall of Fame & Conquistas */}
            {(onOpenShop || onOpenRecords) && (
              <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {onOpenShop && (
                  <button
                    id="lobby-vip-shop-card"
                    type="button"
                    onClick={() => {
                      audioManager.play('click');
                      onOpenShop('boosters');
                    }}
                    className="neo-glass group flex items-center justify-between gap-3 rounded-2xl border-coral/28 p-4 text-left transition hover:border-coral/55 hover:shadow-[0_12px_32px_rgba(58,12,163,0.10)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-coral/35 bg-coral/12 text-coral">
                        <Gem className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-coral">
                          Loja VIP de Diamantes
                        </div>
                        <div className="tabular mt-0.5 truncate text-sm font-bold text-white">
                          {diamonds} Diamantes
                          {bonusVouchers > 0
                            ? ` • ${bonusVouchers} Voucher${bonusVouchers > 1 ? 's' : ''}`
                            : ''}
                        </div>
                        <div className="truncate text-xs text-muted">
                          Boosters XP/Rakeback, Vouchers Grátis e Temas VIP
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-lg border border-coral/35 bg-coral/12 px-3 py-1 text-xs font-bold text-coral transition group-hover:bg-coral/20">
                      Loja
                    </span>
                  </button>
                )}

                {onOpenRecords && (
                  <button
                    id="lobby-records-card"
                    type="button"
                    onClick={() => {
                      audioManager.play('click');
                      onOpenRecords(
                        claimableAchievements > 0 ? 'achievements' : 'records'
                      );
                    }}
                    className="neo-glass group flex items-center justify-between gap-3 rounded-2xl border-reward/28 p-4 text-left transition hover:border-reward/55 hover:shadow-[0_12px_32px_rgba(242,166,84,0.10)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-reward/35 bg-reward/12 text-reward">
                        <Trophy className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-reward">
                          <span>Hall of Fame & Conquistas</span>
                          {claimableAchievements > 0 && (
                            <span className="tabular rounded-full bg-reward px-1.5 py-0.5 text-[9px] font-extrabold text-night">
                              {claimableAchievements} por resgatar
                            </span>
                          )}
                        </div>
                        <div className="tabular mt-0.5 truncate text-sm font-bold text-white">
                          {bestMult > 0
                            ? `Melhor: ${bestMult >= 100 ? Math.round(bestMult) : bestMult.toFixed(1)}×`
                            : 'Top 10 Jogadas & 12 Troféus'}
                        </div>
                        <div className="truncate text-xs text-muted">
                          Recordes por slot e prémios permanentes em Diamantes
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-reward" />
                  </button>
                )}
              </section>
            )}

            {/* Futuristic Luxury Editorial Featured Slot Hero */}
            <section className="neo-glass-cyan relative overflow-hidden rounded-2xl">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-coral/65 to-transparent" />
              <div className="grid items-stretch lg:grid-cols-12">
                <div className="relative min-h-[220px] overflow-hidden bg-night lg:col-span-7 lg:min-h-[340px]">
                  <img
                    src={featured.thumbnail}
                    alt={featured.title}
                    className="h-full w-full object-cover transition duration-700 hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-panel via-panel/20 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-panel/35 lg:to-panel" />
                  <div className="absolute left-4 top-4 flex items-center gap-2">
                    <span className="rounded-lg border border-reward/45 bg-night/82 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-reward backdrop-blur-md">
                      Destaque
                    </span>
                    <span className="rounded-lg border border-coral/30 bg-night/78 px-2.5 py-1 text-[10px] font-semibold text-coral backdrop-blur-md">
                      {featured.gridLabel}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col justify-between p-5 sm:p-7 lg:col-span-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-coral">
                        {featured.provider}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          audioManager.play('click');
                          toggleFavoriteGame(featured.id);
                        }}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                          favoriteGameIds.includes(featured.id)
                            ? 'border-reward/45 bg-reward/12 text-reward'
                            : 'border-white/[0.1] bg-white/[0.03] text-muted hover:border-coral/35 hover:text-white'
                        }`}
                        aria-label="Alternar Favorito"
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            favoriteGameIds.includes(featured.id) ? 'fill-reward' : ''
                          }`}
                        />
                      </button>
                    </div>

                    <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                      {featured.title}
                    </h1>
                    <p className="mt-2 text-sm leading-relaxed text-muted">
                      Até <span className="font-semibold text-white">200.704 Megaways</span>{' '}
                      em 6 rolos dinâmicos com cascatas Tumble,{' '}
                      <span className="font-semibold text-reward">Leão Wild até 40×</span>{' '}
                      e ecrã cinematográfico de{' '}
                      <span className="font-semibold text-white">7 Opções de Rodadas Grátis</span>.
                    </p>

                    <div className="mt-5 grid grid-cols-3 gap-2">
                      <div className="rounded-xl border border-coral/16 bg-night/75 px-3 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
                          RTP
                        </div>
                        <div className="tabular mt-0.5 text-sm font-bold text-coral">
                          {featured.rtp.toFixed(2)}%
                        </div>
                      </div>
                      <div className="rounded-xl border border-reward/22 bg-night/75 px-3 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
                          Prémio Máx.
                        </div>
                        <div className="tabular mt-0.5 text-sm font-bold text-reward">
                          {featured.maxWinMultiplier.toLocaleString('pt-PT')}×
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-night/75 px-3 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
                          Volatilidade
                        </div>
                        <div className="mt-0.5 text-sm font-bold text-white">
                          {VOLATILITY_LABELS[featured.volatility]}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex items-center gap-2.5">
                    <button
                      id="hero-play-featured-btn"
                      type="button"
                      onClick={() => handleLaunch(featured)}
                      className="btn-action flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Jogar Agora</span>
                    </button>
                    <button
                      id="hero-play-sugar-rush-btn"
                      type="button"
                      onClick={() => handleLaunch(CASINO_GAMES[1])}
                      className="btn-vip-surface rounded-xl px-4 py-3 text-xs font-semibold"
                    >
                      Sugar Rush 1000
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Futuristic Luxury Slot Catalog */}
            <section>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                    Catálogo de Slots
                  </h2>
                  <p className="tabular mt-0.5 text-xs text-muted">
                    {totalSpins} rodadas • Maior prémio:{' '}
                    <span className="font-semibold text-reward">{formatCoins(biggestWin)}</span>
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-xl border border-white/[0.09] bg-night/85 p-1 backdrop-blur-md">
                  <button
                    id="filter-slots-all"
                    type="button"
                    onClick={() => setSlotFilter('all')}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      slotFilter === 'all'
                        ? 'border border-coral/35 bg-panel text-white'
                        : 'text-muted hover:text-white'
                    }`}
                  >
                    Todas ({CASINO_GAMES.length})
                  </button>
                  <button
                    id="filter-slots-favorites"
                    type="button"
                    onClick={() => setSlotFilter('favorites')}
                    className={`flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      slotFilter === 'favorites'
                        ? 'border border-reward/40 bg-panel text-reward'
                        : 'text-muted hover:text-white'
                    }`}
                  >
                    <Heart className="h-3 w-3" />
                    Favoritos ({favoriteGameIds.length})
                  </button>
                </div>
              </div>

              {visibleGames.length === 0 ? (
                <div className="neo-glass rounded-2xl p-10 text-center">
                  <Heart className="mx-auto h-7 w-7 text-muted" />
                  <p className="mt-2 text-sm text-muted">
                    Ainda não tens jogos nos favoritos.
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
                        className={`group flex flex-col overflow-hidden rounded-2xl ${
                          isPlayable
                            ? 'neo-slot-card'
                            : 'neo-glass opacity-70'
                        }`}
                      >
                        <div className="relative aspect-[16/10] overflow-hidden bg-night">
                          <img
                            src={game.thumbnail}
                            alt={game.title}
                            className={`h-full w-full object-cover transition duration-500 ${
                              isPlayable ? 'group-hover:scale-[1.05]' : 'grayscale-[45%]'
                            }`}
                          />
                          {/* Thumbnail scrim */}
                          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-night/95 via-night/40 to-transparent" />

                          {/* Top-right Minimalist Favorite Toggle */}
                          <button
                            id={`fav-toggle-${game.id}`}
                            type="button"
                            onClick={() => {
                              audioManager.play('click');
                              toggleFavoriteGame(game.id);
                            }}
                            className={`absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-lg border backdrop-blur-md transition ${
                              isFav
                                ? 'border-reward/55 bg-night/80 text-reward'
                                : 'border-white/[0.14] bg-night/65 text-[#CBD5E1] opacity-85 hover:border-coral/40 hover:opacity-100'
                            }`}
                            aria-label={`Favorito ${game.title}`}
                          >
                            <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-reward' : ''}`} />
                          </button>

                          {!isPlayable && (
                            <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-md border border-white/[0.12] bg-night/82 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted backdrop-blur">
                              <Lock className="h-2.5 w-2.5" />
                              Em Breve
                            </span>
                          )}

                          {/* Minimalist bottom metadata */}
                          <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[11px] font-medium">
                            <span className="text-[#CBD5E1]">
                              Vol. {VOLATILITY_LABELS[game.volatility]}
                            </span>
                            <span className="tabular font-semibold text-coral">
                              RTP {game.rtp.toFixed(2)}%
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-1 flex-col justify-between p-4">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-bold text-white">{game.title}</h3>
                              <span className="tabular rounded-md border border-reward/25 bg-reward/10 px-1.5 py-0.5 text-[10px] font-bold text-reward">
                                {game.maxWinMultiplier.toLocaleString('pt-PT')}×
                              </span>
                            </div>
                            <p className="mt-1.5 text-xs leading-relaxed text-muted">
                              {game.subtitle}
                            </p>
                          </div>

                          <div className="mt-4">
                            {isPlayable ? (
                              <button
                                id={`lobby-card-play-${game.id}`}
                                type="button"
                                onClick={() => handleLaunch(game)}
                                className="btn-action flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold"
                              >
                                <Play className="h-3.5 w-3.5 fill-current" />
                                <span>Jogar</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled
                                className="flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-white/[0.06] bg-white/[0.02] py-2.5 text-xs font-medium text-muted"
                              >
                                <Lock className="h-3 w-3" />
                                <span>Em Desenvolvimento</span>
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

        {activeTab === 'missions' && <MissionsBoostersPanel />}
        {activeTab === 'wheel' && <FortuneWheelPanel />}
        {activeTab === 'tour' && <SlotTourPanel />}
        {activeTab === 'vip' && <VipProfilePanel onOpenVault={onOpenVault} />}
      </main>
      <footer className="border-t border-edge px-5 py-7 text-center text-xs leading-6 text-muted">
        <strong className="font-semibold text-ink">© 2026 Ferrão Play</strong> • Entertainment by Ferrão Soluções.{' '}
        Todos os direitos reservados. Jogo virtual para fins recreativos.
      </footer>
    </div>
  );
}
