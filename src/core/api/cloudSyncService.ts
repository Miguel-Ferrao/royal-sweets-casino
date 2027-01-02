import { restoreRound, saveProgress } from '../../games/ferrao-minas/engine';
import { restoreLedger } from '../battles/model';
/**
 * Royal Sweets — serviço de sincronização cloud (cPanel / PHP + MySQL).
 *
 * - O jogo funciona SEMPRE localmente (localStorage). A conta cloud é opcional.
 * - Com sessão iniciada: carrega o estado do servidor ao abrir, e sincroniza (debounce) após
 *   cada alteração relevante da carteira / progressão (rodadas, prémios, missões, recargas…).
 * - Proteção de conflitos entre dispositivos por timestamp (`base_updated_at` -> HTTP 409).
 * - NUNCA apaga progresso local sem antes guardar uma cópia de segurança em localStorage.
 */

import { restoreChallenges } from '../challenges/model';
import { sanitizeRecords, useProgressionStore } from '../progression/progressionStore';
import { compareProgress, effectiveTotalXp, exitPayload, mergePermanent } from './cloudConflict';
import { getVipTierForXp } from '../progression/vipConfig';
import {
  VALID_THEME_IDS,
  applyCasinoTheme,
  type CasinoThemeId,
} from '../progression/vipEconomyConfig';
import type { WalletTransaction } from '../types/game';
import {
  INITIAL_BALANCE,
  INITIAL_DIAMONDS,
  MAX_HISTORY_ITEMS,
  useWalletStore,
} from '../wallet/walletStore';
import { useCloudStore, type CloudUser } from './cloudStore';
import { cents, stored, coins, type Money } from '../money';
import { describeSyncError } from './syncErrors.ts';

// ---------------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------------
/** Base da API. Configurável via `VITE_API_URL` (ex.: `/api` ou `https://dominio.pt/api`). */
export const API_BASE: string = (
  (import.meta.env.VITE_API_URL as string | undefined) ?? '/api'
).replace(/\/+$/, '');

const TOKEN_KEY = 'royal-sweets-cloud-token';
const META_KEY = 'royal-sweets-cloud-meta-eur';
const BACKUP_KEY = 'royal-sweets-local-backup-v1';

const REQUEST_TIMEOUT_MS = 12_000;
const SAVE_DEBOUNCE_MS = 1_500;
const SAVE_MAX_WAIT_MS = 6_000;
const POLL_INTERVAL_MS = 30_000;
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 60_000;
const MAX_CONFLICT_RETRIES = 2;

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------
interface WinDto {
  tx_id: string;
  game_id: string;
  bet: Money;
  win: Money;
  multiplier: number;
  created_at?: number;
  ts?: number;
}

interface PlayerDto {
  coins: Money;
  diamonds: number;
  level: number;
  xp: number;
  vip_tier: string;
  state: Record<string, unknown>;
  updated_at: number;
}

interface StateResponse {
  ok: true;
  token?: string;
  user?: CloudUser;
  isAdmin?: boolean;
  is_fresh: boolean;
  player: PlayerDto;
  history: WinDto[];
}

interface Snapshot {
  coins: Money;
  diamonds: number;
  level: number;
  xp: number;
  vip_tier: string;
  state: Record<string, unknown>;
}

interface CloudMeta {
  user: CloudUser | null;
  baseUpdatedAt: number;
  dirty: boolean;
  lastWinTs: number;
  pendingReceipt?: string;
}

export interface CloudResult {
  ok: boolean;
  message?: string;
  field?: string;
}

class ApiError extends Error {
  status: number;
  code: string;
  data: Record<string, unknown>;

  constructor(status: number, code: string, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }
}

