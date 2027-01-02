import { stored, type Money } from '../money';
import { restoreChallenges, type Challenges } from '../challenges/model';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { walletService } from '../wallet/walletService';
import { useWalletStore } from '../wallet/walletStore';
import { casinoEvents, type WinRecordMode } from './casinoEvents';
import {
  BOOSTERS,
  DAILY_CHEST_REWARD,
  wheelSlices,
  MISSION_POOL,
  MISSION_REROLL_COST_DIAMONDS,
  MISSION_SET_REFRESH_COST_DIAMONDS,
  wheelCost,
  type ActiveMission,
  type BoosterType,
  type WheelSlice,
} from './missionsConfig';
import {
  cumulativeXpForLevel,
  getVipTierForXp,
  levelUpBoosterReward,
  levelUpCoinRewardBase,
  levelUpDiamondRewardBase,
  maxBetForLevel,
  benefits, dailyStreakReward, missionReward, shopPrice,
  xpFromSpinBet,
  xpRequiredForLevel,
  type VipTierId,
} from './progressionConfig';
import {
  ACHIEVEMENTS_CATALOG,
  PREMIUM_COST, SUPER_COST, BONUS_VOUCHER_DIAMOND_COST,
  CASINO_THEMES,
  HIGH_ROLLER_REFILL_DIAMOND_COST,
  HIGH_ROLLER_REFILL_STAKE_MULT,
  TURBO_RAKEBACK_BONUS_RATE,
  VALID_THEME_IDS,
  VIP_SHOP_BOOSTERS,
  applyCasinoTheme,
  type AchievementId,
  type CasinoThemeId,
  type VipShopBoosterId,
} from './vipEconomyConfig';
import { roundCoinAmount } from '../roundCoins.ts';

export interface HallOfFameEntry {
  id: string;
  gameId: string;
  multiplier: number;
  win: number;
  bet: number;
  mode: WinRecordMode;
  timestamp: number;
}

export interface SlotRecordStats {
  bestMultiplier: number;
  biggestWin: number;
  spins: number;
}

export interface PlayerRecordsState {
  totalBonusSessions: number;
  topWins: HallOfFameEntry[];
  perSlot: Record<string, SlotRecordStats>;
  maxSingleBet: number;
  maxVaultObserved: number;
  zeusMaxExpWildMult: number;
  leBanditGoldenActivations: number;
}

export interface AchievementProgress {
  progress: number;
  unlockedAt: number | null;
  claimed: boolean;
}

export interface AchievementUnlockToast {
  id: AchievementId;
  title: string;
  rewardDiamonds: number;
  timestamp: number;
}

export function createEmptyRecords(): PlayerRecordsState {
  return {
    totalBonusSessions: 0,
    topWins: [],
    perSlot: {},
    maxSingleBet: 0,
    maxVaultObserved: 0,
    zeusMaxExpWildMult: 0,
    leBanditGoldenActivations: 0,
  };
}

export function sanitizeRecords(raw: unknown): PlayerRecordsState {
  const base = createEmptyRecords();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<PlayerRecordsState>;
  const topWins = Array.isArray(r.topWins)
    ? r.topWins
        .filter((e): e is HallOfFameEntry => Boolean(e && typeof e === 'object' && typeof e.gameId === 'string'))
        .slice(0, 24)
    : [];
  const perSlot: Record<string, SlotRecordStats> = {};
  if (r.perSlot && typeof r.perSlot === 'object' && !Array.isArray(r.perSlot)) {
    for (const [gid, st] of Object.entries(r.perSlot)) {
      if (st && typeof st === 'object') {
        const s = st as Partial<SlotRecordStats>;
        perSlot[gid] = {
          bestMultiplier: Number.isFinite(Number(s.bestMultiplier)) ? Math.max(0, Number(s.bestMultiplier)) : 0,
          biggestWin: Number.isFinite(Number(s.biggestWin)) ? Math.max(0, Number(s.biggestWin)) : 0,
          spins: Number.isFinite(Number(s.spins)) ? Math.max(0, Math.floor(Number(s.spins))) : 0,
        };
      }
    }
  }
  return {
    totalBonusSessions: Math.max(0, Math.floor(Number(r.totalBonusSessions) || 0)),
    topWins,
    perSlot,
    maxSingleBet: Math.max(0, Number(r.maxSingleBet) || 0),
    maxVaultObserved: Math.max(0, Number(r.maxVaultObserved) || 0),
    zeusMaxExpWildMult: Math.max(0, Number(r.zeusMaxExpWildMult) || 0),
    leBanditGoldenActivations: Math.max(0, Math.floor(Number(r.leBanditGoldenActivations) || 0)),
  };
}

function mergeTopWin(existing: HallOfFameEntry[], entry: HallOfFameEntry): HallOfFameEntry[] {
  if (entry.win <= 0 || entry.multiplier <= 0) return existing;
  const all = [...existing, entry];
  const byMult = [...all].sort((a, b) => b.multiplier - a.multiplier || b.win - a.win).slice(0, 12);
  const byWin = [...all].sort((a, b) => b.win - a.win || b.multiplier - a.multiplier).slice(0, 12);
  const dedup = new Map<string, HallOfFameEntry>();
  for (const item of [...byMult, ...byWin]) {
    dedup.set(item.id, item);
  }
  return Array.from(dedup.values()).slice(0, 24);
}

export interface LevelUpCelebration {
  previousLevel?: number;
  newLevel: number;
  levelsGained?: number;
  coinsAwarded: number;
  diamondsAwarded: number;
  boostersAwarded?: BoosterType[];
  previousMaxBet: number;
  newMaxBet: number;
  maxBetUnlocked: boolean;
  vipTierName: string;
  vipTierId: VipTierId;
  vipUpgraded: boolean;
}

export interface MissionCompleteToast {
  uid: string;
  title: string;
  timestamp: number;
}

export function getTodayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function weekKey() {
  const date = new Date();
  date.setDate(date.getDate() - (date.getDay() + 6) % 7);
  return getTodayKey(date);
}

function getYesterdayKey(date = new Date()): string {
  const prev = new Date(date.getTime() - 24 * 60 * 60 * 1000);
  return getTodayKey(prev);
}

