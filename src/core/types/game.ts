import { EURO_STEPS } from '../betLadder';
import { type Money } from '../money';
import minasThumb from '../../games/ferrao-minas/assets/cover.webp';
import hiloThumb from '../../games/ferrao-hilo/cover.webp';
import type { Progress as HiLoProgress } from '../../games/ferrao-hilo/engine';
import canyonThumb from '../../games/ferrao-canyon/assets/lobby-cover.webp';
import forgeThumb from '../../games/ferrao-forge/assets/cover.webp';
import stickyThumb from '../../games/sticky-diamonds/assets/lobby-cover.webp';
import dustAndLeadThumb from '../../games/dust-and-lead/assets/cover/cover.webp';
import candyBombBlitzThumb from '../../lobby/assets/candy-bomb-blitz.webp';
import fiveLionsThumb from '../../lobby/assets/five-lions-megaways.webp';
import handOfAnubisThumb from '../../lobby/assets/hand-of-anubis.webp';
import leBanditThumb from '../../lobby/assets/le-bandit.webp';
import powerOfMerlinThumb from '../../lobby/assets/power-of-merlin-megaways.webp';
import sugarRush1000Thumb from '../../lobby/assets/sugar-rush-1000.webp';
import sweetBonanzaThumb from '../../lobby/assets/sweet-bonanza-2500.webp';
import zeusVsHadesThumb from '../../lobby/assets/zeus-vs-hades.webp';

export type VolatilityLevel = 'low' | 'medium' | 'medium-high' | 'high' | 'extreme';

export type WinTier = 'none' | 'normal' | 'big' | 'mega' | 'sensational';

export type TransactionType =
  | 'bet'
  | 'win'
  | 'bonus_buy'
  | 'free_refill'
  | 'level_up'
  | 'reward'
  | 'diamond_spend'
  | 'vault_deposit'
  | 'vault_withdraw'
  | 'rakeback_claim';

export interface WalletTransaction {
  /** Only present on an unsettled Hi-Lo debit, never on a win. */
  hilo?: HiLoProgress;
  id: string;
  timestamp: number;
  type: TransactionType;
  /** Positive for coin credits, negative for coin debits */
  amount: Money;
  betAmount?: Money;
  baseBet?: Money;
  factor?: number;
  stakeLevel?: number;
  rescue?: boolean;
  /** Optional diamond delta (+ earned / - spent) */
  diamonds?: number;
  balanceAfter: Money;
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
  overlayOpen?: boolean;
  onExitToLobby: () => void;
}

export const GLOBAL_BET_STEPS = [...EURO_STEPS];

/**
 * Shared modular slot catalog.
 * Live WebGL slots: Sweet Bonanza 2500, Sugar Rush 1000, 5 Lions Megaways, Le Bandit, Zeus vs Hades & Power of Merlin Megaways.
 */