// ---------------------------------------------------------------------------
// Armazenamento local (token + metadados)
// ---------------------------------------------------------------------------
function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* quota / modo privado */
  }
}
function lsDel(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function defaultMeta(): CloudMeta {
  return { user: null, baseUpdatedAt: 0, dirty: false, lastWinTs: 0 };
}

function loadMeta(): CloudMeta {
  try {
    const raw = lsGet(META_KEY);
    if (!raw) return defaultMeta();
    const parsed = JSON.parse(raw) as Partial<CloudMeta>;
    return {
      user: parsed.user ?? null,
      baseUpdatedAt: Number(parsed.baseUpdatedAt) || 0,
      dirty: Boolean(parsed.dirty),
      lastWinTs: Number(parsed.lastWinTs) || 0,
      pendingReceipt: typeof parsed.pendingReceipt === 'string' ? parsed.pendingReceipt : undefined,
    };
  } catch {
    return defaultMeta();
  }
}

let meta: CloudMeta = loadMeta();

function saveMeta(): void {
  lsSet(META_KEY, JSON.stringify(meta));
}

function getToken(): string | null {
  const t = lsGet(TOKEN_KEY);
  return t && /^[a-f0-9]{64}$/i.test(t) ? t : null;
}

// ---------------------------------------------------------------------------
// Cliente HTTP
// ---------------------------------------------------------------------------
async function request<T>(
  method: 'GET' | 'POST',
  path: string,
  opts: { body?: unknown; token?: string | null; keepalive?: boolean } = {}
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: string | undefined;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  if (opts.token) {
    headers.Authorization = `Bearer ${opts.token}`;
    // Alternativa para alojamentos que removem o cabeçalho Authorization
    headers['X-Auth-Token'] = opts.token;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body,
      signal: controller.signal,
      keepalive: opts.keepalive,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'network', 'Sem ligação ao servidor.');
  } finally {
    window.clearTimeout(timer);
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }
  if (!data || typeof data !== 'object' || !('ok' in data)) {
    // Resposta que não é da nossa API (ex.: GitHub Pages sem PHP -> HTML 404)
    throw new ApiError(0, 'unavailable', 'Servidor da conta indisponível neste alojamento.');
  }
  if (data.ok !== true) {
    throw new ApiError(
      res.status,
      String(data.error ?? 'error'),
      String(data.message ?? 'Erro desconhecido.'),
      data
    );
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// Snapshot local <-> estado cloud
// ---------------------------------------------------------------------------
const PROGRESSION_SYNC_KEYS = [
  'totalXp',
  'inventory',
  'activeBoosters',
  'missionsDate',
  'missions',
  'dailyChestClaimed',
  'streakDay',
  'lastDailyClaimDate',
  'lastFreeWheelDate', 'wheelUsed', 'premiumSpins', 'superVouchers', 'lastWeekly', 'lastLegend',
  'tourSeason',
  'tourPoints',
  'claimedTourStages',
  'tourFinalChestClaimed',
  'favoriteGameIds',
  'battleXpId',
  'tournamentState',
  'tournamentHistory',
  'mechanicHunts',
  'bonusVouchers',
  'unlockedThemes',
  'activeTheme',
  'records',
  'achievements',
] as const;

const WALLET_SYNC_KEYS = [
  'battles',
  'vaultBalance',
  'rakebackBalance',
  'totalRakebackClaimed',
  'totalSpins',
  'totalWagered',
  'totalWon',
  'biggestWin',
  'biggestMultiplier',
  'lastRefillAt',
  'lastRescueAt',
  'rescuesToday',
] as const;

function buildSnapshot(): Snapshot {
  const w = useWalletStore.getState() as unknown as Record<string, unknown>;
  const p = useProgressionStore.getState() as unknown as Record<string, unknown>;

  const wallet: Record<string, unknown> = {};
  for (const k of WALLET_SYNC_KEYS) wallet[k] = w[k];
  wallet.minas = saveProgress(useWalletStore.getState().minas);
  wallet.history = (w.history as WalletTransaction[]).slice(0, MAX_HISTORY_ITEMS);

  const progression: Record<string, unknown> = {};
  for (const k of PROGRESSION_SYNC_KEYS) progression[k] = p[k];

  const level = Math.max(1, Math.floor(Number(p.level) || 1));
  const totalXp = Number(p.totalXp) || 0;
  return {
    coins: stored(w.balance),
    diamonds: Math.max(0, Math.floor(Number(w.diamonds) || 0)),
    level,
    xp: Math.max(0, Math.floor(Number(p.xp) || 0)),
    vip_tier: getVipTierForXp(totalXp, level).id,
    state: { v: 2, wallet, progression: { ...progression, xpFraction: Math.round((Number(p.xp) % 1) * 200) } },
  };
}

function acknowledgeMovements(lastId: unknown) {
  const { outbox } = useWalletStore.getState();
  const index = outbox.findIndex(([id]) => id === lastId);
  if (index < 0) return;
  applyingRemote = true;
  try {
    useWalletStore.setState({ outbox: outbox.slice(index + 1) });
  } finally {
    applyingRemote = false;
  }
}

function fingerprint(snap: Snapshot): string {
  return JSON.stringify(snap);
}

function hasLocalProgress(): boolean {
  const w = useWalletStore.getState();
  const p = useProgressionStore.getState();
  return (
    w.totalSpins > 0 ||
    w.history.length > 0 ||
    Number(w.vaultBalance) > 0 ||
    Number(w.rakebackBalance) > 0 ||
    Math.abs(Number(w.balance) - INITIAL_BALANCE) > 0.005 ||
    w.diamonds !== INITIAL_DIAMONDS ||
    p.level > 1 ||
    p.tournamentState.tournamentSession !== null || p.tournamentHistory.length > 0 ||
    p.totalXp > 0
  );
}

function collectWins(sinceTs: number): WinDto[] {
  const history = useWalletStore.getState().history;
  const wins: WinDto[] = [];
  for (const tx of history) {
    if (tx.type !== 'win' || tx.timestamp <= sinceTs) continue;
    const mult = tx.multiplier && tx.multiplier > 0 ? tx.multiplier : 0;
    wins.push({
      tx_id: tx.id,
      game_id: tx.gameId,
      // Only pre-migration history lacks the original stake.
      bet: tx.betAmount ?? (cents(mult) > 0n ? coins((cents(tx.amount) * 100n + cents(mult) / 2n) / cents(mult)) : 0),
      win: tx.amount,
      multiplier: mult,
      ts: tx.timestamp,
    });
  }
  wins.sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
  return wins.slice(-200);
}

function maxWinTs(wins: WinDto[], fallback: number): number {
  return wins.reduce((m, w) => Math.max(m, w.ts ?? 0), fallback);
}

function matchesType(initial: unknown, value: unknown): boolean {
  if (Array.isArray(initial)) return Array.isArray(value);
  if (initial === null) return value === null || typeof value === 'string' || typeof value === 'number';
  if (typeof initial === 'object') return typeof value === 'object' && value !== null && !Array.isArray(value);
  return typeof value === typeof initial;
}

/** Usa o valor do servidor se o tipo for compatível; caso contrário o valor inicial da store. */
function pickTyped(
  source: Record<string, unknown>,
  initial: Record<string, unknown>,
  keys: readonly string[]
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const init = initial[k];
    const v = source[k];
    if (v !== undefined && matchesType(init, v)) {
      out[k] =
        init && typeof init === 'object' && !Array.isArray(init)
          ? { ...(init as Record<string, unknown>), ...(v as Record<string, unknown>) }
          : v;
    } else {
      out[k] = init;
    }
  }
  return out;
}

function winsToTransactions(wins: WinDto[]): WalletTransaction[] {
  return wins.map((w) => ({
    id: w.tx_id,
    timestamp: w.created_at ?? Date.now(),
    type: 'win' as const,
    amount: stored(w.win),
    betAmount: stored(w.bet),
    balanceAfter: 0,
    gameId: w.game_id,
    gameTitle: w.game_id,
    label: 'Prémio de Rodada',
    multiplier: w.multiplier > 0 ? w.multiplier : undefined,
  }));
}

function applyPlayerToStores(data: StateResponse): void {
  const player = data.player;
  const state = (player.state && typeof player.state === 'object' ? player.state : {}) as Record<string, unknown>;
  const w = (state.wallet && typeof state.wallet === 'object' ? state.wallet : {}) as Record<string, unknown>;
  const p = (state.progression && typeof state.progression === 'object' ? state.progression : {}) as Record<string, unknown>;

  const walletInit = useWalletStore.getInitialState() as unknown as Record<string, unknown>;
  const progInit = useProgressionStore.getInitialState() as unknown as Record<string, unknown>;

  const history = Array.isArray(w.history)
    ? (w.history as WalletTransaction[]).slice(0, MAX_HISTORY_ITEMS)
    : winsToTransactions(data.history ?? []).slice(0, MAX_HISTORY_ITEMS);

  const pickedWallet = pickTyped(w, walletInit, WALLET_SYNC_KEYS);
  useWalletStore.setState({
    ...(pickedWallet as object),
    outbox: [],
    minas: restoreRound(w.minas),
    battles: restoreLedger(pickedWallet.battles),
    balance: stored(player.coins),
    totalWagered: stored(w.totalWagered),
    totalWon: stored(w.totalWon),
    biggestWin: stored(w.biggestWin),
    diamonds: player.diamonds,
    vaultBalance: stored(w.vaultBalance),
    rakebackBalance: stored(w.rakebackBalance),
    totalRakebackClaimed: stored(w.totalRakebackClaimed),
    history,
  });

  const pickedProg = pickTyped(p, progInit, PROGRESSION_SYNC_KEYS);
  const safeLevel = Math.max(1, Math.floor(Number(player.level) || 1));
  const safeXp = Math.max(0, Math.floor(Number(player.xp) || 0)) + (Number(p.xpFraction) || 0) / 200;
  const alignedTotalXp = typeof p.totalXp === 'number' ? Math.max(0, p.totalXp) : effectiveTotalXp(player);

  const rawThemes = Array.isArray(pickedProg.unlockedThemes)
    ? (pickedProg.unlockedThemes as unknown[]).filter((t): t is CasinoThemeId =>
        VALID_THEME_IDS.includes(t as CasinoThemeId)
      )
    : [];
  const unlockedThemes = Array.from(new Set<CasinoThemeId>(['royal-midnight', ...rawThemes]));
  const candidateTheme = pickedProg.activeTheme as CasinoThemeId | undefined;
  const activeTheme: CasinoThemeId =
    candidateTheme && unlockedThemes.includes(candidateTheme)
      ? candidateTheme
      : 'royal-midnight';

  useProgressionStore.setState({
    ...(pickedProg as object),
    ...restoreChallenges(pickedProg),
    level: safeLevel,
    xp: safeXp,
    totalXp: alignedTotalXp,
    bonusVouchers: Math.max(0, Math.floor(Number(pickedProg.bonusVouchers) || 0)),
    unlockedThemes,
    activeTheme,
    records: sanitizeRecords(pickedProg.records),
    achievements:
      pickedProg.achievements && typeof pickedProg.achievements === 'object'
        ? (pickedProg.achievements as ReturnType<typeof useProgressionStore.getState>['achievements'])
        : {},
  });

  applyCasinoTheme(activeTheme);

  try {
    useProgressionStore.getState().ensureDailyReset();
    useProgressionStore.getState().evaluateAchievements({ silent: true });
  } catch {
    /* ignore */
  }
}

function backupLocal(): boolean {
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify({ savedAt: Date.now(), userId: meta.user?.id, snapshot: buildSnapshot() }));
    return true;
  } catch {
    return false;
  }
}

