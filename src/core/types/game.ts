import candyBombBlitzThumb from '../../lobby/assets/candy-bomb-blitz.webp';
import fruitPartyThumb from '../../lobby/assets/fruit-party-x500.webp';
import sugarGemsThumb from '../../lobby/assets/sugar-gems-deluxe.webp';
import sweetBonanzaThumb from '../../lobby/assets/sweet-bonanza-2500.webp';

export type VolatilityLevel = 'low' | 'medium' | 'high' | 'extreme';

export type WinTier = 'none' | 'normal' | 'big' | 'mega' | 'sensational';

export type TransactionType =
  | 'bet'
  | 'win'
  | 'bonus_buy'
  | 'free_refill'
  | 'level_up';

export interface WalletTransaction {
  id: string;
  timestamp: number;
  type: TransactionType;
  /** Positive for credits, negative for debits */
  amount: number;
  balanceAfter: number;
  gameId: string;
  gameTitle: string;
  label: string;
  multiplier?: number;
}

export interface SlotGameMeta {
  id: string;
  title: string;
  subtitle: string;
  provider: string;
  thumbnail: string;
  rtp: number;
  maxWinMultiplier: number;
  volatility: VolatilityLevel;
  minBet: number;
  maxBet: number;
  betSteps: number[];
  status: 'playable' | 'coming_soon';
  tags: string[];
  accentColor: string;
  gridLabel: string;
}

export interface SlotViewProps {
  game: SlotGameMeta;
  onExitToLobby: () => void;
}

/**
 * Shared modular slot catalog.
 * New slots simply register here and mount their view component in App.tsx.
 */
export const CASINO_GAMES: SlotGameMeta[] = [
  {
    id: 'sweet-bonanza-2500',
    title: 'Sweet Bonanza 2500',
    subtitle: 'Cascatas Pay-Anywhere • Bombas até 2500x',
    provider: 'Royal Sweets Studio',
    thumbnail: sweetBonanzaThumb,
    rtp: 96.04,
    maxWinMultiplier: 25000,
    volatility: 'extreme',
    minBet: 2,
    maxBet: 500,
    betSteps: [2, 5, 10, 20, 40, 60, 100, 200, 300, 500],
    status: 'playable',
    tags: ['WebGL PixiJS', 'Compra de Bónus', 'Bombas 2500x'],
    accentColor: '#f43f5e',
    gridLabel: '6×5 Tumble',
  },
  {
    id: 'sugar-gems-deluxe',
    title: 'Sugar Gems Deluxe',
    subtitle: 'Clusters Explosivos • Multiplicadores Progressivos',
    provider: 'Royal Sweets Studio',
    thumbnail: sugarGemsThumb,
    rtp: 96.45,
    maxWinMultiplier: 10000,
    volatility: 'high',
    minBet: 2,
    maxBet: 400,
    betSteps: [2, 5, 10, 25, 50, 100, 200, 400],
    status: 'coming_soon',
    tags: ['7×7 Cluster', 'Multiplicadores'],
    accentColor: '#38bdf8',
    gridLabel: '7×7 Cluster',
  },
  {
    id: 'fruit-party-x500',
    title: 'Fruit Party X500',
    subtitle: 'Frutas Tropicais • Super Rodadas com Wilds',
    provider: 'Royal Sweets Studio',
    thumbnail: fruitPartyThumb,
    rtp: 96.5,
    maxWinMultiplier: 12500,
    volatility: 'high',
    minBet: 2,
    maxBet: 300,
    betSteps: [2, 5, 10, 20, 50, 100, 300],
    status: 'coming_soon',
    tags: ['Frutas', 'Rodadas Grátis'],
    accentColor: '#f59e0b',
    gridLabel: '6×5 Tumble',
  },
  {
    id: 'candy-bomb-blitz',
    title: 'Candy Bomb Blitz',
    subtitle: 'Hold & Spin • Jackpots Acumulados',
    provider: 'Royal Sweets Studio',
    thumbnail: candyBombBlitzThumb,
    rtp: 96.2,
    maxWinMultiplier: 15000,
    volatility: 'extreme',
    minBet: 5,
    maxBet: 500,
    betSteps: [5, 10, 25, 50, 100, 250, 500],
    status: 'coming_soon',
    tags: ['Hold & Spin', 'Jackpot'],
    accentColor: '#ec4899',
    gridLabel: '5×4 Hold',
  },
];

export function formatCoins(value: number): string {
  return new Intl.NumberFormat('pt-PT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatCompactCoins(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`;
  }
  if (value >= 100_000) {
    return `${(value / 1_000).toFixed(1)}K`;
  }
  return formatCoins(value);
}
