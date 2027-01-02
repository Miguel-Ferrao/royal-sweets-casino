import { ChallengeLink } from './components/Challenges';
import {
  ChevronRight,
  Heart,
  Lock,
  Play,
} from 'lucide-react';
import { useState } from 'react';
import { audioManager, bgmTrackForGame } from '../core/audio/audioManager';
import { formatIntPt, formatMultiplierPt, formatPercentPt, pluralPt } from '../core/formatPt';
import { useProgressionStore } from '../core/progression/progressionStore';
import { getVipTierForXp } from '../core/progression/vipConfig';
import { ACHIEVEMENTS_CATALOG } from '../core/progression/vipEconomyConfig';
import {
  CASINO_GAMES,
  formatCompactCoins,
  type SlotGameMeta,
} from '../core/types/game';
import {
  CrownVipIcon,
  DiamondIcon,
  FortuneWheelIcon,
  MissionsIcon,
  OriginalsIcon,
  SlotsIcon,
  TrophyIcon,
  VaultIcon,
  type CasinoIconProps,
} from '../core/ui/CasinoIcons';
import { NotificationBadge, StatusPill } from '../core/ui/NotificationBadge';
import { useWalletStore } from '../core/wallet/walletStore';
import { FortuneWheelPanel } from './components/FortuneWheelPanel';
import { GlobalHeader } from './components/GlobalHeader';
import { MissionsBoostersPanel } from './components/MissionsBoostersPanel';
import type { RecordsModalTab } from './components/RecordsAchievementsModal';
import { VipProfilePanel } from './components/VipProfilePanel';
import type { VipShopTab } from './components/VipShopModal';
import type { VipVaultModalTab } from './components/VipVaultModal';

