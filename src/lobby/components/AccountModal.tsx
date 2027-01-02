import {
  Cloud,
  CloudOff,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
  Lock,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { cloudSync } from '../../core/api/cloudSyncService';
import { useCloudStore } from '../../core/api/cloudStore';
import { audioManager } from '../../core/audio/audioManager';
import { parseBetInput } from '../../core/betLadder';
import type { Money } from '../../core/money';
import { formatCompactCoins } from '../../core/types/game';
import { GoldCoinIcon, ProfileIcon } from '../../core/ui/CasinoIcons';
import { useWalletStore } from '../../core/wallet/walletStore';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
}

type Mode = 'login' | 'register';

const ADMIN_QUICK_ACTIONS: ReadonlyArray<{ label: string; mode: 'set' | 'add'; amount: number }> = [
  { label: '+€250', mode: 'add', amount: 250 },
  { label: '€1.000', mode: 'set', amount: 1_000 },
  { label: '€10.000', mode: 'set', amount: 10_000 },
  { label: '€50.000', mode: 'set', amount: 50_000 },
];

function parseAdminAmount(raw: string, mode: 'set' | 'add'): Money | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (mode === 'set' && /^0(?:[.,]0+)?$/.test(trimmed)) return 0;
  const parsed = parseBetInput(trimmed);
  return parsed;
}