function pickInitialMissions(excludeTemplateIds: string[] = []): ActiveMission[] {
  const available = MISSION_POOL.filter(
    (m) => !excludeTemplateIds.includes(m.templateId)
  );
  const shuffled = [...available].sort(() => Math.random() - 0.5);
  // Ensure variety across metrics
  const chosen: ActiveMission[] = [];
  const usedMetrics = new Set<string>();
  for (const tpl of shuffled) {
    if (chosen.length >= 3) break;
    if (usedMetrics.has(tpl.metric)) continue;
    usedMetrics.add(tpl.metric);
    chosen.push({
      ...tpl,
      uid: `m_${tpl.templateId}_${Date.now().toString(36)}_${chosen.length}`,
      progress: 0,
      completed: false,
      claimed: false,
    });
  }
  return chosen;
}

export interface ProgressionState extends Challenges {
  // XP, Level & VIP
  level: number;
  xp: number;
  battleXpId: string;
  totalXp: number;
  pendingLevelUp: LevelUpCelebration | null;

  // Boosters
  inventory: Record<BoosterType, number>;
  activeBoosters: Record<BoosterType, number | null>;

  // Daily Missions
  missionsDate: string;
  missions: ActiveMission[];
  dailyChestClaimed: boolean;
  missionToast: MissionCompleteToast | null;

  // 7-Day Daily Streak
  streakDay: number; // 0..7 (count of days claimed in current streak)
  lastDailyClaimDate: string | null;

  // Fortune Wheel
  lastFreeWheelDate: string | null;

  wheelUsed: number;
  superVouchers: number;
  premiumSpins: number;
  lastWeekly: string;
  lastLegend: string;
  claimVip: (weekly: boolean) => void;
  buySpecial: (premium: boolean) => boolean;
  freeRemaining: () => number;
  // Retired fields retained for old clients
  tourSeason: number;
  tourPoints: number;
  claimedTourStages: number[];
  tourFinalChestClaimed: boolean;

  // Favorite Games
  favoriteGameIds: string[];

  // Phase 2 — VIP Diamond Shop (Vouchers & Unlockable Themes)
  bonusVouchers: number;
  unlockedThemes: CasinoThemeId[];
  activeTheme: CasinoThemeId;

  // Phase 2 — Hall of Fame Records & 12 Permanent Hunter Achievements
  records: PlayerRecordsState;
  achievements: Partial<Record<AchievementId, AchievementProgress>>;
  achievementToast: AchievementUnlockToast | null;

  // Actions
  dismissLevelUp: () => void;
  dismissMissionToast: () => void;
  dismissAchievementToast: () => void;
  ensureDailyReset: () => void;
  getActiveCoinMultiplier: (now?: number) => number;
  getActiveRakebackBonus: (now?: number) => number;
  isBoosterActive: (type: BoosterType, now?: number) => boolean;
  buyBooster: (type: BoosterType) => { ok: boolean; reason?: string };
  activateBooster: (type: BoosterType) => { ok: boolean; reason?: string };
  buyShopBooster: (shopId: VipShopBoosterId) => {
    ok: boolean;
    reason?: string;
    expiresAt?: number;
  };
  buyBonusVoucher: () => { ok: boolean; reason?: string; vouchersAfter?: number };
  consumeBonusVoucher: (superBuy?: boolean) => boolean;
  buyHighRollerRefill: () => { ok: boolean; reason?: string; coinsAwarded?: number };
  buyOrEquipTheme: (themeId: CasinoThemeId) => {
    ok: boolean;
    reason?: string;
    unlocked?: boolean;
  };
  claimAchievement: (id: AchievementId) => {
    ok: boolean;
    diamonds?: number;
    reason?: string;
  };
  evaluateAchievements: (opts?: { silent?: boolean }) => void;
  claimMission: (uid: string) => { ok: boolean; coins?: number; diamonds?: number };
  rerollMission: (uid: string) => { ok: boolean; reason?: string };
  claimDailyChest: () => { ok: boolean; coins?: number; diamonds?: number };
  refreshMissionSet: () => { ok: boolean; reason?: string };
  canClaimDailyStreak: () => boolean;
  getNextStreakDayIndex: () => number;
  claimDailyStreak: () => { ok: boolean; coins?: number; diamonds?: number; booster?: BoosterType };
  canFreeWheelSpin: () => boolean;
  prepareFortuneWheelSpin: (payment: boolean | 'premium') => {
    ok: boolean;
    reason?: string;
    sliceIndex?: number;
    slice?: WheelSlice;
    slices?: WheelSlice[];
  };
  applyFortuneWheelPrize: (slice: WheelSlice) => {
    coinsAwarded: number;
    diamondsAwarded: number;
    boosterAwarded?: BoosterType;
  };
  toggleFavoriteGame: (gameId: string) => void;
  claimTimedRefill: () => { ok: boolean; coinsAwarded?: number; reason?: string };
}