export const CASINO_GAMES: SlotGameMeta[] = [
  {
    id: 'sweet-bonanza-2500',
    title: 'Sweet Bonanza 2500',
    subtitle: 'Cascatas Pay-Anywhere • Bombas até 2500×',
    provider: 'Ferrão Play',
    thumbnail: sweetBonanzaThumb,
    rtp: 96.53,
    maxWinMultiplier: 25000,
    volatility: 'high',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['WebGL PixiJS', 'Compra de Bónus', 'Bombas 2500×'],
    accentColor: '#f43f5e',
    gridLabel: '6×5 Tumble',
  },
  {
    id: 'sugar-rush-1000',
    title: 'Sugar Rush 1000',
    subtitle: '7×7 Cluster Pays • Células Multiplicadoras até 1024×',
    provider: 'Ferrão Play',
    thumbnail: sugarRush1000Thumb,
    rtp: 96.53,
    maxWinMultiplier: 25000,
    volatility: 'extreme',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['7×7 Cluster', 'Spots 1024×', 'Super 500×'],
    accentColor: '#ec4899',
    gridLabel: '7×7 Cluster',
  },
  {
    id: '5-lions-megaways',
    title: '5 Lions Megaways',
    subtitle: 'Até 200.704 Megaways • Leão Wild até 40× • 7 Opções FS',
    provider: 'Ferrão Play',
    thumbnail: fiveLionsThumb,
    rtp: 96.50,
    maxWinMultiplier: 5000,
    volatility: 'extreme',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['200.704 Ways', 'Wild 40×', '7 Opções FS'],
    accentColor: '#E5B84B',
    gridLabel: '200.704 Megaways',
  },
  {
    id: 'le-bandit',
    title: 'Le Bandit',
    subtitle: '6×5 Cluster Pays • Super Cascade • Quadrados de Ouro até 10.000×',
    provider: 'Ferrão Play',
    thumbnail: leBanditThumb,
    rtp: 96.34,
    maxWinMultiplier: 10000,
    volatility: 'medium',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['6×5 Cluster', 'Quadrados Ouro', '3 Modos FS'],
    accentColor: '#f59e0b',
    gridLabel: '6×5 Super Cascade',
  },
  {
    id: 'zeus-vs-hades',
    title: 'Zeus vs Hades – Gods of War',
    subtitle: '5×5 • 15 Linhas • Wilds Expansíveis até 100× • Olympus & Hades',
    provider: 'Ferrão Play',
    thumbnail: zeusVsHadesThumb,
    rtp: 96.05,
    maxWinMultiplier: 15000,
    volatility: 'extreme',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['Olympus & Hades', 'Wilds 100×', 'Sticky FS'],
    accentColor: '#38bdf8',
    gridLabel: '5×5 • 15 Linhas',
  },
  {
    id: 'power-of-merlin-megaways',
    title: 'Power of Merlin Megaways',
    subtitle: 'Até 117.649 Megaways • Raio Wild • Roda de Gamble • 40.000×',
    provider: 'Ferrão Play',
    thumbnail: powerOfMerlinThumb,
    rtp: 96.08,
    maxWinMultiplier: 40000,
    volatility: 'high',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['117.649 Ways', 'Raio Wild', 'Gamble FS'],
    accentColor: '#6366f1',
    gridLabel: '117.649 Megaways',
  },
  {
    id: 'rip-city',
    title: 'RIP City',
    subtitle: '5×5 • Wild Cats até 200× • Ro$$ e Maxx Bonus',
    provider: 'Ferrão Play',
    thumbnail: import.meta.env.BASE_URL + 'assets/rip-city/banner.jpeg',
    rtp: 96.22,
    maxWinMultiplier: 12500,
    volatility: 'medium',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['19 Linhas', 'FeatureSpins™', 'Compra de Bónus'],
    accentColor: '#b4fb45',
    gridLabel: '19 Linhas',
  },
  {
    id: 'hand-of-anubis',
    title: 'Hand of Anubis',
    subtitle: '5×6 Cluster Pays • Soul Orbs • Underworld & Judgment até 10.000×',
    provider: 'Ferrão Play',
    thumbnail: handOfAnubisThumb,
    rtp: 96.13,
    maxWinMultiplier: 10000,
    volatility: 'extreme',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['5×6 Cluster', 'Soul Orbs', 'Underworld & Judgment'],
    accentColor: '#10b981',
    gridLabel: '5×6 Cluster',
  },
  {
    id: 'ferrao-forge',
    title: 'Ferrão Forge',
    subtitle: '20 linhas • Cascatas e multiplicadores persistentes nas jogadas grátis',
    provider: 'Ferrão Play',
    thumbnail: forgeThumb,
    rtp: 96.49,
    maxWinMultiplier: 5000,
    volatility: 'high',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['20 linhas', 'Hot Spots', 'Compra de bónus'],
    accentColor: '#85BB39',
    gridLabel: '5×3 · 20 linhas',
  },
  {
    id: 'ferrao-canyon',
    title: 'Ferrão Canyon',
    subtitle: 'Canyon Ways • Cascatas e Wilds multiplicativos',
    provider: 'Ferrão Play',
    thumbnail: canyonThumb,
    rtp: 96.5,
    maxWinMultiplier: 5000,
    volatility: 'high',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['Canyon Ways', 'Aposta Extra', 'Compra de bónus'],
    accentColor: '#ffad42',
    gridLabel: '200.704 Formas',
  },
  {
    id: 'sticky-diamonds',
    title: 'Sticky Diamonds',
    subtitle: '10 linhas • Diamantes Sticky nas Rodadas Grátis • Mystery Retrigger',
    provider: 'Ferrão Play',
    thumbnail: stickyThumb,
    rtp: 96.16,
    maxWinMultiplier: 2000,
    volatility: 'medium',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['10 linhas', 'Diamantes Sticky', 'Mystery Retrigger'],
    accentColor: '#d9b261',
    gridLabel: '5×3 · 10 linhas',
  },
  {
    id: 'dust-and-lead',
    title: 'Dust & Lead',
    subtitle: '5×5 • 15 Linhas • DuelReels™ VS até 100× • 3 Modos de Bónus',
    provider: 'Ferrão Play',
    thumbnail: dustAndLeadThumb,
    rtp: 96.38,
    maxWinMultiplier: 12500,
    volatility: 'high',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['DuelReels™', '3 Bónus', 'Compra de Bónus'],
    accentColor: '#d97706',
    gridLabel: '5×5 · 15 linhas',
  },
  {
    id: 'ferrao-minas',
    title: 'Ferrão Minas',
    subtitle: 'Encontra diamantes e levanta antes de tocar numa mina.',
    provider: 'Ferrão Originals',
    thumbnail: minasThumb,
    rtp: 98,
    maxWinMultiplier: 5_096_294,
    volatility: 'medium',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['Original', 'Minas', 'Diamantes'],
    accentColor: '#64edb4',
    gridLabel: '5×5',
  },
  {
    id: 'ferrao-hilo',
    title: 'Ferrão Hi-Lo',
    subtitle: 'Mais ou menos? Prevê a próxima carta e decide quando levantar.',
    provider: 'Ferrão Originals',
    thumbnail: hiloThumb,
    rtp: 98,
    maxWinMultiplier: 10_000,
    volatility: 'medium',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'playable',
    tags: ['Original', 'Cartas', 'Mais ou Menos'],
    accentColor: '#eec782',
    gridLabel: 'A a K',
  },
  {
    id: 'candy-bomb-blitz',
    title: 'Candy Bomb Blitz',
    subtitle: 'Hold & Spin • Jackpots Acumulados Royal',
    provider: 'Ferrão Play',
    thumbnail: candyBombBlitzThumb,
    rtp: 96.2,
    maxWinMultiplier: 15000,
    volatility: 'high',
    minBet: GLOBAL_BET_STEPS[0],
    maxBet: 50_000,
    betSteps: GLOBAL_BET_STEPS,
    status: 'coming_soon',
    tags: ['Hold & Spin', 'Jackpot'],
    accentColor: '#ec4899',
    gridLabel: '5×4 Hold',
  },
];

export { formatCoins, formatCompactCoins, formatWholeCoins } from '../formatMoney';
