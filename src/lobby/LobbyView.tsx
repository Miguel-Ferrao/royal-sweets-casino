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
    <div className="neo-backdrop min-h-screen text-[#F8FAFC]">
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
        className="sticky top-[87px] z-30 border-b border-white/[0.08] bg-[#060913]/78 backdrop-blur-xl lg:top-[62px]"
      >
        <div className="mx-auto grid max-w-7xl grid-cols-6 gap-1 px-2 py-2 sm:flex sm:items-center sm:gap-1.5 sm:px-6">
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
                className={`relative flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition sm:flex-row sm:gap-2 sm:px-4 sm:py-2 sm:text-xs ${
                  active
                    ? 'border border-[#00E5FF]/40 bg-[#0D1730]/85 text-white shadow-[0_0_20px_rgba(0,229,255,0.14)]'
                    : 'border border-transparent text-[#8B95A5] hover:border-white/[0.08] hover:bg-white/[0.03] hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-[#00E5FF]' : 'text-[#8B95A5]'}`}
                />
                <span className="hidden sm:inline">{item.label}</span>
                <span className="truncate sm:hidden">{item.shortLabel}</span>
                {item.badge && item.badge > 0 ? (
                  <span className="tabular absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E5B84B] px-1 text-[9px] font-bold text-[#060913] shadow-[0_0_10px_rgba(229,184,75,0.45)] sm:static">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
          <ChallengeLink open={onChallenges} />
        </div>
      </nav>

      <main className="mx-auto max-w-7xl px-3 pb-16 pt-5 sm:px-6 sm:pt-7">
        {/* Clean Mission Completed Notification */}
        {missionToast && (
          <div
            id="lobby-mission-toast"
            className="neo-glass mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border-[#10B981]/40 px-4 py-3"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
              <div className="text-xs sm:text-sm">
                <span className="font-semibold text-white">Missão Concluída</span>
                <span className="mx-1.5 text-[#8B95A5]">•</span>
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
                className="btn-primary-emerald rounded-lg px-3 py-1.5 text-xs font-semibold"
              >
                Resgatar
              </button>
              <button
                type="button"
                onClick={dismissMissionToast}
                className="rounded-lg p-1 text-[#8B95A5] hover:bg-white/[0.06] hover:text-white"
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
            {/* Neo-Tech VIP Retention Strip */}
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {onOpenVault && (
                <button
                  id="lobby-vault-rakeback-card"
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    onOpenVault(rakebackBalance >= 0.01 ? 'rakeback' : 'vault');
                  }}
                  className="neo-glass group flex items-center justify-between gap-3 rounded-2xl border-[#E5B84B]/28 p-4 text-left transition hover:border-[#E5B84B]/55 hover:shadow-[0_12px_32px_rgba(229,184,75,0.10)]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#E5B84B]">
                      <Vault className="h-3.5 w-3.5 text-[#E5B84B]" />
                      <span>Cofre & Rakeback</span>
                    </div>
                    <div className="tabular mt-1 truncate text-base font-bold text-white">
                      {rakebackBalance >= 0.01
                        ? `+${formatCoins(rakebackBalance)}`
                        : formatCoins(vaultBalance)}
                    </div>
                    <div className="tabular mt-0.5 truncate text-xs text-[#8B95A5]">
                      {rakebackBalance >= 0.01
                        ? `Rakeback ${(currentVip.rakebackRate * 100).toFixed(1)}% pronto a resgatar`
                        : `VIP ${currentVip.name} • ${(currentVip.rakebackRate * 100).toFixed(1)}% Rakeback`}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      rakebackBalance >= 0.01
                        ? 'bg-[#10B981]/18 text-[#10B981] ring-1 ring-[#10B981]/45'
                        : 'border border-[#E5B84B]/30 bg-[#E5B84B]/12 text-[#E5B84B]'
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
                className="neo-glass group flex items-center justify-between gap-3 rounded-2xl p-4 text-left transition hover:border-[#00E5FF]/35 hover:shadow-[0_12px_32px_rgba(0,229,255,0.08)]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#00E5FF]/85">
                    <Target className="h-3.5 w-3.5 text-[#00E5FF]" />
                    <span>Missões Diárias</span>
                  </div>
                  <div className="tabular mt-1 text-base font-bold text-white">
                    {completedMissionsCount}/3 concluídas
                  </div>
                  <div className="mt-0.5 text-xs text-[#8B95A5]">
                    {missionsBadge > 0
                      ? `${missionsBadge} recompensa(s) por resgatar`
                      : 'Completa as 3 para abrir o Baú Diário'}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B95A5] transition group-hover:translate-x-0.5 group-hover:text-[#00E5FF]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  onChangeTab('tour');
                }}
                className="neo-glass group flex items-center justify-between gap-3 rounded-2xl p-4 text-left transition hover:border-[#8B5CF6]/40 hover:shadow-[0_12px_32px_rgba(139,92,246,0.09)]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A78BFA]">
                    <Map className="h-3.5 w-3.5 text-[#8B5CF6]" />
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
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8B95A5] transition group-hover:translate-x-0.5 group-hover:text-[#A78BFA]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  onChangeTab('wheel');
                }}
                className="neo-glass group flex items-center justify-between gap-3 rounded-2xl p-4 text-left transition hover:border-[#E5B84B]/42 hover:shadow-[0_12px_32px_rgba(229,184,75,0.09)]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#E5B84B]">
                    <Gift className="h-3.5 w-3.5 text-[#E5B84B]" />
                    <span>Roda & Streak Diário</span>
                  </div>
                  <div className="mt-1 text-base font-bold text-white">
                    {wheelBadge > 0 ? 'Bónus Disponível' : 'Roda da Fortuna'}
                  </div>
                  <div className="mt-0.5 text-xs text-[#8B95A5]">
                    {wheelFreeReady
                      ? '1 giro grátis disponível hoje'
                      : 'Giro extra com Diamantes e recarga 2h'}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    wheelBadge > 0
                      ? 'bg-[#E5B84B]/15 text-[#E5B84B] ring-1 ring-[#E5B84B]/40'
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
                    className="neo-glass group flex items-center justify-between gap-3 rounded-2xl border-[#00E5FF]/28 p-4 text-left transition hover:border-[#00E5FF]/55 hover:shadow-[0_12px_32px_rgba(0,229,255,0.10)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#00E5FF]/35 bg-[#00E5FF]/12 text-[#00E5FF]">
                        <Gem className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#00E5FF]">
                          Loja VIP de Diamantes
                        </div>
                        <div className="tabular mt-0.5 truncate text-sm font-bold text-white">
                          {diamonds} Diamantes
                          {bonusVouchers > 0
                            ? ` • ${bonusVouchers} Voucher${bonusVouchers > 1 ? 's' : ''}`
                            : ''}
                        </div>
                        <div className="truncate text-xs text-[#8B95A5]">
                          Boosters XP/Rakeback, Vouchers Grátis e Temas VIP
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-lg border border-[#00E5FF]/35 bg-[#00E5FF]/12 px-3 py-1 text-xs font-bold text-[#7DF9FF] transition group-hover:bg-[#00E5FF]/20">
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
                    className="neo-glass group flex items-center justify-between gap-3 rounded-2xl border-[#E5B84B]/28 p-4 text-left transition hover:border-[#E5B84B]/55 hover:shadow-[0_12px_32px_rgba(229,184,75,0.10)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5B84B]/35 bg-[#E5B84B]/12 text-[#E5B84B]">
                        <Trophy className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#E5B84B]">
                          <span>Hall of Fame & Conquistas</span>
                          {claimableAchievements > 0 && (
                            <span className="tabular rounded-full bg-[#10B981] px-1.5 py-0.5 text-[9px] font-extrabold text-[#060913]">
                              {claimableAchievements} por resgatar
                            </span>
                          )}
                        </div>
                        <div className="tabular mt-0.5 truncate text-sm font-bold text-white">
                          {bestMult > 0
                            ? `Melhor: ${bestMult >= 100 ? Math.round(bestMult) : bestMult.toFixed(1)}×`
                            : 'Top 10 Jogadas & 12 Troféus'}
                        </div>
                        <div className="truncate text-xs text-[#8B95A5]">
                          Recordes por slot e prémios permanentes em Diamantes
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#8B95A5] transition group-hover:translate-x-0.5 group-hover:text-[#E5B84B]" />
                  </button>
                )}
              </section>
            )}

            {/* Futuristic Luxury Editorial Featured Slot Hero */}
            <section className="neo-glass-cyan relative overflow-hidden rounded-2xl">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#00E5FF]/65 to-transparent" />
              <div className="grid items-stretch lg:grid-cols-12">
                <div className="relative min-h-[220px] overflow-hidden bg-[#060913] lg:col-span-7 lg:min-h-[340px]">
                  <img
                    src={featured.thumbnail}
                    alt={featured.title}
                    className="h-full w-full object-cover transition duration-700 hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#090E1C] via-[#090E1C]/20 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-[#090E1C]/35 lg:to-[#090E1C]" />
                  <div className="absolute left-4 top-4 flex items-center gap-2">
                    <span className="rounded-lg border border-[#E5B84B]/45 bg-[#060913]/82 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#E5B84B] backdrop-blur-md">
                      Destaque
                    </span>
                    <span className="rounded-lg border border-[#00E5FF]/30 bg-[#060913]/78 px-2.5 py-1 text-[10px] font-semibold text-[#00E5FF] backdrop-blur-md">
                      {featured.gridLabel}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col justify-between p-5 sm:p-7 lg:col-span-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#00E5FF]">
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
                            ? 'border-[#E5B84B]/45 bg-[#E5B84B]/12 text-[#E5B84B]'
                            : 'border-white/[0.1] bg-white/[0.03] text-[#8B95A5] hover:border-[#00E5FF]/35 hover:text-white'
                        }`}
                        aria-label="Alternar Favorito"
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            favoriteGameIds.includes(featured.id) ? 'fill-[#E5B84B]' : ''
                          }`}
                        />
                      </button>
                    </div>

                    <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                      {featured.title}
                    </h1>
                    <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
                      Até <span className="font-semibold text-white">200.704 Megaways</span>{' '}
                      em 6 rolos dinâmicos com cascatas Tumble,{' '}
                      <span className="font-semibold text-[#E5B84B]">Leão Wild até 40×</span>{' '}
                      e ecrã cinematográfico de{' '}
                      <span className="font-semibold text-white">7 Opções de Rodadas Grátis</span>.
                    </p>

                    <div className="mt-5 grid grid-cols-3 gap-2">
                      <div className="rounded-xl border border-[#00E5FF]/16 bg-[#060913]/75 px-3 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                          RTP
                        </div>
                        <div className="tabular mt-0.5 text-sm font-bold text-[#00E5FF]">
                          {featured.rtp.toFixed(2)}%
                        </div>
                      </div>
                      <div className="rounded-xl border border-[#E5B84B]/22 bg-[#060913]/75 px-3 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                          Prémio Máx.
                        </div>
                        <div className="tabular mt-0.5 text-sm font-bold text-[#E5B84B]">
                          {featured.maxWinMultiplier.toLocaleString('pt-PT')}×
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-[#060913]/75 px-3 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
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
                      className="btn-primary-emerald flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold"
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
                  <p className="tabular mt-0.5 text-xs text-[#8B95A5]">
                    {totalSpins} rodadas • Maior prémio:{' '}
                    <span className="font-semibold text-[#E5B84B]">{formatCoins(biggestWin)}</span>
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-xl border border-white/[0.09] bg-[#0A1020]/85 p-1 backdrop-blur-md">
                  <button
                    id="filter-slots-all"
                    type="button"
                    onClick={() => setSlotFilter('all')}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      slotFilter === 'all'
                        ? 'border border-[#00E5FF]/35 bg-[#0D1730] text-white'
                        : 'text-[#8B95A5] hover:text-white'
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
                        ? 'border border-[#E5B84B]/40 bg-[#1B1710] text-[#E5B84B]'
                        : 'text-[#8B95A5] hover:text-white'
                    }`}
                  >
                    <Heart className="h-3 w-3" />
                    Favoritos ({favoriteGameIds.length})
                  </button>
                </div>
              </div>

              {visibleGames.length === 0 ? (
                <div className="neo-glass rounded-2xl p-10 text-center">
                  <Heart className="mx-auto h-7 w-7 text-[#8B95A5]" />
                  <p className="mt-2 text-sm text-[#8B95A5]">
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
                        <div className="relative aspect-[16/10] overflow-hidden bg-[#060913]">
                          <img
                            src={game.thumbnail}
                            alt={game.title}
                            className={`h-full w-full object-cover transition duration-500 ${
                              isPlayable ? 'group-hover:scale-[1.05]' : 'grayscale-[45%]'
                            }`}
                          />
                          {/* Clean obsidian bottom scrim */}
                          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#060913]/95 via-[#060913]/40 to-transparent" />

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
                                ? 'border-[#E5B84B]/55 bg-[#060913]/80 text-[#E5B84B]'
                                : 'border-white/[0.14] bg-[#060913]/65 text-[#CBD5E1] opacity-85 hover:border-[#00E5FF]/40 hover:opacity-100'
                            }`}
                            aria-label={`Favorito ${game.title}`}
                          >
                            <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-[#E5B84B]' : ''}`} />
                          </button>

                          {!isPlayable && (
                            <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-md border border-white/[0.12] bg-[#060913]/82 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8] backdrop-blur">
                              <Lock className="h-2.5 w-2.5" />
                              Em Breve
                            </span>
                          )}

                          {/* Minimalist bottom metadata */}
                          <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[11px] font-medium">
                            <span className="text-[#CBD5E1]">
                              Vol. {VOLATILITY_LABELS[game.volatility]}
                            </span>
                            <span className="tabular font-semibold text-[#00E5FF]">
                              RTP {game.rtp.toFixed(2)}%
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-1 flex-col justify-between p-4">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-bold text-white">{game.title}</h3>
                              <span className="tabular rounded-md border border-[#E5B84B]/25 bg-[#E5B84B]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#E5B84B]">
                                {game.maxWinMultiplier.toLocaleString('pt-PT')}×
                              </span>
                            </div>
                            <p className="mt-1.5 text-xs leading-relaxed text-[#8B95A5]">
                              {game.subtitle}
                            </p>
                          </div>

                          <div className="mt-4">
                            {isPlayable ? (
                              <button
                                id={`lobby-card-play-${game.id}`}
                                type="button"
                                onClick={() => handleLaunch(game)}
                                className="btn-primary-emerald flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold"
                              >
                                <Play className="h-3.5 w-3.5 fill-current" />
                                <span>Jogar</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled
                                className="flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-white/[0.06] bg-white/[0.02] py-2.5 text-xs font-medium text-[#8B95A5]"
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
    </div>
  );
}