export const useProgressionStore = create<ProgressionState>()(
  persist(
    (set, get) => ({
      level: 1,
      xp: 0,
      battleXpId: '',
      totalXp: 0,
      pendingLevelUp: null,

      inventory: {
        xp_2x: 1, // Starter XP booster so player can try activating right away
        coins_50: 0,
        xp_3x: 0, xp_5x: 0, rakeback_2pct: 0,
      },
      activeBoosters: {
        xp_2x: null,
        coins_50: null,
        xp_3x: null, xp_5x: null, rakeback_2pct: null,
      },

      missionsDate: getTodayKey(),
      missions: pickInitialMissions(),
      dailyChestClaimed: false,
      missionToast: null,

      streakDay: 0,
      lastDailyClaimDate: null,

      lastFreeWheelDate: null,
      wheelUsed: 0, superVouchers: 0, premiumSpins: 0, lastWeekly: '', lastLegend: '',

      tourSeason: 1,
      tourPoints: 0,
      claimedTourStages: [],
      tourFinalChestClaimed: false,

      favoriteGameIds: ['sweet-bonanza-2500'],

      ...restoreChallenges(),
      bonusVouchers: 0,
      unlockedThemes: ['royal-midnight'],
      activeTheme: 'royal-midnight',

      records: createEmptyRecords(),
      achievements: {},
      achievementToast: null,

      dismissLevelUp: () => set({ pendingLevelUp: null }),
      dismissMissionToast: () => set({ missionToast: null }),
      dismissAchievementToast: () => set({ achievementToast: null }),

      ensureDailyReset: () => {
        const today = getTodayKey();
        const st = get();
        if (st.missionsDate !== today) {
          set({
            missionsDate: today,
            missions: pickInitialMissions(),
            dailyChestClaimed: false,
            missionToast: null,
          });
        }
      },

      isBoosterActive: (type, now = Date.now()) => {
        const exp = get().activeBoosters[type];
        return typeof exp === 'number' && exp > now;
      },

      getActiveCoinMultiplier: (now = Date.now()) => {
        return get().isBoosterActive('coins_50', now) ? 1.5 : 1.0;
      },

      getActiveRakebackBonus: (now = Date.now()) => {
        return get().isBoosterActive('rakeback_2pct', now) ? TURBO_RAKEBACK_BONUS_RATE : 0;
      },

      buyBooster: (type) => {
        const def = BOOSTERS[type];
        const res = walletService.spendDiamonds({
          amount: shopPrice(def.diamondCost, get().level),
          label: `Compra Booster ${def.name}`,
        });
        if (!res.ok) return { ok: false, reason: 'INSUFFICIENT_DIAMONDS' };

        set((s) => ({
          inventory: {
            ...s.inventory,
            [type]: (s.inventory[type] ?? 0) + 1,
          },
        }));
        return { ok: true };
      },

      activateBooster: (type) => {
        const st = get();
        if ((st.inventory[type] ?? 0) <= 0) {
          return { ok: false, reason: 'NO_STOCK' };
        }
        const now = Date.now();
        const currentExp = st.activeBoosters[type];
        const baseTime = currentExp && currentExp > now ? currentExp : now;
        const newExpiry = baseTime + BOOSTERS[type].durationMs;

        set((s) => ({
          inventory: {
            ...s.inventory,
            [type]: Math.max(0, (s.inventory[type] ?? 0) - 1),
          },
          activeBoosters: {
            ...s.activeBoosters,
            [type]: newExpiry,
          },
        }));
        return { ok: true };
      },

      claimMission: (uid) => {
        const st = get();
        const target = st.missions.find((m) => m.uid === uid);
        if (!target || !target.completed || target.claimed) return { ok: false };

        const { coins, diamonds } = missionReward(target, st);

        walletService.creditReward({
          coins,
          diamonds,
          label: `Missão: ${target.title}`,
          gameTitle: 'Missões Diárias',
        });

        set((s) => ({
          missions: s.missions.map((m) =>
            m.uid === uid ? { ...m, claimed: true } : m
          ),
          missionToast: s.missionToast?.uid === uid ? null : s.missionToast,
        }));
        return { ok: true, coins, diamonds };
      },

      rerollMission: (uid) => {
        const st = get();
        const idx = st.missions.findIndex((m) => m.uid === uid);
        if (idx === -1 || st.missions[idx].claimed) return { ok: false };

        const spend = walletService.spendDiamonds({
          amount: MISSION_REROLL_COST_DIAMONDS,
          label: 'Renovar Missão Diária',
        });
        if (!spend.ok) return { ok: false, reason: 'INSUFFICIENT_DIAMONDS' };

        const currentIds = st.missions.map((m) => m.templateId);
        const pool = MISSION_POOL.filter((tpl) => !currentIds.includes(tpl.templateId));
        const pick =
          pool.length > 0
            ? pool[Math.floor(Math.random() * pool.length)]
            : MISSION_POOL[Math.floor(Math.random() * MISSION_POOL.length)];

        const replacement: ActiveMission = {
          ...pick,
          uid: `m_${pick.templateId}_${Date.now().toString(36)}`,
          progress: 0,
          completed: false,
          claimed: false,
        };

        set((s) => {
          const next = [...s.missions];
          next[idx] = replacement;
          return { missions: next };
        });
        return { ok: true };
      },

      claimDailyChest: () => {
        const st = get();
        const allClaimed =
          st.missions.length === 3 && st.missions.every((m) => m.claimed);
        if (!allClaimed || st.dailyChestClaimed) return { ok: false };

        const vip = getVipTierForXp(st.totalXp, st.level);
        const coinBoost = st.getActiveCoinMultiplier();
        const coins = Math.round(
          Math.max(st.level >= 50 ? maxBetForLevel(st.level) / 5 : 0, DAILY_CHEST_REWARD.coins) * vip.rewardMultiplier * coinBoost
        );
        const diamonds = Math.round(DAILY_CHEST_REWARD.diamonds * vip.rewardMultiplier);

        walletService.creditReward({
          coins,
          diamonds,
          label: 'Baú Diário de Missões',
          gameTitle: 'Missões Diárias',
        });

        set((s) => ({
          dailyChestClaimed: true,
          inventory: {
            ...s.inventory,
            [DAILY_CHEST_REWARD.booster]:
              (s.inventory[DAILY_CHEST_REWARD.booster] ?? 0) + 1,
          },
        }));

        return { ok: true, coins, diamonds };
      },

      refreshMissionSet: () => {
        const spend = walletService.spendDiamonds({
          amount: MISSION_SET_REFRESH_COST_DIAMONDS,
          label: 'Novo Conjunto de Missões Diárias',
        });
        if (!spend.ok) return { ok: false, reason: 'INSUFFICIENT_DIAMONDS' };

        set({
          missions: pickInitialMissions(),
          dailyChestClaimed: false,
          missionToast: null,
        });
        return { ok: true };
      },

      canClaimDailyStreak: () => {
        const today = getTodayKey();
        return get().lastDailyClaimDate !== today;
      },

      getNextStreakDayIndex: () => {
        const st = get();
        const today = getTodayKey();
        const yesterday = getYesterdayKey();
        if (st.lastDailyClaimDate === today) {
          return Math.max(0, st.streakDay - 1);
        }
        if (st.lastDailyClaimDate === yesterday && st.streakDay < 7) {
          return st.streakDay;
        }
        // Missed a day or completed 7-day cycle -> start fresh at Day 1 (index 0)
        return 0;
      },

      claimDailyStreak: () => {
        const st = get();
        if (!st.canClaimDailyStreak()) return { ok: false };

        const dayIdx = st.getNextStreakDayIndex();
        const reward = dailyStreakReward(dayIdx, st);
        const vip = getVipTierForXp(st.totalXp, st.level);
        const { coins, diamonds } = reward;

        walletService.creditReward({
          coins,
          diamonds,
          label: `Bónus Diário (${reward.label} • VIP ${vip.name})`,
          gameTitle: 'Bónus Diário',
        });

        set((s) => ({
          streakDay: dayIdx + 1,
          lastDailyClaimDate: getTodayKey(),
          inventory: reward.booster
            ? {
                ...s.inventory,
                [reward.booster]: (s.inventory[reward.booster] ?? 0) + 1,
              }
            : s.inventory,
        }));

        return { ok: true, coins, diamonds, booster: reward.booster };
      },

      claimVip: (weekly) => {
        const st = get();
        const perks = benefits(st.level);
        if (weekly && perks.weekly && st.lastWeekly !== weekKey()) {
          set({ lastWeekly: weekKey(), bonusVouchers: st.bonusVouchers + 1 });
        } else if (!weekly && perks.legend && st.lastLegend !== getTodayKey()) {
          set({ lastLegend: getTodayKey() });
          walletService.creditReward({ coins: maxBetForLevel(st.level) * 25, diamonds: 250,
            label: 'Bónus diário Lenda Ferrão', gameTitle: 'VIP' });
        }
      },
      buySpecial: (premium) => {
        const st = get();
        const spend = walletService.spendDiamonds({
          amount: shopPrice(premium ? PREMIUM_COST : SUPER_COST, st.level),
          label: premium ? '5 giros VIP' : 'Voucher Super Bónus',
        });
        if (!spend.ok) return false;
        if (premium) set({ premiumSpins: st.premiumSpins + 5 });
        else set({ superVouchers: st.superVouchers + 1 });
        return true;
      },
      freeRemaining: () => {
        const st = get();
        const used = st.lastFreeWheelDate === getTodayKey() ? Math.max(1, st.wheelUsed) : 0;
        return Math.max(0, benefits(st.level).freeSpins - used);
      },
      canFreeWheelSpin: () => get().freeRemaining() > 0,

      prepareFortuneWheelSpin: (payment) => {
        const st = get();
        const vip = getVipTierForXp(st.totalXp, st.level);
        const slices = wheelSlices(maxBetForLevel(st.level), vip.rewardMultiplier, st.getActiveCoinMultiplier(), payment === 'premium');
        if (payment === 'premium') {
          if (st.premiumSpins < 1) return { ok: false };
          set({ premiumSpins: st.premiumSpins - 1 });
        } else if (!payment) {
          if (!st.canFreeWheelSpin()) {
            return { ok: false, reason: 'FREE_USED' };
          }
          set({ lastFreeWheelDate: getTodayKey(), wheelUsed: benefits(st.level).freeSpins - st.freeRemaining() + 1 });
        } else {
          const spend = walletService.spendDiamonds({
            amount: wheelCost(vip.rewardMultiplier),
            label: 'Giro Extra — Roda da Fortuna',
          });
          if (!spend.ok) {
            return { ok: false, reason: 'INSUFFICIENT_DIAMONDS' };
          }
        }

        // Weighted slice selection
        const totalWeight = slices.reduce((acc, s) => acc + s.weight, 0);
        let roll = Math.random() * totalWeight;
        let chosenIndex = slices.length - 1;
        for (let i = 0; i < slices.length; i++) {
          roll -= slices[i].weight;
          if (roll < 0) {
            chosenIndex = i;
            break;
          }
        }

        // Settle before animation so navigation cannot forfeit a paid prize.
        st.applyFortuneWheelPrize(slices[chosenIndex]);
        return {
          ok: true,
          slices,
          sliceIndex: chosenIndex,
          slice: slices[chosenIndex],
        };
      },

      applyFortuneWheelPrize: (slice) => {
        if (slice.kind === 'voucher') {
          set(s => ({ bonusVouchers: s.bonusVouchers + slice.amount }));
          return { coinsAwarded: 0, diamondsAwarded: 0 };
        }
        if (slice.kind === 'coins') {
          const coinsAwarded = slice.amount;
          walletService.creditReward({
            coins: coinsAwarded,
            label: `Roda da Fortuna (${slice.label})`,
            gameTitle: 'Roda da Fortuna',
          });
          return { coinsAwarded, diamondsAwarded: 0 };
        }

        if (slice.kind === 'diamonds') {
          walletService.creditReward({
            diamonds: slice.amount,
            label: `Roda da Fortuna (+${slice.amount} Diamantes)`,
            gameTitle: 'Roda da Fortuna',
          });
          return { coinsAwarded: 0, diamondsAwarded: slice.amount };
        }

        const booster = slice.booster ?? 'xp_2x';
        set((s) => ({
          inventory: {
            ...s.inventory,
            [booster]: (s.inventory[booster] ?? 0) + slice.amount,
          },
        }));
        return { coinsAwarded: 0, diamondsAwarded: 0, boosterAwarded: booster };
      },

      toggleFavoriteGame: (gameId) => {
        set((s) => {
          const exists = s.favoriteGameIds.includes(gameId);
          return {
            favoriteGameIds: exists
              ? s.favoriteGameIds.filter((id) => id !== gameId)
              : [...s.favoriteGameIds, gameId],
          };
        });
      },

      claimTimedRefill: () => {
        const st = get();
        const vip = getVipTierForXp(st.totalXp, st.level);
        const coinBoost = st.getActiveCoinMultiplier();
        const res = walletService.freeRefill({
          level: st.level,
          vipMultiplier: vip.rewardMultiplier,
          coinBoosterMultiplier: coinBoost,
        });
        return {
          ok: res.ok,
          coinsAwarded: res.coinsAwarded === undefined ? undefined : Number(res.coinsAwarded),
          reason: res.reason,
        };
      },

      buyShopBooster: (shopId) => {
        const item = VIP_SHOP_BOOSTERS.find((b) => b.id === shopId);
        if (!item) return { ok: false, reason: 'INVALID_ITEM' };

        const spend = walletService.spendDiamonds({
          amount: shopPrice(item.diamondCost, get().level),
          label: `Loja VIP: ${item.name}`,
        });
        if (!spend.ok) return { ok: false, reason: 'INSUFFICIENT_DIAMONDS' };

        const now = Date.now();
        const curExp = get().activeBoosters[item.boosterType];
        const baseTime = typeof curExp === 'number' && curExp > now ? curExp : now;
        const expiresAt = baseTime + item.durationMs;

        set((s) => ({
          activeBoosters: {
            ...s.activeBoosters,
            [item.boosterType]: expiresAt,
          },
        }));

        return { ok: true, expiresAt };
      },

      buyBonusVoucher: () => {
        const spend = walletService.spendDiamonds({
          amount: shopPrice(BONUS_VOUCHER_DIAMOND_COST, get().level),
          label: 'Loja VIP: Voucher de Bónus Grátis (1×)',
        });
        if (!spend.ok) return { ok: false, reason: 'INSUFFICIENT_DIAMONDS' };

        const nextCount = Math.max(0, Math.floor(get().bonusVouchers)) + 1;
        set({ bonusVouchers: nextCount });
        return { ok: true, vouchersAfter: nextCount };
      },

      consumeBonusVoucher: (superBuy = false) => {
        const key = superBuy ? 'superVouchers' : 'bonusVouchers';
        const cur = Math.max(0, Math.floor(get()[key]));
        if (cur <= 0) return false;
        set({ [key]: cur - 1 });
        return true;
      },

      buyHighRollerRefill: () => {
        const spend = walletService.spendDiamonds({
          amount: shopPrice(HIGH_ROLLER_REFILL_DIAMOND_COST, get().level),
          label: 'Loja VIP: Recarga High Roller (10× Stake Máx.)',
        });
        if (!spend.ok) return { ok: false, reason: 'INSUFFICIENT_DIAMONDS' };

        const level = get().level;
        const coinsAwarded = maxBetForLevel(level) * HIGH_ROLLER_REFILL_STAKE_MULT;
        walletService.creditReward({
          coins: coinsAwarded,
          type: 'reward',
          label: `Recarga High Roller (10× Stake Máx. Nv.${level})`,
          gameTitle: 'Loja VIP',
        });
        return { ok: true, coinsAwarded };
      },

      buyOrEquipTheme: (themeId) => {
        const def = CASINO_THEMES.find((t) => t.id === themeId);
        if (!def) return { ok: false, reason: 'INVALID_THEME' };

        const st = get();
        const alreadyUnlocked =
          def.diamondCost === 0 || st.unlockedThemes.includes(themeId);

        if (alreadyUnlocked) {
          set({ activeTheme: themeId });
          applyCasinoTheme(themeId);
          return { ok: true, unlocked: false };
        }

        const spend = walletService.spendDiamonds({
          amount: shopPrice(def.diamondCost, get().level),
          label: `Loja VIP: Tema ${def.name}`,
        });
        if (!spend.ok) return { ok: false, reason: 'INSUFFICIENT_DIAMONDS' };

        const nextUnlocked = Array.from(new Set([...st.unlockedThemes, themeId]));
        set({
          unlockedThemes: nextUnlocked,
          activeTheme: themeId,
        });
        applyCasinoTheme(themeId);
        get().evaluateAchievements();
        return { ok: true, unlocked: true };
      },

      claimAchievement: (id) => {
        const def = ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
        if (!def) return { ok: false, reason: 'INVALID_ACHIEVEMENT' };

        const st = get();
        const cur = st.achievements[id];
        if (!cur || !cur.unlockedAt) return { ok: false, reason: 'NOT_UNLOCKED' };
        if (cur.claimed) return { ok: false, reason: 'ALREADY_CLAIMED' };

        walletService.creditReward({
          diamonds: def.rewardDiamonds,
          type: 'reward',
          label: `Conquista: ${def.title}`,
          gameTitle: 'Conquistas VIP',
        });

        set((s) => ({
          achievements: {
            ...s.achievements,
            [id]: {
              ...cur,
              claimed: true,
            },
          },
        }));

        return { ok: true, diamonds: def.rewardDiamonds };
      },

      evaluateAchievements: (opts) => {
        const st = get();
        const w = useWalletStore.getState();
        const rec = st.records ?? createEmptyRecords();

        const maxHallMult = rec.topWins.reduce((m, e) => Math.max(m, e.multiplier), 0);
        const bestMultOverall = Math.max(w.biggestMultiplier || 0, maxHallMult);
        const totalSpins = Math.max(
          w.totalSpins || 0,
          Object.values(rec.perSlot).reduce((sum, s) => sum + (s.spins || 0), 0)
        );
        const maxVault = Math.max(Number(w.vaultBalance) || 0, rec.maxVaultObserved || 0);
        const unlockedPaidThemes = st.unlockedThemes.filter(
          (t) => t !== 'royal-midnight'
        ).length;

        const progressFor = (id: AchievementId): number => {
          switch (id) {
            case 'first_big_win':
            case 'club_200x':
            case 'hunter_500x':
            case 'legend_1000x':
              return bestMultOverall;
            case 'high_roller_bet':
              return rec.maxSingleBet || 0;
            case 'vault_50m':
              return maxVault;
            case 'marathon_500':
            case 'veteran_2500':
              return totalSpins;
            case 'bonus_hunter_25':
              return rec.totalBonusSessions || 0;
            case 'zeus_fury_25x':
              return rec.zeusMaxExpWildMult || 0;
            case 'le_bandit_golden_10':
              return rec.leBanditGoldenActivations || 0;
            case 'vip_collector':
              return unlockedPaidThemes;
          }
        };

        const nextAchievements: Partial<Record<AchievementId, AchievementProgress>> = {
          ...st.achievements,
        };
        let changed = false;
        let newestToast: AchievementUnlockToast | null = null;
        const now = Date.now();

        for (const def of ACHIEVEMENTS_CATALOG) {
          const prev = nextAchievements[def.id] ?? {
            progress: 0,
            unlockedAt: null,
            claimed: false,
          };
          const rawVal = Math.max(prev.progress || 0, progressFor(def.id));
          const cappedProgress = Math.min(def.target, roundCoinAmount(rawVal));
          const nowUnlocked = prev.unlockedAt !== null || rawVal >= def.target;
          const unlockedAt = prev.unlockedAt ?? (nowUnlocked ? now : null);

          if (
            cappedProgress !== prev.progress ||
            unlockedAt !== prev.unlockedAt
          ) {
            changed = true;
            nextAchievements[def.id] = {
              progress: cappedProgress,
              unlockedAt,
              claimed: prev.claimed,
            };
            if (!prev.unlockedAt && unlockedAt && !opts?.silent) {
              newestToast = {
                id: def.id,
                title: def.title,
                rewardDiamonds: def.rewardDiamonds,
                timestamp: now,
              };
            }
          }
        }

        if (changed) {
          set((s) => ({
            achievements: nextAchievements,
            achievementToast: newestToast ?? s.achievementToast,
          }));
        }
      },
    }),
    {
      name: 'ferrao-eur-progression-v1',
      version: 3,
      migrate: (persistedState: unknown) => (persistedState ?? {}) as Partial<ProgressionState>,
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<ProgressionState>;
        const merged = { ...currentState, ...persisted };
        const safeLevel = Math.max(1, Math.floor(Number(merged.level) || 1));
        const safeXp = Math.max(0, Number(merged.xp) || 0);
        const minXpForLevel = cumulativeXpForLevel(safeLevel) + safeXp;
        const safeTotalXp = typeof persisted.totalXp === "number" ? Math.max(0, persisted.totalXp) : minXpForLevel;

        const rawThemes = Array.isArray(persisted.unlockedThemes)
          ? persisted.unlockedThemes.filter((t): t is CasinoThemeId =>
              VALID_THEME_IDS.includes(t as CasinoThemeId)
            )
          : [];
        const unlockedThemes = Array.from(new Set<CasinoThemeId>(['royal-midnight', ...rawThemes]));
        const candidateTheme = persisted.activeTheme as CasinoThemeId | undefined;
        const activeTheme: CasinoThemeId =
          candidateTheme && unlockedThemes.includes(candidateTheme)
            ? candidateTheme
            : 'royal-midnight';

        applyCasinoTheme(activeTheme);

        return {
          ...merged,
          ...restoreChallenges(persisted),
          wheelUsed: Math.max(0, Math.floor(Number(persisted.wheelUsed) || 0)),
          superVouchers: Math.max(0, Math.floor(Number(persisted.superVouchers) || 0)),
          premiumSpins: Math.max(0, Math.floor(Number(persisted.premiumSpins) || 0)),
          level: safeLevel,
          xp: safeXp,
          totalXp: safeTotalXp,
          inventory: {
            xp_3x: Math.max(0, Math.floor(Number(merged.inventory?.xp_3x) || 0)),
            xp_5x: Math.max(0, Math.floor(Number(merged.inventory?.xp_5x) || 0)),
            xp_2x: Math.max(0, Math.floor(Number(merged.inventory?.xp_2x) || 0)),
            coins_50: Math.max(0, Math.floor(Number(merged.inventory?.coins_50) || 0)),
            rakeback_2pct: Math.max(0, Math.floor(Number(merged.inventory?.rakeback_2pct) || 0)),
          },
          activeBoosters: {
            xp_3x: typeof merged.activeBoosters?.xp_3x === 'number' ? merged.activeBoosters.xp_3x : null,
            xp_5x: typeof merged.activeBoosters?.xp_5x === 'number' ? merged.activeBoosters.xp_5x : null,
            xp_2x: typeof merged.activeBoosters?.xp_2x === 'number' ? merged.activeBoosters.xp_2x : null,
            coins_50: typeof merged.activeBoosters?.coins_50 === 'number' ? merged.activeBoosters.coins_50 : null,
            rakeback_2pct:
              typeof merged.activeBoosters?.rakeback_2pct === 'number'
                ? merged.activeBoosters.rakeback_2pct
                : null,
          },
          bonusVouchers: Math.max(0, Math.floor(Number(persisted.bonusVouchers) || 0)),
          unlockedThemes,
          activeTheme,
          records: sanitizeRecords(persisted.records),
          achievements:
            persisted.achievements && typeof persisted.achievements === 'object'
              ? persisted.achievements
              : {},
        };
      },
      partialize: (s) => ({
        level: s.level,
        xp: s.xp,
        battleXpId: s.battleXpId,
        totalXp: s.totalXp,
        inventory: s.inventory,
        activeBoosters: s.activeBoosters,
        missionsDate: s.missionsDate,
        missions: s.missions,
        dailyChestClaimed: s.dailyChestClaimed,
        streakDay: s.streakDay,
        lastDailyClaimDate: s.lastDailyClaimDate,
        lastFreeWheelDate: s.lastFreeWheelDate,
        wheelUsed: s.wheelUsed, superVouchers: s.superVouchers, premiumSpins: s.premiumSpins,
        lastWeekly: s.lastWeekly, lastLegend: s.lastLegend,
        tourSeason: s.tourSeason,
        tourPoints: s.tourPoints,
        claimedTourStages: s.claimedTourStages,
        tourFinalChestClaimed: s.tourFinalChestClaimed,
        favoriteGameIds: s.favoriteGameIds,
        tournamentState: s.tournamentState,
        tournamentHistory: s.tournamentHistory,
        mechanicHunts: s.mechanicHunts,
        bonusVouchers: s.bonusVouchers,
        unlockedThemes: s.unlockedThemes,
        activeTheme: s.activeTheme,
        records: s.records,
        achievements: s.achievements,
      }),
    }
  )
);