function permanent(snap: Snapshot) {
  const w = (snap.state.wallet ?? {}) as Record<string, unknown>;
  const p = (snap.state.progression ?? {}) as Record<string, unknown>;
  return {
    unlockedThemes: Array.isArray(p.unlockedThemes) ? p.unlockedThemes.filter(t => VALID_THEME_IDS.includes(t)) : [],
    records: sanitizeRecords(p.records),
    achievements: (p.achievements ?? {}) as ReturnType<typeof mergePermanent>['achievements'],
    biggestWin: stored(w.biggestWin),
    biggestMultiplier: Number(stored(w.biggestMultiplier)),
  };
}

// Never reconstruct a live wallet (including the current Minas layout) just to merge records.
function preservePermanent(other: Snapshot): boolean {
  const before = permanent(buildSnapshot());
  const merged = mergePermanent(before, permanent(other));
  const { biggestWin, biggestMultiplier, unlockedThemes, achievements, records } = merged;
  if (JSON.stringify(before) === JSON.stringify({ unlockedThemes, records, achievements, biggestWin, biggestMultiplier })) return false;
  applyingRemote = true;
  try {
    useWalletStore.setState({ biggestWin, biggestMultiplier });
    useProgressionStore.setState({ unlockedThemes: unlockedThemes as CasinoThemeId[], achievements, records });
  } finally {
    applyingRemote = false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Motor de sincronização
// ---------------------------------------------------------------------------
let initialized = false;
let subscribed = false;
let syncEnabled = false;
let applyingRemote = false;
let sessionToken: string | null = null;
let restoring = false;
let observingOffline = false;
let conflictRetries = 0;
let retryAfter = 0;
let checkAfterSpin = false;
let pendingExit = false;
let saving = false;
let savePending = false;
let busy = false;
let deferredRemote: StateResponse | null = null;
let pendingFresh: StateResponse | null = null;
let lastSavedFp = '';
let firstDirtyAt = 0;
let saveTimer: number | null = null;
let retryTimer: number | null = null;
let retryDelay = RETRY_MIN_MS;

const cloud = () => useCloudStore.getState();

function clearTimers(): void {
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  if (retryTimer !== null) window.clearTimeout(retryTimer);
  saveTimer = null;
  retryTimer = null;
}

function scheduleSave(delay = SAVE_DEBOUNCE_MS): void {
  if (!syncEnabled || retryAfter > Date.now()) return;
  if (deferredRemote || checkAfterSpin) {
    // A Turbo sequence can overtake a pending snapshot before the animation ends.
    if (!deferredRemote || compareProgress(buildSnapshot(), deferredRemote.player) <= 0) return;
    resolveRemote(deferredRemote, 'deferred');
    return;
  }
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  const now = Date.now();
  if (!firstDirtyAt) firstDirtyAt = now;
  const remaining = Math.max(0, firstDirtyAt + SAVE_MAX_WAIT_MS - now);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    void saveNow();
  }, Math.min(delay, remaining));
}

