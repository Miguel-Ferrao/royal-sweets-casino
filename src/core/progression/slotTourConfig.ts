import type { BoosterType } from './missionsConfig';

export interface SlotTourStage {
  stage: number;
  title: string;
  subtitle: string;
  /** Progress points required to complete this stage */
  pointsRequired: number;
  rewardCoins: number;
  rewardDiamonds: number;
  rewardBooster?: BoosterType;
}

export const SLOT_TOUR_STAGES: SlotTourStage[] = [
  {
    stage: 1,
    title: 'Entrada Doce',
    subtitle: 'Os primeiros passos na aventura',
    pointsRequired: 100,
    rewardCoins: 1_500,
    rewardDiamonds: 8,
  },
  {
    stage: 2,
    title: 'Cascata Dourada',
    subtitle: 'Mantém o ritmo nos rolos',
    pointsRequired: 260,
    rewardCoins: 2_500,
    rewardDiamonds: 12,
    rewardBooster: 'xp_2x',
  },
  {
    stage: 3,
    title: 'Chuva de Scatters',
    subtitle: 'A caminho das grandes vitórias',
    pointsRequired: 520,
    rewardCoins: 4_000,
    rewardDiamonds: 18,
  },
  {
    stage: 4,
    title: 'Bombas Neon',
    subtitle: 'Multiplicadores em alta voltagem',
    pointsRequired: 900,
    rewardCoins: 6_500,
    rewardDiamonds: 25,
    rewardBooster: 'coins_50',
  },
  {
    stage: 5,
    title: 'Salão Royal Elite',
    subtitle: 'Última etapa antes do Baú Final',
    pointsRequired: 1_450,
    rewardCoins: 10_000,
    rewardDiamonds: 35,
  },
];

export const SLOT_TOUR_FINAL_CHEST = {
  title: 'Baú Final do Slot Tour',
  coins: 20_000,
  diamonds: 65,
  boosters: ['xp_2x', 'coins_50'] as BoosterType[],
};