export type LobbyTab = 'slots' | 'originals' | 'missions' | 'wheel' | 'vip';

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
  'medium-high': 'Média-Alta',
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
  const canClaimDailyStreak = useProgressionStore((s) => s.canClaimDailyStreak);
  const remaining = useProgressionStore((s) => s.freeRemaining());
  const lastDailyClaimDate = useProgressionStore((s) => s.lastDailyClaimDate);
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

  const wheelFreeReady = remaining > 0;
  const streakReady = lastDailyClaimDate !== undefined && canClaimDailyStreak();
  const wheelBadge = remaining + (streakReady ? 1 : 0);

  const completedMissionsCount = missions.filter((m) => m.completed).length;
  const hasRakebackReady = Number(rakebackBalance) >= 0.01;

  const originals = activeTab === 'originals';
  const catalog = CASINO_GAMES.filter((game) => (game.provider === 'Ferrão Originals') === originals);
  const favorites = catalog.filter((game) => favoriteGameIds.includes(game.id));
  const visibleGames = slotFilter === 'favorites' ? favorites : catalog;

  const handleLaunch = (game: SlotGameMeta) => {
    if (game.status !== 'playable') return;
    const track = bgmTrackForGame(game.id);
    if (track) audioManager.enterSlotAudio(track);
    audioManager.play('click');
    onSelectGame(game);
  };

  const navItems: {
    id: LobbyTab;
    label: string;
    shortLabel: string;
    icon: (props: CasinoIconProps) => React.JSX.Element;
    badge?: number;
  }[] = [
    { id: 'slots', label: 'Slots', shortLabel: 'Slots', icon: SlotsIcon },
    { id: 'originals', label: 'Originals', shortLabel: 'Originals', icon: OriginalsIcon },
    {
      id: 'missions',
      label: 'Missões',
      shortLabel: 'Missões',
      icon: MissionsIcon,
      badge: missionsBadge,
    },
    {
      id: 'wheel',
      label: 'Roda da Fortuna',
      shortLabel: 'Roda',
      icon: FortuneWheelIcon,
      badge: wheelBadge,
    },
    { id: 'vip', label: 'Perfil / VIP', shortLabel: 'VIP', icon: CrownVipIcon },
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

        {/* Refined Luxury Glass Navigation Strip */}
        <nav
          aria-label="Navegação do Casino"
          className="border-b border-white/[0.08] bg-night/95 backdrop-blur-xl"
        >
          <div className="mx-auto grid max-w-7xl grid-cols-6 gap-1 px-1.5 py-2 lg:flex lg:items-center lg:gap-1.5 lg:px-6">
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
                  className={`relative flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[10px] font-semibold transition lg:flex-row lg:gap-2 lg:px-4 lg:py-2 lg:text-xs ${
                    active
                      ? 'border border-coral/40 bg-panel/90 text-white shadow-[0_4px_18px_rgba(255,94,75,0.12)]'
                      : 'border border-transparent text-muted hover:border-white/[0.08] hover:bg-white/[0.04] hover:text-white'
                  }`}
                >
                  <span className="relative inline-flex items-center justify-center">
                    <Icon
                      size={17}
                      active={active}
                      className={active ? 'text-coral' : 'text-[#94A3B8]'}
                    />
                    {item.badge && item.badge > 0 ? (
                      <NotificationBadge
                        count={item.badge}
                        tone="gold"
                        cutout={active ? 'panel' : 'night'}
                        className="inline-flex lg:hidden"
                      />
                    ) : null}
                  </span>
                  <span className="hidden lg:inline">{item.label}</span>
                  <span className="truncate lg:hidden">{item.shortLabel}</span>
                  {item.badge && item.badge > 0 ? (
                    <NotificationBadge
                      count={item.badge}
                      tone="gold"
                      cutout="none"
                      placement="inline"
                      className="hidden lg:inline-flex"
                    />
                  ) : null}
                </button>
              );
            })}
            <ChallengeLink open={onChallenges} />
          </div>
        </nav>
      </div>

      <main className="mx-auto max-w-7xl px-3 pb-16 pt-5 sm:px-6 sm:pt-7">
        {/* TAB 1: SLOTS CATALOG */}
        {(activeTab === 'slots' || originals) && (
          <div className="space-y-6">
            {!originals && (
              <>
                <ChallengeLink open={onChallenges} banner />

                {/* VIP & Daily Progress Quick-Access Row */}
                <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {onOpenVault && (
                    <button
                      id="lobby-vault-rakeback-card"
                      type="button"
                      onClick={() => {
                        audioManager.play('click');
                        onOpenVault(hasRakebackReady ? 'rakeback' : 'vault');
                      }}
                      className="neo-glass group flex items-center justify-between gap-3 rounded-2xl border-white/[0.09] p-4 text-left transition hover:border-reward/50 hover:shadow-[0_12px_32px_rgba(242,166,84,0.10)]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-reward/30 bg-reward/12 text-reward">
                          <VaultIcon size={20} active={hasRakebackReady} />
                          {hasRakebackReady && (
                            <NotificationBadge dot tone="gold" cutout="panel" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-reward">
                            Cofre & Rakeback
                          </div>
                          <div className="tabular mt-0.5 truncate text-base font-bold text-white">
                            {hasRakebackReady
                              ? `+${formatCompactCoins(rakebackBalance)}`
                              : formatCompactCoins(vaultBalance)}
                          </div>
                          <div className="tabular mt-0.5 truncate text-xs text-muted">
                            {hasRakebackReady
                              ? `Rakeback ${formatPercentPt(currentVip.rakebackRate, 1)} pronto a resgatar`
                              : `VIP ${currentVip.name} · ${formatPercentPt(currentVip.rakebackRate, 1)} Rakeback`}
                          </div>
                        </div>
                      </div>
                      <StatusPill tone="gold" solid={hasRakebackReady}>
                        {hasRakebackReady ? 'Resgatar' : 'Cofre'}
                      </StatusPill>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      audioManager.play('click');
                      onChangeTab('missions');
                    }}
                    className="neo-glass group flex items-center justify-between gap-3 rounded-2xl border-white/[0.09] p-4 text-left transition hover:border-coral/45 hover:shadow-[0_12px_32px_rgba(255,94,75,0.09)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-coral/30 bg-coral/12 text-coral">
                        <MissionsIcon size={20} active={missionsBadge > 0} />
                        <NotificationBadge count={missionsBadge} tone="gold" cutout="panel" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-coral">
                          Missões Diárias
                        </div>
                        <div className="tabular mt-0.5 truncate text-base font-bold text-white">
                          {completedMissionsCount}/3 concluídas
                        </div>
                        <div className="mt-0.5 truncate text-xs text-muted">
                          {missionsBadge > 0
                            ? `${pluralPt(missionsBadge, 'recompensa', 'recompensas')} por resgatar`
                            : 'Completa as 3 para abrir o Baú Diário'}
                        </div>
                      </div>
                    </div>
                    {missionsBadge > 0 ? (
                      <StatusPill tone="coral" solid>
                        Resgatar
                      </StatusPill>
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-coral" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      audioManager.play('click');
                      onChangeTab('wheel');
                    }}
                    className="neo-glass group flex items-center justify-between gap-3 rounded-2xl border-white/[0.09] p-4 text-left transition hover:border-reward/45 hover:shadow-[0_12px_32px_rgba(242,166,84,0.09)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-reward/30 bg-reward/12 text-reward">
                        <FortuneWheelIcon size={20} active={wheelBadge > 0} />
                        <NotificationBadge count={wheelBadge} tone="gold" cutout="panel" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-reward">
                          Roda & Streak Diário
                        </div>
                        <div className="mt-0.5 truncate text-base font-bold text-white">
                          {wheelBadge > 0 ? 'Bónus Disponível' : 'Roda da Fortuna'}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-muted">
                          {wheelFreeReady
                            ? `${pluralPt(remaining, 'giro grátis', 'giros grátis')} hoje`
                            : 'Giro extra com Diamantes e recarga 2h'}
                        </div>
                      </div>
                    </div>
                    <StatusPill tone={wheelBadge > 0 ? 'gold' : 'neutral'} solid={wheelBadge > 0}>
                      {wheelBadge > 0 ? 'Pronto' : 'Abrir'}
                    </StatusPill>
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
                        className="neo-glass group flex items-center justify-between gap-3 rounded-2xl border-white/[0.09] p-4 text-left transition hover:border-coral/50 hover:shadow-[0_12px_32px_rgba(255,94,75,0.09)]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-coral/32 bg-coral/12 text-coral">
                            <DiamondIcon size={20} active />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-coral">
                              Loja VIP de Diamantes
                            </div>
                            <div className="tabular mt-0.5 truncate text-sm font-bold text-white">
                              {pluralPt(diamonds, 'Diamante', 'Diamantes')}
                              {bonusVouchers > 0
                                ? ` · ${pluralPt(bonusVouchers, 'Voucher', 'Vouchers')}`
                                : ''}
                            </div>
                            <div className="truncate text-xs text-muted">
                              Boosters XP/Rakeback, Vouchers Grátis e Temas VIP
                            </div>
                          </div>
                        </div>
                        <StatusPill tone="coral">Loja</StatusPill>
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
                        className="neo-glass group flex items-center justify-between gap-3 rounded-2xl border-white/[0.09] p-4 text-left transition hover:border-reward/50 hover:shadow-[0_12px_32px_rgba(242,166,84,0.10)]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-reward/32 bg-reward/12 text-reward">
                            <TrophyIcon size={20} active={claimableAchievements > 0} />
                            <NotificationBadge
                              count={claimableAchievements}
                              tone="gold"
                              cutout="panel"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[11px] font-semibold uppercase tracking-wider text-reward">
                              Hall of Fame & Conquistas
                            </div>
                            <div className="tabular mt-0.5 truncate text-sm font-bold text-white">
                              {bestMult > 0
                                ? `Melhor: ${formatMultiplierPt(bestMult, 1)}`
                                : 'Top 10 Jogadas & 12 Troféus'}
                            </div>
                            <div className="truncate text-xs text-muted">
                              Recordes por slot e prémios permanentes em Diamantes
                            </div>
                          </div>
                        </div>
                        {claimableAchievements > 0 ? (
                          <StatusPill tone="gold" solid>
                            {claimableAchievements} por resgatar
                          </StatusPill>
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-reward" />
                        )}
                      </button>
                    )}
                  </section>
                )}

            {/* Futuristic Luxury Editorial Featured Slot Hero */}
            <section className="neo-glass-cyan relative overflow-hidden rounded-2xl border-white/[0.09]">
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
                      <div className="rounded-xl border border-white/[0.08] bg-night/75 px-3 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
                          RTP
                        </div>
                        <div className="tabular mt-0.5 text-sm font-bold text-coral">
                          {formatPercentPt(featured.rtp, 2, false)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-reward/22 bg-night/75 px-3 py-2.5">
                        <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
                          Prémio Máx.
                        </div>
                        <div className="tabular mt-0.5 text-sm font-bold text-reward">
                          {formatIntPt(featured.maxWinMultiplier)}×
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

              </>
            )}
            <section>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                    {originals ? 'Ferrão Originals' : 'Catálogo de Slots'}
                  </h2>
                  <p className="tabular mt-0.5 text-xs text-muted">
                    {pluralPt(totalSpins, 'rodada', 'rodadas')} • Maior prémio:{' '}
                    <span className="font-semibold text-reward">{formatCompactCoins(biggestWin)}</span>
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
                    {originals ? 'Todos' : 'Todas'} ({catalog.length})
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
                    Favoritos ({favorites.length})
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
                    const original = game.provider === 'Ferrão Originals';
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
                        <div className={`relative overflow-hidden bg-night ${original ? 'aspect-video' : 'aspect-[16/10]'}`}>
                          <img
                            src={game.thumbnail}
                            alt={game.title}
                            className={`h-full w-full object-cover transition duration-500 ${
                              isPlayable ? 'group-hover:scale-[1.05]' : 'grayscale-[45%]'
                            }`}
                          />
                          {/* Thumbnail scrim */}
                          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-night/95 via-night/40 to-transparent" />

                          {(original || game.id === 'rip-city') && (
                            <span className="absolute left-2.5 top-2.5 rounded-md bg-night/90 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-lime-300">
                              {original ? 'Original' : game.gridLabel}
                            </span>
                          )}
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
                              {original ? 'Risco variável' : `Vol. ${VOLATILITY_LABELS[game.volatility]}`}
                            </span>
                            <span className="tabular font-semibold text-coral">
                              RTP {game.id === 'ferrao-hilo' ? '98,00% por ronda' : original ? 'teórico 98%' : formatPercentPt(game.rtp, 2, false)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-1 flex-col justify-between p-4">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-bold text-white">{game.title}</h3>
                              <span className="tabular shrink-0 whitespace-nowrap rounded-md border border-reward/25 bg-reward/10 px-1.5 py-0.5 text-[10px] font-bold text-reward">
                                {formatIntPt(game.maxWinMultiplier)}×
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
        {activeTab === 'vip' && <VipProfilePanel onOpenVault={onOpenVault} />}
      </main>
      <footer className="border-t border-edge px-5 py-7 text-center text-xs leading-6 text-muted">
        <strong className="font-semibold text-ink">© 2026 Ferrão Play</strong> • Entertainment by Ferrão Soluções.{' '}
        Todos os direitos reservados. <p>Saldo virtual em euros, apenas para entretenimento e sem valor monetário real.</p>
      </footer>
    </div>
  );
}