function scheduleRetry(fn: () => void): void {
  if (retryTimer !== null) window.clearTimeout(retryTimer);
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    fn();
  }, retryDelay);
  retryDelay = Math.min(RETRY_MAX_MS, retryDelay * 2);
}

function onLocalChange(): void {
  if (applyingRemote || (!syncEnabled && !observingOffline) || sessionToken !== getToken()) return;
  if (fingerprint(buildSnapshot()) === lastSavedFp) return;
  if (!meta.dirty) {
    meta.dirty = true;
    saveMeta();
  }
  scheduleSave();
}

function ensureSubscribed(): void {
  if (subscribed) return;
  subscribed = true;
  useWalletStore.subscribe(onLocalChange);
  useProgressionStore.subscribe(onLocalChange);
}

function startSync(): void {
  sessionToken = getToken();
  observingOffline = false;
  syncEnabled = true;
  ensureSubscribed();
  lastSavedFp = fingerprint(buildSnapshot());
  retryDelay = RETRY_MIN_MS;
  cloud()._set({ status: 'synced', lastSyncAt: Date.now() });
}

function stopSync(): void {
  syncEnabled = false;
  sessionToken = null;
  observingOffline = false;
  restoring = false;
  checkAfterSpin = pendingExit = saving = false;
  retryAfter = conflictRetries = 0;
  clearTimers();
  firstDirtyAt = 0;
  savePending = false;
  deferredRemote = null;
}

/** Substitui o estado local pelo do servidor (guarda cópia de segurança se houver diferenças). */
function adoptRemote(data: StateResponse, opts: { backup: boolean; notice?: string }): void {
  let backedUp = false;
  if (opts.backup && (meta.dirty || hasLocalProgress()) && fingerprint(buildSnapshot()) !== fingerprint(snapshotOf(data.player))) {
    backedUp = backupLocal();
    if (!backedUp) throw new Error('Sem espaço para guardar a cópia local. Liberta espaço e volta a sincronizar.');
  }
  clearTimers();
  retryAfter = conflictRetries = 0;
  applyingRemote = true;
  try {
    applyPlayerToStores(data);
  } finally {
    applyingRemote = false;
  }
  meta.pendingReceipt = undefined;
  meta.baseUpdatedAt = data.player.updated_at;
  meta.dirty = false;
  firstDirtyAt = 0;
  const remoteWins = Array.isArray(
    (data.player.state?.wallet as Record<string, unknown> | undefined)?.history
  )
    ? ((data.player.state.wallet as Record<string, unknown>).history as WalletTransaction[])
    : [];
  meta.lastWinTs = remoteWins.reduce(
    (m, tx) => (tx.type === 'win' ? Math.max(m, tx.timestamp) : m),
    meta.lastWinTs
  );
  saveMeta();
  lastSavedFp = fingerprint(buildSnapshot());
  const parts = [opts.notice, backedUp ? 'Guardámos uma cópia de segurança do progresso local deste dispositivo.' : null].filter(Boolean);
  cloud()._set({
    status: 'synced',
    lastSyncAt: Date.now(),
    notice: parts.length ? parts.join(' ') : null,
  });
}

