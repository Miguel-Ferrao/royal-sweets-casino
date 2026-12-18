import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { walletService } from '../wallet/walletService';
import { casinoEvents } from './casinoEvents';
import {
  BOOSTERS,
  DAILY_CHEST_REWARD,
  DAILY_STREAK_REWARDS,
  FORTUNE_WHEEL_SLICES,
  MISSION_POOL,
  MISSION_REROLL_COST_DIAMONDS,
  MISSION_SET_REFRESH_COST_DIAMONDS,
  WHEEL_EXTRA_SPIN_DIAMONDS,
  type ActiveMission,
  type BoosterType,
  type WheelSlice,
} from './missionsConfig';
import { SLOT_TOUR_FINAL_CHEST, SLOT_TOUR_STAGES } from './slotTourConfig';
import {
  cumulativeXpForLevel,
  getVipTierForXp,
  levelUpBoosterReward,
  levelUpCoinRewardBase,
  levelUpDiamondRewardBase,
  maxBetForLevel,
  recalibrateLegacyProgression,
  xpFromSpinBet,
  xpRequiredForLevel,
  type VipTierId,
} from './progressionConfig';

export interface LevelUpCelebration {
  newLevel: number;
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

function getTodayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

export interface ProgressionState {
  // XP, Level & VIP
  level: number;
  xp: number;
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

  // Slot Tour (5 stages + Grand Final Chest)
  tourSeason: number;
  tourPoints: number;
  claimedTourStages: number[];
  tourFinalChestClaimed: boolean;

  // Favorite Games
  favoriteGameIds: string[];