// ============================================================================
// CENTRAL EVENT BUS SUBSCRIPTIONS (Zero direct coupling to any slot game!)
// ============================================================================
// Shared level/VIP rewards. Challenge XP carries no wager, spins or tour points.
export function grantXp(xpGain: number, wager: Money = 0, now = Date.now(), battleId?: string) {
  if (battleId && useProgressionStore.getState().battleXpId === battleId) return;
  const safeXpGain = Number.isFinite(xpGain) ? Math.max(0, Math.round(xpGain * 200) / 200) : 0;
  const safeWager = stored(wager);
  if (safeXpGain <= 0 && !safeWager) return;

  const st = useProgressionStore.getState();
  if (safeXpGain) {
    const kind = battleId ? 'battle_xp' : safeWager ? 'wager_xp' : 'challenge_xp';
    useWalletStore.setState(s => ({
      outbox: [...s.outbox, [crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-'), kind, Math.round(safeXpGain * 200)]],
    }));
  }
  const prevVip = getVipTierForXp(st.totalXp, st.level);
  const nextTotalXp = Math.round((st.totalXp + safeXpGain) * 200) / 200;

  let nextXp = Math.round((st.xp + safeXpGain) * 200) / 200;
  let nextLevel = st.level;
  let totalCoinsBonus = 0;
  let totalDiamondsBonus = 0;
  const boostersAwarded: BoosterType[] = [];

  const coinBoost = st.getActiveCoinMultiplier(now);
  const provisionalVip = getVipTierForXp(nextTotalXp, st.level);

  while (nextXp >= xpRequiredForLevel(nextLevel)) {
    nextXp = Math.round((nextXp - xpRequiredForLevel(nextLevel)) * 200) / 200;
    nextLevel += 1;
    const tierAtLevel = getVipTierForXp(nextTotalXp, nextLevel);
    const lvlCoins = Math.round(
      levelUpCoinRewardBase(nextLevel) * tierAtLevel.rewardMultiplier * coinBoost
    );
    const lvlDiamonds =
      levelUpDiamondRewardBase(nextLevel) + tierAtLevel.levelUpDiamondBonus;
    totalCoinsBonus += lvlCoins;
    totalDiamondsBonus += lvlDiamonds;
    const lvlBooster = levelUpBoosterReward(nextLevel);
    if (lvlBooster) {
      boostersAwarded.push(lvlBooster);
    }
  }

  const nextVip = nextLevel > st.level ? getVipTierForXp(nextTotalXp, nextLevel) : provisionalVip;

  // Continuous VIP Rakeback (+ optional Turbo Rakeback +2% booster from VIP Shop!)
  if (safeWager) {
    const effectiveRakebackRate = nextVip.rakebackRate + st.getActiveRakebackBonus(now);
    walletService.accrueRakeback(safeWager, effectiveRakebackRate);
  }

  let pendingLevelUp = st.pendingLevelUp;
  const nextInventory = { ...st.inventory };
  if (nextLevel > st.level) {
    const prevMaxBet = maxBetForLevel(st.level);
    const nextMaxBet = maxBetForLevel(nextLevel);
    for (const b of boostersAwarded) {
      nextInventory[b] = (nextInventory[b] ?? 0) + 1;
    }
    walletService.creditReward({
      coins: totalCoinsBonus,
      diamonds: totalDiamondsBonus,
      type: 'level_up',
      battleId,
      label: `Subida para Nível ${nextLevel} (VIP ${nextVip.name})`,
      gameTitle: 'Progressão VIP',
    });
    const prevPending = st.pendingLevelUp;
    const startLevel = prevPending?.previousLevel ?? st.level;
    const baseMaxBet = prevPending?.previousMaxBet ?? prevMaxBet;
    const mergedBoosters = [
      ...(prevPending?.boostersAwarded ?? []),
      ...boostersAwarded,
    ];
    pendingLevelUp = {
      previousLevel: startLevel,
      newLevel: nextLevel,
      levelsGained: nextLevel - startLevel,
      coinsAwarded: (prevPending?.coinsAwarded ?? 0) + totalCoinsBonus,
      diamondsAwarded: (prevPending?.diamondsAwarded ?? 0) + totalDiamondsBonus,
      boostersAwarded: mergedBoosters.length > 0 ? mergedBoosters : undefined,
      previousMaxBet: baseMaxBet,
      newMaxBet: nextMaxBet,
      maxBetUnlocked: Boolean(prevPending?.maxBetUnlocked) || nextMaxBet > baseMaxBet,
      vipTierName: nextVip.name,
      vipTierId: nextVip.id,
      vipUpgraded: Boolean(prevPending?.vipUpgraded) || nextVip.id !== prevVip.id,
    };
  }

  useProgressionStore.setState({
    ...(battleId ? { battleXpId: battleId } : {}),
    level: nextLevel,
    xp: nextXp,
    totalXp: nextTotalXp,
    inventory: nextInventory,
    pendingLevelUp,
  });
}

let busInitialized = false;

export function initProgressionEventBus(): void {
  if (busInitialized) return;
  busInitialized = true;

  const bootState = useProgressionStore.getState();
  applyCasinoTheme(bootState.activeTheme);
  // Ensure daily missions reset if calendar day changed & sync retroactive achievements silently
  bootState.ensureDailyReset();
  bootState.evaluateAchievements({ silent: true });

  const advanceMissions = (
    updater: (m: ActiveMission) => number
  ): void => {
    const st = useProgressionStore.getState();
    st.ensureDailyReset();
    let newlyCompleted: MissionCompleteToast | null = null;

    const updated = useProgressionStore.getState().missions.map((m) => {
      if (m.completed || m.claimed) return m;
      const delta = updater(m);
      if (delta <= 0) return m;
      const nextProgress = Math.min(m.target, roundCoinAmount((m.progress + delta)));
      const completed = nextProgress >= m.target;
      if (completed && !m.completed) {
        newlyCompleted = {
          uid: m.uid,
          title: m.title,
          timestamp: Date.now(),
        };
      }
      return { ...m, progress: nextProgress, completed };
    });

    useProgressionStore.setState((s) => ({
      missions: updated,
      missionToast: newlyCompleted ?? s.missionToast,
    }));
  };

  // 1) SPIN_PLACED -> XP, Level-Up, VIP, Rakeback (+ Turbo Rakeback +2%), Records, Missions
  casinoEvents.on('SPIN_PLACED', ({ bet, wager, gameId, isFreeSpin, isBonusBuy }) => {
    const st = useProgressionStore.getState();
    const now = Date.now();
    const xpMult = st.isBoosterActive('xp_5x', now) ? 5 : st.isBoosterActive('xp_3x', now) ? 3 : st.isBoosterActive('xp_2x', now) ? 2 : 1;
    const rawXp = xpFromSpinBet(Number(wager ?? bet), { isFreeSpin, isBonusBuy });
    const xpGain = rawXp * xpMult;

    grantXp(xpGain, isFreeSpin ? 0 : wager ?? bet, now);

    // Update per-slot spin count & max single bet for Records/Achievements
    const prevRec = st.records ?? createEmptyRecords();
    const prevSlot = prevRec.perSlot[gameId] ?? { bestMultiplier: 0, biggestWin: 0, spins: 0 };
    const nextRecords: PlayerRecordsState = {
      ...prevRec,
      maxSingleBet: !isFreeSpin ? Math.max(prevRec.maxSingleBet, bet) : prevRec.maxSingleBet,
      perSlot: {
        ...prevRec.perSlot,
        [gameId]: {
          ...prevSlot,
          spins: prevSlot.spins + 1,
        },
      },
    };

    useProgressionStore.setState({
      records: nextRecords,
    });

    // Update Missions (spins + total_bet)
    advanceMissions((m) => {
      if (m.metric === 'spins') return 1;
      if (m.metric === 'total_bet' && !isFreeSpin) return Number(wager ?? bet);
      return 0;
    });

    useProgressionStore.getState().evaluateAchievements();
  });

  // 2) WIN_AWARDED -> Missions, Hall of Fame & Per-Slot Records, Achievements
  casinoEvents.on('WIN_AWARDED', ({ win, multiplier, bet, gameId, mode }) => {
    if (win <= 0) return;
    advanceMissions((m) => {
      if (m.metric === 'total_win') return win;
      if (m.metric === 'big_wins' && multiplier >= 15) return 1;
      return 0;
    });

    const st = useProgressionStore.getState();
    const prevRec = st.records ?? createEmptyRecords();
    const prevSlot = prevRec.perSlot[gameId] ?? { bestMultiplier: 0, biggestWin: 0, spins: 0 };
    const roundedMult = roundCoinAmount(multiplier);
    const roundedWin = roundCoinAmount(win);

    const entry: HallOfFameEntry = {
      id: `hof_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      gameId,
      multiplier: roundedMult,
      win: roundedWin,
      bet: roundCoinAmount(bet),
      mode: mode ?? 'base',
      timestamp: Date.now(),
    };

    const nextRecords: PlayerRecordsState = {
      ...prevRec,
      topWins: mergeTopWin(prevRec.topWins, entry),
      perSlot: {
        ...prevRec.perSlot,
        [gameId]: {
          ...prevSlot,
          bestMultiplier: Math.max(prevSlot.bestMultiplier, roundedMult),
          biggestWin: Math.max(prevSlot.biggestWin, roundedWin),
        },
      },
    };

    useProgressionStore.setState({
      records: nextRecords,
    });

    useProgressionStore.getState().evaluateAchievements();
  });

  // 3) TUMBLE_COMBO -> Missions (tumble_combos when 3+ cascades in one spin)
  casinoEvents.on('TUMBLE_COMBO', ({ count }) => {
    if (count < 3) return;
    advanceMissions((m) => (m.metric === 'tumble_combos' ? 1 : 0));
  });

  // 4) BONUS_TRIGGERED -> Missions & Bonus Session Counter
  casinoEvents.on('BONUS_TRIGGERED', () => {
    advanceMissions((m) => (m.metric === 'bonus_triggers' ? 1 : 0));
    const st = useProgressionStore.getState();
    const prevRec = st.records ?? createEmptyRecords();
    useProgressionStore.setState({
      records: {
        ...prevRec,
        totalBonusSessions: prevRec.totalBonusSessions + 1,
      },
    });
    useProgressionStore.getState().evaluateAchievements();
  });

  // 5) BONUS_SESSION_COMPLETED -> Record cumulative Free Spins / Super Bonus total into Hall of Fame!
  casinoEvents.on('BONUS_SESSION_COMPLETED', ({ gameId, bet, totalWin, multiplier, isSuper }) => {
    if (totalWin <= 0) return;
    const st = useProgressionStore.getState();
    const prevRec = st.records ?? createEmptyRecords();
    const prevSlot = prevRec.perSlot[gameId] ?? { bestMultiplier: 0, biggestWin: 0, spins: 0 };
    const roundedMult = roundCoinAmount(multiplier);
    const roundedWin = roundCoinAmount(totalWin);

    const entry: HallOfFameEntry = {
      id: `hofb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      gameId,
      multiplier: roundedMult,
      win: roundedWin,
      bet: roundCoinAmount(bet),
      mode: isSuper ? 'super_bonus' : 'free_spins',
      timestamp: Date.now(),
    };

    useProgressionStore.setState({
      records: {
        ...prevRec,
        topWins: mergeTopWin(prevRec.topWins, entry),
        perSlot: {
          ...prevRec.perSlot,
          [gameId]: {
            ...prevSlot,
            bestMultiplier: Math.max(prevSlot.bestMultiplier, roundedMult),
            biggestWin: Math.max(prevSlot.biggestWin, roundedWin),
          },
        },
      },
    });
    useProgressionStore.getState().evaluateAchievements();
  });

  // 6) FEATURE_MILESTONE -> Slot-specific & Vault Hunter Achievements
  casinoEvents.on('FEATURE_MILESTONE', (payload) => {
    const st = useProgressionStore.getState();
    const prevRec = st.records ?? createEmptyRecords();
    if (payload.kind === 'zeus_exp_wild') {
      if (payload.multiplier > prevRec.zeusMaxExpWildMult) {
        useProgressionStore.setState({
          records: { ...prevRec, zeusMaxExpWildMult: payload.multiplier },
        });
      }
    } else if (payload.kind === 'le_bandit_golden') {
      useProgressionStore.setState({
        records: {
          ...prevRec,
          leBanditGoldenActivations: prevRec.leBanditGoldenActivations + 1,
        },
      });
    } else if (payload.kind === 'vault_balance') {
      if (payload.vaultBalance > prevRec.maxVaultObserved) {
        useProgressionStore.setState({
          records: { ...prevRec, maxVaultObserved: payload.vaultBalance },
        });
      }
    }
    useProgressionStore.getState().evaluateAchievements();
  });
}