function snapshotOf({ coins, diamonds, level, xp, vip_tier, state }: PlayerDto): Snapshot {
  return { coins, diamonds, level, xp, vip_tier, state };
}

function queueLocalSave() {
  meta.dirty = true;
  lastSavedFp = '';
  saveMeta();
  if (conflictRetries > MAX_CONFLICT_RETRIES) {
    retryAfter = Date.now() + POLL_INTERVAL_MS;
    clearTimers();
    cloud()._set({ status: 'pending', notice: 'Conflitos repetidos. O progresso ficou neste dispositivo. Vamos voltar a tentar.' });
    return;
  }
  cloud()._set({ status: 'syncing' });
  scheduleSave(0);
}

type Source = 'restore' | 'poll' | 'conflict' | 'deferred' | 'login';

/** Only compare snapshots belonging to the same account. New accounts still require explicit import. */
function resolveRemote(data: StateResponse, source: Source) {
  const local = buildSnapshot();
  const remote = data.player;
  const order = compareProgress(local, remote);
  const retries = source === 'conflict' ? conflictRetries + 1 : 0;
  const sameRevision = remote.updated_at === meta.baseUpdatedAt;
  // A POST may have reached the server mid-spin without its response reaching this device.
  // At parity only our own pending receipt proves this is an intermediate save.
  const ownWrite = meta.dirty && !!meta.pendingReceipt && remote.state.syncReceipt === meta.pendingReceipt;
  const retain = order > 0 || (order === 0 && (ownWrite || source === 'deferred' ||
    ((source === 'restore' || source === 'login') && sameRevision && meta.dirty)));

  if (ownWrite) acknowledgeMovements(remote.state.lastMovement);
  if (retain) {
    deferredRemote = null;
    checkAfterSpin = false;
    meta.baseUpdatedAt = remote.updated_at;
    preservePermanent(remote);
    conflictRetries = retries;
    cloud()._set({ notice: 'Mantivemos o progresso mais avançado deste dispositivo.' });
    queueLocalSave();
    return;
  }

  if (order === 0 && source === 'restore' && sameRevision) {
    if (preservePermanent(remote) || remote.vip_tier !== local.vip_tier) queueLocalSave();
    return;
  }

  if (busy) {
    // At parity do not retain a stale financial snapshot. Ask the server again after settlement.
    if (order < 0) deferredRemote = data;
    else checkAfterSpin = true;
    clearTimers();
    cloud()._set({ status: 'pending', notice: 'Vamos verificar o progresso da conta no fim da jogada.' });
    return;
  }
  try {
    adoptRemote(data, {
      backup: meta.dirty || source === 'conflict' || source === 'deferred',
      notice: 'Progresso atualizado a partir da tua conta.',
    });
  } catch (error) {
    // Quota failure: retain the original local state and repeat the GET, never POST over it.
    stopSync();
    cloud()._set({ status: 'offline', notice: (error as Error).message });
    scheduleRetry(() => void restoreSession());
    return;
  }
  if (preservePermanent(local) || remote.vip_tier !== buildSnapshot().vip_tier) {
    conflictRetries = retries;
    queueLocalSave();
  }
}