function formatTime(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

const inputClass =
  'w-full rounded-xl border border-white/[0.1] bg-night/80 py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-muted/70 outline-none transition focus:border-coral/55 focus:shadow-[0_0_0_3px_rgba(58,12,163,0.12)]';

export function AccountModal({ open, onClose }: AccountModalProps) {
  const user = useCloudStore((s) => s.user);
  const isAdmin = useCloudStore((s) => s.isAdmin);
  const status = useCloudStore((s) => s.status);
  const notice = useCloudStore((s) => s.notice);
  const lastSyncAt = useCloudStore((s) => s.lastSyncAt);
  const balance = useWalletStore((s) => s.balance);

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<string | undefined>();
  const [adminInput, setAdminInput] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  if (!open) return null;

  const loggedIn = user !== null && status !== 'anonymous';
  const adminDisabled = adminBusy || status === 'connecting' || status === 'awaiting_import';

  const applyAdminBalance = async (actionMode: 'set' | 'add', amount: Money) => {
    if (adminDisabled) return;
    setAdminBusy(true);
    setAdminFeedback(null);
    audioManager.play('click');
    const res = await cloudSync.adminSetBalance(actionMode, amount);
    setAdminBusy(false);
    if (res.ok && res.coins !== undefined) {
      setAdminInput('');
      setAdminFeedback({ ok: true, text: `Saldo atualizado: ${formatCompactCoins(res.coins)}` });
    } else {
      setAdminFeedback({ ok: false, text: res.message ?? 'Não foi possível atualizar o saldo.' });
    }
  };

  const applyAdminInput = (actionMode: 'set' | 'add') => {
    const value = parseAdminAmount(adminInput, actionMode);
    if (value === null) {
      setAdminFeedback({ ok: false, text: 'Valor inválido (ex.: €1.250,00).' });
      return;
    }
    void applyAdminBalance(actionMode, value);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setErrorField(undefined);
    audioManager.play('click');
    const res =
      mode === 'login'
        ? await cloudSync.login(email.trim(), password)
        : await cloudSync.register(email.trim(), username.trim(), password);
    setBusy(false);
    if (res.ok) {
      // Se existir progresso local por importar, o ImportLocalModal assume o ecrã.
      setPassword('');
    } else {
      setError(res.message ?? 'Não foi possível concluir o pedido.');
      setErrorField(res.field);
    }
  };

  const statusLabel =
    status === 'syncing'
      ? 'A sincronizar…'
      : status === 'synced'
        ? 'Sincronizado'
        : status === 'pending' ? 'Gravação pendente'
        : status === 'offline'
          ? 'Sem ligação — a tentar de novo'
          : status === 'connecting'
            ? 'A ligar…'
            : status === 'awaiting_import'
              ? 'À espera da tua decisão de importação'
              : 'Local';

  return (
    <div
      id="account-modal"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#03050C]/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="glass-panel relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl"
        onClick={(ev) => ev.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Conta Ferrão Play"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-coral/60 to-transparent" />

        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ProfileIcon size={18} active className="text-reward" />
            <h2 className="text-base font-bold text-white">
              {loggedIn ? 'A Minha Conta' : 'Conta Ferrão Play'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted transition hover:bg-white/[0.06] hover:text-white"
            aria-label="Fechar conta"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loggedIn && user ? (
          <div className="space-y-4 px-5 py-5">
            <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-night/80 p-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-reward/35 bg-reward/10 text-reward">
                <User className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div id="account-username" className="truncate text-sm font-bold text-white">
                  {user.username}
                </div>
                <div className="truncate text-xs text-muted">{user.email}</div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-night/80 px-3 py-2.5 text-xs">
              <span className="flex items-center gap-2 text-muted">
                {status === 'offline' ? (
                  <CloudOff className="h-4 w-4 text-rose-400" />
                ) : (
                  <Cloud className="h-4 w-4 text-emerald-400" />
                )}
                Estado
              </span>
              <span id="account-sync-status" className="font-semibold text-white">
                {statusLabel}
              </span>
            </div>
            <div className="flex items-center justify-between px-1 text-[11px] text-muted">
              <span>Última sincronização</span>
              <span className="tabular text-white">{formatTime(lastSyncAt)}</span>
            </div>

            {notice && (
              <div className="rounded-xl border border-coral/25 bg-coral/[0.07] px-3 py-2 text-xs text-ink">
                {notice}
              </div>
            )}

            {isAdmin && (
              <div
                id="account-admin-balance"
                className="space-y-2.5 rounded-xl border border-reward/25 bg-night/85 p-3"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-reward">
                    <GoldCoinIcon size={14} active />
                    Saldo (Admin)
                  </span>
                  <span className="tabular font-semibold text-white">
                    {formatCompactCoins(balance)}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {ADMIN_QUICK_ACTIONS.map((a) => (
                    <button
                      key={a.label}
                      type="button"
                      disabled={adminDisabled}
                      onClick={() => void applyAdminBalance(a.mode, a.amount)}
                      className="btn-ghost-dark tabular rounded-lg py-1.5 text-[11px] font-bold text-white transition hover:border-reward/45 hover:text-reward disabled:opacity-40"
                    >
                      {a.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    id="account-admin-balance-input"
                    type="text"
                    inputMode="text"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={72}
                    value={adminInput}
                    onChange={(ev) => {
                      setAdminInput(ev.target.value);
                      if (adminFeedback) setAdminFeedback(null);
                    }}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter') {
                        ev.preventDefault();
                        applyAdminInput('set');
                      }
                    }}
                    placeholder="ex. €1.250,00"
                    aria-label="Valor de saldo admin"
                    className="min-w-0 flex-1 rounded-lg border border-white/[0.1] bg-black/40 px-2.5 py-1.5 text-xs text-white placeholder:text-muted/70 outline-none focus:border-reward/55"
                  />
                  <button
                    id="account-admin-set-btn"
                    type="button"
                    disabled={adminDisabled}
                    onClick={() => applyAdminInput('set')}
                    className="btn-action shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-40"
                  >
                    Definir
                  </button>
                  <button
                    id="account-admin-add-btn"
                    type="button"
                    disabled={adminDisabled}
                    onClick={() => applyAdminInput('add')}
                    className="btn-ghost-dark shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-40"
                  >
                    +Somar
                  </button>
                </div>

                {adminFeedback && (
                  <p
                    role="status"
                    className={`text-[11px] font-semibold ${
                      adminFeedback.ok ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {adminFeedback.text}
                  </p>
                )}
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-muted">
              O teu saldo, diamantes, nível, VIP, missões, desafios, boosters e histórico são
              sincronizados automaticamente entre o telemóvel e o PC.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                id="account-sync-now"
                disabled={status === 'connecting' || status === 'awaiting_import'}
                onClick={() => {
                  audioManager.play('click');
                  void cloudSync.syncNow();
                }}
                className="btn-ghost-dark flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sincronizar
              </button>
              <button
                type="button"
                id="account-logout"
                onClick={() => {
                  audioManager.play('click');
                  void cloudSync.logout();
                }}
                className="btn-ghost-dark flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold"
              >
                <LogOut className="h-3.5 w-3.5" />
                Terminar sessão
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4 px-5 py-5" noValidate>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-night/80 p-1">
              {(['login', 'register'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  id={`account-tab-${m}`}
                  onClick={() => {
                    setMode(m);
                    setError(null);
                    setErrorField(undefined);
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-bold uppercase tracking-wider transition ${
                    mode === m
                      ? 'bg-coral/14 text-coral shadow-[inset_0_0_0_1px_rgba(58,12,163,0.35)]'
                      : 'text-muted hover:text-white'
                  }`}
                >
                  {m === 'login' ? 'Entrar' : 'Criar conta'}
                </button>
              ))}
            </div>

            <p className="text-xs leading-relaxed text-muted">
              {mode === 'login'
                ? 'Entra para sincronizar o teu progresso entre dispositivos.'
                : 'Cria uma conta gratuita para guardares o teu progresso na cloud e jogares no telemóvel e no PC.'}{' '}
              Podes continuar a jogar sem conta — o progresso fica guardado neste dispositivo.
            </p>

            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted">Email</span>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  id="account-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@exemplo.pt"
                  className={`${inputClass} ${errorField === 'email' ? 'border-[#F43F5E]/60' : ''}`}
                  required
                />
              </div>
            </label>

            {mode === 'register' && (
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-muted">
                  Nome de utilizador
                </span>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    id="account-username-input"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Como queres ser chamado"
                    maxLength={32}
                    className={`${inputClass} ${errorField === 'username' ? 'border-[#F43F5E]/60' : ''}`}
                    required
                  />
                </div>
              </label>
            )}

            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted">
                Palavra-passe {mode === 'register' && '(mín. 8 caracteres)'}
              </span>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  id="account-password"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  maxLength={72}
                  className={`${inputClass} ${errorField === 'password' ? 'border-[#F43F5E]/60' : ''}`}
                  required
                />
              </div>
            </label>

            {error && (
              <div
                id="account-error"
                role="alert"
                className="rounded-xl border border-[#F43F5E]/30 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FDA4AF]"
              >
                {error}
              </div>
            )}
            {notice && !error && (
              <div className="rounded-xl border border-coral/25 bg-coral/[0.07] px-3 py-2 text-xs text-ink">
                {notice}
              </div>
            )}

            <button
              type="submit"
              id="account-submit"
              disabled={busy}
              className="btn-action flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold uppercase tracking-wider disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {busy ? 'A processar…' : mode === 'login' ? 'Entrar' : 'Criar conta'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