  // Actions
  dismissLevelUp: () => void;
  dismissMissionToast: () => void;
  ensureDailyReset: () => void;
  getActiveCoinMultiplier: (now?: number) => number;
  isBoosterActive: (type: BoosterType, now?: number) => boolean;
  buyBooster: (type: BoosterType) => { ok: boolean; reason?: string };
  activateBooster: (type: BoosterType) => { ok: boolean; reason?: string };
  claimMission: (uid: string) => { ok: boolean; coins?: number; diamonds?: number };
  rerollMission: (uid: string) => { ok: boolean; reason?: string };
  claimDailyChest: () => { ok: boolean; coins?: number; diamonds?: number };
  refreshMissionSet: () => { ok: boolean; reason?: string };
  canClaimDailyStreak: () => boolean;
  getNextStreakDayIndex: () => number;
  claimDailyStreak: () => { ok: boolean; coins?: number; diamonds?: number; booster?: BoosterType };
  canFreeWheelSpin: () => boolean;
  prepareFortuneWheelSpin: (useDiamonds: boolean) => {
    ok: boolean;
    reason?: string;
    sliceIndex?: number;
    slice?: WheelSlice;
  };
  applyFortuneWheelPrize: (slice: WheelSlice) => {
    coinsAwarded: number;
    diamondsAwarded: number;
    boosterAwarded?: BoosterType;
  };
  claimTourStage: (stageNum: number) => {
    ok: boolean;
    coins?: number;
    diamonds?: number;
    booster?: BoosterType;
  };
  claimTourFinalChest: () => { ok: boolean; coins?: number; diamonds?: number };
  toggleFavoriteGame: (gameId: string) => void;
  claimTimedRefill: () => { ok: boolean; coinsAwarded?: number; reason?: string };
}

export const useProgressionStore = create<ProgressionState>()(
  persist(
    (set, get) => ({
      level: 1,
      xp: 0,
      totalXp: 0,
      pendingLevelUp: null,

      inventory: {
        xp_2x: 1, // Starter XP booster so player can try activating right away
        coins_50: 0,
      },
      activeBoosters: {
        xp_2x: null,
        coins_50: null,
      },

      missionsDate: getTodayKey(),
      missions: pickInitialMissions(),
      dailyChestClaimed: false,
      missionToast: null,

      streakDay: 0,
      lastDailyClaimDate: null,

      lastFreeWheelDate: null,

      tourSeason: 1,
      tourPoints: 0,
      claimedTourStages: [],
      tourFinalChestClaimed: false,

      favoriteGameIds: ['sweet-bonanza-2500'],

      dismissLevelUp: () => set({ pendingLevelUp: null }),
      dismissMissionToast: () => set({ missionToast: null }),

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
        return exp !== null && exp > now;
      },

      getActiveCoinMultiplier: (now = Date.now()) => {
        return get().isBoosterActive('coins_50', now) ? 1.5 : 1.0;
      },

      buyBooster: (type) => {
        const def = BOOSTERS[type];
        const res = walletService.spendDiamonds({
          amount: def.diamondCost,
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

        const coinBoost = st.getActiveCoinMultiplier();
        const coins = Math.round(target.rewardCoins * coinBoost);
        const diamonds = target.rewardDiamonds;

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

        const vip = getVipTierForXp(st.totalXp);
        const coinBoost = st.getActiveCoinMultiplier();
        const coins = Math.round(
          DAILY_CHEST_REWARD.coins * vip.rewardMultiplier * coinBoost
        );
        const diamonds = DAILY_CHEST_REWARD.diamonds;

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
        const reward = DAILY_STREAK_REWARDS[dayIdx];
        const vip = getVipTierForXp(st.totalXp);
        const coinBoost = st.getActiveCoinMultiplier();

        const coins = Math.round(reward.coins * vip.rewardMultiplier * coinBoost);
        const diamonds = reward.diamonds;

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

      canFreeWheelSpin: () => {
        return get().lastFreeWheelDate !== getTodayKey();
      },

      prepareFortuneWheelSpin: (useDiamonds) => {
        const st = get();
        if (!useDiamonds) {
          if (!st.canFreeWheelSpin()) {
            return { ok: false, reason: 'FREE_USED' };
          }
          set({ lastFreeWheelDate: getTodayKey() });
        } else {
          const spend = walletService.spendDiamonds({
            amount: WHEEL_EXTRA_SPIN_DIAMONDS,
            label: 'Giro Extra — Roda da Fortuna',
          });
          if (!spend.ok) {
            return { ok: false, reason: 'INSUFFICIENT_DIAMONDS' };
          }
        }

        // Weighted slice selection
        const totalWeight = FORTUNE_WHEEL_SLICES.reduce((acc, s) => acc + s.weight, 0);
        let roll = Math.random() * totalWeight;
        let chosenIndex = FORTUNE_WHEEL_SLICES.length - 1;
        for (let i = 0; i < FORTUNE_WHEEL_SLICES.length; i++) {
          roll -= FORTUNE_WHEEL_SLICES[i].weight;
          if (roll < 0) {
            chosenIndex = i;
            break;
          }
        }

        return {
          ok: true,
          sliceIndex: chosenIndex,
          slice: FORTUNE_WHEEL_SLICES[chosenIndex],
        };
      },

      applyFortuneWheelPrize: (slice) => {
        const st = get();
        const vip = getVipTierForXp(st.totalXp);
        const coinBoost = st.getActiveCoinMultiplier();

        if (slice.kind === 'coins') {
          const coinsAwarded = Math.round(
            slice.amount * vip.rewardMultiplier * coinBoost
          );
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
            [booster]: (s.inventory[booster] ?? 0) + 1,
          },
        }));
        return { coinsAwarded: 0, diamondsAwarded: 0, boosterAwarded: booster };
      },

      claimTourStage: (stageNum) => {
        const st = get();
        const def = SLOT_TOUR_STAGES.find((x) => x.stage === stageNum);
        if (!def) return { ok: false };
        if (st.tourPoints < def.pointsRequired) return { ok: false };
        if (st.claimedTourStages.includes(stageNum)) return { ok: false };

        const seasonScale = 1 + (st.tourSeason - 1) * 0.25;
        const coinBoost = st.getActiveCoinMultiplier();
        const coins = Math.round(def.rewardCoins * seasonScale * coinBoost);
        const diamonds = Math.round(def.rewardDiamonds * seasonScale);

        walletService.creditReward({
          coins,
          diamonds,
          label: `Slot Tour T${st.tourSeason} — Etapa ${stageNum} (${def.title})`,
          gameTitle: 'Slot Tour',
        });

        set((s) => ({
          claimedTourStages: [...s.claimedTourStages, stageNum],
          inventory: def.rewardBooster
            ? {
                ...s.inventory,
                [def.rewardBooster]: (s.inventory[def.rewardBooster] ?? 0) + 1,
              }
            : s.inventory,
        }));

        return { ok: true, coins, diamonds, booster: def.rewardBooster };
      },

      claimTourFinalChest: () => {
        const st = get();
        const allStagesUnlocked =
          st.tourPoints >= SLOT_TOUR_STAGES[SLOT_TOUR_STAGES.length - 1].pointsRequired;
        if (!allStagesUnlocked || st.tourFinalChestClaimed) return { ok: false };

        const seasonScale = 1 + (st.tourSeason - 1) * 0.25;
        const vip = getVipTierForXp(st.totalXp);
        const coinBoost = st.getActiveCoinMultiplier();
        const coins = Math.round(
          SLOT_TOUR_FINAL_CHEST.coins * seasonScale * vip.rewardMultiplier * coinBoost
        );
        const diamonds = Math.round(SLOT_TOUR_FINAL_CHEST.diamonds * seasonScale);

        walletService.creditReward({
          coins,
          diamonds,
          label: `Baú Final do Slot Tour (Temporada ${st.tourSeason})`,
          gameTitle: 'Slot Tour',
        });

        // Advance smoothly into next Tour Season!
        set((s) => ({
          tourSeason: s.tourSeason + 1,
          tourPoints: 0,
          claimedTourStages: [],
          tourFinalChestClaimed: false,
          inventory: {
            xp_2x: (s.inventory.xp_2x ?? 0) + 1,
            coins_50: (s.inventory.coins_50 ?? 0) + 1,
          },
        }));

        return { ok: true, coins, diamonds };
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
          vipMultiplier: vip.rewardMultiplier,
          coinBoosterMultiplier: coinBoost,
        });
        return {
          ok: res.ok,
          coinsAwarded: res.coinsAwarded,
          reason: res.reason,
        };
      },
    }),
    {
      name: 'royal-sweets-progression-v1',
      version: 3,
      migrate: (persistedState: unknown, version: number) => {
        const state = (persistedState ?? {}) as Record<string, unknown>;
        if (version < 3) {
          const oldLevel = typeof state.level === 'number' ? state.level : 1;
          const oldTotalXp = typeof state.totalXp === 'number' ? state.totalXp : 0;
          const recalibrated = recalibrateLegacyProgression(oldLevel, oldTotalXp);
          return {
            ...state,
            level: recalibrated.level,
            xp: recalibrated.xp,
            totalXp: recalibrated.totalXp,
          };
        }
        return state;
      },
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<ProgressionState>;
        const merged = { ...currentState, ...persisted };
        const safeLevel = Math.max(1, Math.floor(Number(merged.level) || 1));
        const safeXp = Math.max(0, Math.floor(Number(merged.xp) || 0));
        const minXpForLevel = cumulativeXpForLevel(safeLevel) + safeXp;
        const safeTotalXp = Math.max(Math.floor(Number(merged.totalXp) || 0), minXpForLevel);
        return {
          ...merged,
          level: safeLevel,
          xp: safeXp,
          totalXp: safeTotalXp,
        };
      },
      partialize: (s) => ({
        level: s.level,
        xp: s.xp,
        totalXp: s.totalXp,
        inventory: s.inventory,
        activeBoosters: s.activeBoosters,
        missionsDate: s.missionsDate,
        missions: s.missions,
        dailyChestClaimed: s.dailyChestClaimed,
        streakDay: s.streakDay,
        lastDailyClaimDate: s.lastDailyClaimDate,
        lastFreeWheelDate: s.lastFreeWheelDate,
        tourSeason: s.tourSeason,
        tourPoints: s.tourPoints,
        claimedTourStages: s.claimedTourStages,
        tourFinalChestClaimed: s.tourFinalChestClaimed,
        favoriteGameIds: s.favoriteGameIds,
      }),
    }
  )
);