async function saveNow(opts: { keepalive?: boolean } = {}): Promise<void> {
  const token = getToken();
  if (!syncEnabled || !token || sessionToken !== token || deferredRemote || checkAfterSpin) return;
  if (retryAfter > Date.now()) return;
  if (retryAfter) retryAfter = conflictRetries = 0;
  if (saving) {
    savePending = true;
    pendingExit ||= !!opts.keepalive;
    return;
  }
  clearTimers();
  const snap = buildSnapshot();
  const fp = fingerprint(snap);
  const wins = collectWins(meta.lastWinTs);
  if (fp === lastSavedFp && wins.length === 0) {
    meta.dirty = false;
    firstDirtyAt = 0;
    saveMeta();
    return;
  }

  const syncReceipt = meta.pendingReceipt ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
  const movements = useWalletStore.getState().outbox;
  const lastMovement = movements.at(-1)?.[0];
  const full = { base_updated_at: meta.baseUpdatedAt, ...snap, state: { ...snap.state, syncReceipt, lastMovement }, movements, wins };
  const body = opts.keepalive ? exitPayload(full) : full;
  if (!body) {
    // The critical state alone exceeds the browser quota. Do not lose or truncate it.
    meta.dirty = true;
    saveMeta();
    cloud()._set({ status: 'pending', notice: 'Gravação completa pendente. Vamos retomá-la quando voltares.' });
    scheduleRetry(() => void saveNow());
    return;
  }

  // Keep the previous receipt through a retry: the preceding response can be lost.
  meta.pendingReceipt = syncReceipt;
  meta.dirty = true;
  saveMeta();
  saving = true;
  cloud()._set({ status: 'syncing' });
  try {
    const res = await request<{ updated_at: number }>('POST', '/state/save.php', {
      token, keepalive: opts.keepalive, body,
    });
    if (token !== sessionToken || token !== getToken()) return;
    retryAfter = conflictRetries = 0;
    meta.baseUpdatedAt = res.updated_at;
    acknowledgeMovements(lastMovement);
    // A reduced exit request must not acknowledge omitted history or skip unsent wins.
    meta.pendingReceipt = undefined;
    if (body.wins.length === wins.length) meta.lastWinTs = maxWinTs(wins, meta.lastWinTs);
    lastSavedFp = body === full ? fp : '';
    meta.dirty = body !== full || fingerprint(buildSnapshot()) !== fp;
    firstDirtyAt = 0;
    saveMeta();
    retryDelay = RETRY_MIN_MS;
    cloud()._set({ status: meta.dirty ? 'pending' : 'synced', lastSyncAt: Date.now() });
  } catch (err) {
    if (token !== sessionToken || token !== getToken()) return;
    const e = err as ApiError;
    if (e.status === 409 && e.code === 'conflict') {
      resolveRemote(e.data as unknown as StateResponse, 'conflict');
    } else if (e.status === 401) {
      handleUnauthorized();
    } else {
      const field = typeof e.data?.field === 'string' ? e.data.field : undefined;
      cloud()._set({ status: 'offline', notice: e.isNetwork ? null : describeSyncError(e.code, e.message, field) });
      scheduleRetry(() => void saveNow());
    }
  } finally {
    if (token === sessionToken && token === getToken()) {
      saving = false;
      const exit = pendingExit && (!opts.keepalive || fingerprint(buildSnapshot()) !== fp);
      const pending = savePending;
      pendingExit = savePending = false;
      if (meta.dirty && syncEnabled && !retryTimer && !deferredRemote && !checkAfterSpin) {
        if (exit || (opts.keepalive && conflictRetries > 0)) void saveNow({ keepalive: true });
        else if (pending || conflictRetries) scheduleSave(0);
        else if (saveTimer === null) scheduleSave();
      }
    }
  }
}

function resolveIsAdmin(res: { isAdmin?: boolean; user?: CloudUser }): boolean {
  return res.isAdmin === true || res.user?.isAdmin === true;
}

function handleUnauthorized(): void {
  stopSync();
  lsDel(TOKEN_KEY);
  // Retain account ownership for re-authentication after expiry, never for another user.
  saveMeta();
  cloud()._set({
    status: 'anonymous',
    user: null,
    isAdmin: false,
    pendingImport: null,
    notice: 'A sessão expirou. Inicia sessão novamente — o teu progresso local foi mantido.',
  });
}

/** Compara estado local com o servidor depois do login / ao abrir a app. */
function reconcile(res: StateResponse): void {
  if (res.is_fresh) {
    if (hasLocalProgress()) {
      pendingFresh = res;
      meta.baseUpdatedAt = res.player.updated_at;
      saveMeta();
      stopSync();
      const w = useWalletStore.getState();
      cloud()._set({
        status: 'awaiting_import',
        pendingImport: {
          coins: w.balance,
          diamonds: w.diamonds,
          level: useProgressionStore.getState().level,
        },
      });
      return;
    }
    adoptRemote(res, { backup: false });
  } else {
    adoptRemote(res, { backup: true, notice: 'Progresso carregado da tua conta.' });
  }
  pendingFresh = null;
  cloud()._set({ pendingImport: null });
  startSync();
  if (!res.is_fresh && res.player.vip_tier !== buildSnapshot().vip_tier) {
    meta.dirty = true;
    saveMeta();
    lastSavedFp = '';
    scheduleSave(1_000);
  }
}

async function restoreSession(): Promise<void> {
  const token = getToken();
  if (!token || restoring || syncEnabled) return;
  restoring = true;
  sessionToken = token;
  const before = fingerprint(buildSnapshot());
  cloud()._set({ status: 'connecting', user: meta.user });
  try {
    const res = await request<StateResponse>('GET', '/state/get.php', { token });
    if (token !== sessionToken || token !== getToken()) return;
    clearTimers();
    const switched = !meta.user || (res.user && meta.user.id !== res.user.id);
    if (res.user) meta.user = res.user;
    if (before !== fingerprint(buildSnapshot())) meta.dirty = true;
    cloud()._set({ user: meta.user, isAdmin: resolveIsAdmin(res) });
    saveMeta();
    if (res.is_fresh || switched) {
      reconcile(res);
      return;
    }
    startSync();
    resolveRemote(res, 'restore');
  } catch (err) {
    if (token !== sessionToken || token !== getToken()) return;
    const e = err as ApiError;
    if (e.status === 401) handleUnauthorized();
    else {
      // Observe offline play, but no POST is allowed until GET has validated the session.
      observingOffline = true;
      ensureSubscribed();
      lastSavedFp = before;
      onLocalChange();
      cloud()._set({ status: 'offline', user: meta.user });
      scheduleRetry(() => void restoreSession());
    }
  } finally {
    if (sessionToken === token) restoring = false;
  }
}

async function pollRemote(): Promise<void> {
  const token = getToken();
  if (!token || token !== sessionToken || !syncEnabled || saving || busy) return;
  if (meta.dirty) {
    void saveNow();
    return;
  }
  const base = meta.baseUpdatedAt;
  const stale = () => token !== sessionToken || token !== getToken() || saving || base !== meta.baseUpdatedAt;
  try {
    const me = await request<{ updated_at: number; isAdmin?: boolean; user?: CloudUser }>('GET', '/auth/me.php', { token });
    if (stale()) return;
    if (typeof me.isAdmin === 'boolean' || typeof me.user?.isAdmin === 'boolean') {
      cloud()._set({ isAdmin: resolveIsAdmin(me) });
    }
    if (me.updated_at !== base) {
      const res = await request<StateResponse>('GET', '/state/get.php', { token });
      if (!stale()) resolveRemote(res, 'poll');
    } else if (cloud().status === 'offline') {
      cloud()._set({ status: 'synced', lastSyncAt: Date.now() });
    }
  } catch (err) {
    if (stale()) return;
    if ((err as ApiError).status === 401) handleUnauthorized();
    else cloud()._set({ status: 'offline' });
  }
}

function attachGlobalListeners(): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (syncEnabled && meta.dirty) void saveNow({ keepalive: true });
    } else {
      void pollRemote();
    }
  });
  window.addEventListener('pagehide', () => {
    if (syncEnabled && meta.dirty) void saveNow({ keepalive: true });
  });
  window.addEventListener('online', () => {
    if (!getToken()) return;
    if (!syncEnabled && cloud().status === 'offline') {
      void restoreSession();
    } else {
      void pollRemote();
    }
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void pollRemote();
  }, POLL_INTERVAL_MS);
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------
async function authenticate(
  mode: 'login' | 'register',
  creds: { email: string; password: string; username?: string }
): Promise<CloudResult> {
  try {
    const res = await request<StateResponse & { token: string; user: CloudUser }>(
      'POST',
      mode === 'login' ? '/auth/login.php' : '/auth/register.php',
      { body: creds }
    );
    const sameAccount = !!res.user && res.user.id === meta.user?.id;
    if (!sameAccount && !res.is_fresh && hasLocalProgress() && !backupLocal()) {
      return { ok: false, message: 'Sem espaço para guardar a cópia local. Liberta espaço e tenta novamente.' };
    }
    stopSync();
    lsSet(TOKEN_KEY, res.token);
    meta = sameAccount ? { ...meta, user: res.user } :
      { user: res.user, baseUpdatedAt: res.player.updated_at, dirty: false, lastWinTs: 0 };
    saveMeta();
    cloud()._set({ user: res.user, isAdmin: resolveIsAdmin(res), notice: null });
    if (sameAccount && !res.is_fresh) {
      startSync();
      resolveRemote(res, 'login');
    } else reconcile(res);
    return { ok: true };
  } catch (err) {
    const e = err as ApiError;
    return {
      ok: false,
      message: e.isNetwork
        ? e.code === 'unavailable'
          ? 'O servidor da conta não está disponível neste alojamento. O jogo continua guardado localmente.'
          : 'Sem ligação ao servidor. Verifica a internet e tenta novamente.'
        : e.message,
      field: typeof e.data?.field === 'string' ? e.data.field : undefined,
    };
  }
}

async function confirmImport(): Promise<CloudResult> {
  const token = getToken();
  if (!token || !pendingFresh) return { ok: false, message: 'Sessão em falta.' };
  const snap = buildSnapshot();
  const wins = collectWins(0);
  const movements = useWalletStore.getState().outbox;
  try {
    const res = await request<{ updated_at: number }>('POST', '/state/import-local.php', {
      token,
      body: { ...snap, wins, movements },
    });
    if (token !== getToken()) return { ok: false, message: 'A sessão mudou.' };
    meta.baseUpdatedAt = res.updated_at;
    acknowledgeMovements(movements.at(-1)?.[0]);
    meta.lastWinTs = maxWinTs(wins, 0);
    meta.dirty = fingerprint(snap) !== fingerprint(buildSnapshot());
    saveMeta();
    pendingFresh = null;
    startSync();
    lastSavedFp = fingerprint(snap);
    if (meta.dirty) scheduleSave(0);
    cloud()._set({
      pendingImport: null,
      status: 'synced',
      lastSyncAt: Date.now(),
      notice: 'Progresso local importado para a tua conta.',
    });
    return { ok: true };
  } catch (err) {
    const e = err as ApiError;
    if (token !== getToken()) return { ok: false, message: 'A sessão mudou.' };
    if (e.status === 409 && e.code === 'not_fresh') {
      if (!backupLocal()) return { ok: false, message: 'Sem espaço para a cópia local. O progresso foi mantido.' };
      adoptRemote(e.data as unknown as StateResponse, {
        backup: false,
        notice: 'A conta já tinha progresso na cloud — foi carregado esse progresso.',
      });
      pendingFresh = null;
      cloud()._set({ pendingImport: null });
      startSync();
      return { ok: true };
    }
    if (e.status === 401) {
      handleUnauthorized();
      return { ok: false, message: 'A sessão expirou. Inicia sessão novamente.' };
    }
    return {
      ok: false,
      message: e.isNetwork
        ? 'Sem ligação ao servidor. O teu progresso local continua intacto — tenta novamente.'
        : e.message,
    };
  }
}