// ============================================================================
// CENTRAL EVENT BUS SUBSCRIPTIONS (Zero direct coupling to any slot game!)
// ============================================================================
let busInitialized = false;

export function initProgressionEventBus(): void {
  if (busInitialized) return;
  busInitialized = true;

  // Ensure daily missions reset if calendar day changed
  useProgressionStore.getState().ensureDailyReset();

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
      const nextProgress = Math.min(m.target, Math.round((m.progress + delta) * 100) / 100);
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

  // 1) SPIN_PLACED -> XP (diminishing returns), Level-Up, VIP, Rakeback, Boosters, Missions, Slot Tour
  casinoEvents.on('SPIN_PLACED', ({ bet, isFreeSpin, isBonusBuy }) => {
    const st = useProgressionStore.getState();
    const now = Date.now();
    const xpMult = st.isBoosterActive('xp_2x', now) ? 2 : 1;
    const rawXp = xpFromSpinBet(bet, { isFreeSpin, isBonusBuy });
    const xpGain = rawXp * xpMult;

    const prevVip = getVipTierForXp(st.totalXp, st.level);
    const nextTotalXp = st.totalXp + xpGain;

    let nextXp = st.xp + xpGain;
    let nextLevel = st.level;
    let totalCoinsBonus = 0;
    let totalDiamondsBonus = 0;
    const boostersAwarded: BoosterType[] = [];

    const coinBoost = st.getActiveCoinMultiplier(now);
    const provisionalVip = getVipTierForXp(nextTotalXp, st.level);

    while (nextXp >= xpRequiredForLevel(nextLevel)) {
      nextXp -= xpRequiredForLevel(nextLevel);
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

    // Continuous VIP Rakeback on every paid wager (normal spins, Ante Bet, FeatureSpins, Bonus Buys)
    if (!isFreeSpin && bet > 0) {
      walletService.accrueRakeback(bet, nextVip.rakebackRate);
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
        label: `Subida para Nível ${nextLevel} (VIP ${nextVip.name})`,
        gameTitle: 'Progressão VIP',
      });
      pendingLevelUp = {
        newLevel: nextLevel,
        coinsAwarded: totalCoinsBonus,
        diamondsAwarded: totalDiamondsBonus,
        boostersAwarded: boostersAwarded.length > 0 ? boostersAwarded : undefined,
        previousMaxBet: prevMaxBet,
        newMaxBet: nextMaxBet,
        maxBetUnlocked: nextMaxBet > prevMaxBet,
        vipTierName: nextVip.name,
        vipTierId: nextVip.id,
        vipUpgraded: nextVip.id !== prevVip.id,
      };
    }

    // Slot Tour progress per spin (sublinear so high stakes scale cleanly)
    const tourGain = isFreeSpin
      ? 8
      : Math.max(10, Math.round(8 + 2.4 * Math.pow(Math.max(1, bet), 0.42)));
    const maxTourPts = SLOT_TOUR_STAGES[SLOT_TOUR_STAGES.length - 1].pointsRequired;

    useProgressionStore.setState({
      level: nextLevel,
      xp: nextXp,
      totalXp: nextTotalXp,
      inventory: nextInventory,
      pendingLevelUp,
      tourPoints: Math.min(maxTourPts, st.tourPoints + tourGain),
    });

    // Update Missions (spins + total_bet)
    advanceMissions((m) => {
      if (m.metric === 'spins') return 1;
      if (m.metric === 'total_bet' && !isFreeSpin) return bet;
      return 0;
    });
  });

  // 2) WIN_AWARDED -> Missions (total_win, big_wins) + small Slot Tour boost
  casinoEvents.on('WIN_AWARDED', ({ win, multiplier }) => {
    if (win <= 0) return;
    advanceMissions((m) => {
      if (m.metric === 'total_win') return win;
      if (m.metric === 'big_wins' && multiplier >= 15) return 1;
      return 0;
    });

    if (multiplier >= 15) {
      const st = useProgressionStore.getState();
      const maxTourPts = SLOT_TOUR_STAGES[SLOT_TOUR_STAGES.length - 1].pointsRequired;
      useProgressionStore.setState({
        tourPoints: Math.min(maxTourPts, st.tourPoints + 35),
      });
    }
  });

  // 3) TUMBLE_COMBO -> Missions (tumble_combos when 3+ cascades in one spin)
  casinoEvents.on('TUMBLE_COMBO', ({ count }) => {
    if (count < 3) return;
    advanceMissions((m) => (m.metric === 'tumble_combos' ? 1 : 0));
  });

  // 4) BONUS_TRIGGERED -> Missions (bonus_triggers) + Slot Tour bonus surge
  casinoEvents.on('BONUS_TRIGGERED', () => {
    advanceMissions((m) => (m.metric === 'bonus_triggers' ? 1 : 0));
    const st = useProgressionStore.getState();
    const maxTourPts = SLOT_TOUR_STAGES[SLOT_TOUR_STAGES.length - 1].pointsRequired;
    useProgressionStore.setState({
      tourPoints: Math.min(maxTourPts, st.tourPoints + 60),
    });
  });
}