/** "Não importar": guarda cópia de segurança local e começa com a conta cloud nova. */
function declineImport(): void {
  const fresh = pendingFresh;
  if (!fresh) {
    cloud()._set({ pendingImport: null });
    return;
  }
  if (!backupLocal()) {
    cloud()._set({ notice: 'Sem espaço para guardar uma cópia. O progresso local foi mantido.' });
    return;
  }
  adoptRemote(fresh, {
    backup: false,
    notice: 'Cópia de segurança do progresso local guardada neste dispositivo.',
  });
  pendingFresh = null;
  cloud()._set({ pendingImport: null });
  startSync();
}

async function logout(): Promise<void> {
  const token = getToken();
  if (token && sessionToken && sessionToken !== token) return;
  if (token && syncEnabled && meta.dirty) {
    try {
      await saveNow();
    } catch {
      /* best effort */
    }
  }
  stopSync();
  if (token) {
    try {
      await request('POST', '/auth/logout.php', { token });
    } catch {
      /* best effort */
    }
  }
  if (token !== getToken()) return;
  lsDel(TOKEN_KEY);
  meta = defaultMeta();
  saveMeta();
  pendingFresh = null;
  cloud()._set({
    status: 'anonymous',
    user: null,
    isAdmin: false,
    pendingImport: null,
    lastSyncAt: null,
    notice: null,
  });
}

async function adminSetBalance(
  mode: 'set' | 'add',
  amount: Money
): Promise<CloudResult & { coins?: Money }> {
  const token = getToken();
  if (!token) return { ok: false, message: 'Sessão em falta.' };
  const safeAmount = stored(amount, -1);
  if (safeAmount === -1) {
    return { ok: false, message: 'Valor inválido.' };
  }
  if (syncEnabled && meta.dirty) {
    await saveNow();
  }
  if (useWalletStore.getState().outbox.length || saving) {
    return { ok: false, message: 'A sincronização tem movimentos pendentes. Tenta novamente após a gravação.' };
  }
  const hadDirty = meta.dirty;
  try {
    const res = await request<{ coins: Money; updated_at: number }>(
      'POST',
      '/admin/set-balance.php',
      { token, body: { mode, amount: safeAmount } }
    );
    if (token !== getToken()) return { ok: false, message: 'A sessão mudou.' };
    const nextCoins = stored(res.coins);
    clearTimers();
    applyingRemote = true;
    try {
      useWalletStore.setState({ balance: nextCoins });
    } finally {
      applyingRemote = false;
    }
    meta.baseUpdatedAt = res.updated_at;
    meta.pendingReceipt = undefined;
    conflictRetries = 0;
    retryAfter = 0;
    if (hadDirty) {
      meta.dirty = true;
      lastSavedFp = '';
      saveMeta();
      if (syncEnabled) scheduleSave(0);
      cloud()._set({ status: 'pending', lastSyncAt: Date.now(), notice: null });
    } else {
      meta.dirty = false;
      firstDirtyAt = 0;
      lastSavedFp = fingerprint(buildSnapshot());
      saveMeta();
      cloud()._set({ status: 'synced', lastSyncAt: Date.now(), notice: null });
    }
    return { ok: true, coins: nextCoins };
  } catch (err) {
    if (token !== getToken()) return { ok: false, message: 'A sessão mudou.' };
    const e = err as ApiError;
    if (e.status === 401) {
      handleUnauthorized();
      return { ok: false, message: 'A sessão expirou. Inicia sessão novamente.' };
    }
    if (e.status === 403) {
      cloud()._set({ isAdmin: false });
      return { ok: false, message: e.message || 'Sem permissão de administrador.' };
    }
    const field = typeof e.data?.field === 'string' ? e.data.field : undefined;
    return {
      ok: false,
      message: e.isNetwork
        ? 'Sem ligação ao servidor. Tenta novamente.'
        : describeSyncError(e.code, e.message, field),
    };
  }
}

/** Indica se uma slot está a meio de uma rodada (evita trocar o estado a meio da animação). */
function setBusy(value: boolean): void {
  busy = value;
  if (busy || !syncEnabled || sessionToken !== getToken()) return;
  if (deferredRemote) {
    const data = deferredRemote;
    deferredRemote = null;
    resolveRemote(data, 'deferred');
  } else if (checkAfterSpin) {
    checkAfterSpin = false;
    void pollRemote();
  }
}

function init(): void {
  if (initialized) return;
  initialized = true;
  attachGlobalListeners();
  if (getToken()) {
    meta = loadMeta();
    cloud()._set({ status: 'connecting', user: meta.user });
    void restoreSession();
  }
}

function clearNotice(): void {
  cloud()._set({ notice: null });
}

export const cloudSync = {
  init,
  login: (email: string, password: string) => authenticate('login', { email, password }),
  register: (email: string, username: string, password: string) =>
    authenticate('register', { email, username, password }),
  logout,
  confirmImport,
  declineImport,
  adminSetBalance,
  setBusy,
  clearNotice,
  syncNow: () => {
    if (!syncEnabled) return cloud().status === 'offline' ? restoreSession() : Promise.resolve();
    if (retryAfter) retryAfter = conflictRetries = 0;
    return saveNow();
  },
};
