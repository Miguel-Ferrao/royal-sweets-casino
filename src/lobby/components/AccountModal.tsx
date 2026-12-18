import {
  Cloud,
  CloudOff,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
  UserRound,
  Lock,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { cloudSync } from '../../core/api/cloudSyncService';
import { useCloudStore } from '../../core/api/cloudStore';
import { audioManager } from '../../core/audio/audioManager';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
}

type Mode = 'login' | 'register';

function formatTime(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

const inputClass =
  'w-full rounded-xl border border-white/[0.1] bg-[#060913]/80 py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-[#8B95A5]/70 outline-none transition focus:border-[#00E5FF]/55 focus:shadow-[0_0_0_3px_rgba(0,229,255,0.12)]';

export function AccountModal({ open, onClose }: AccountModalProps) {
  const user = useCloudStore((s) => s.user);
  const status = useCloudStore((s) => s.status);
  const notice = useCloudStore((s) => s.notice);
  const lastSyncAt = useCloudStore((s) => s.lastSyncAt);

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<string | undefined>();

  if (!open) return null;

  const loggedIn = user !== null && status !== 'anonymous';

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
        className="glass-panel relative w-full max-w-md overflow-hidden rounded-2xl"
        onClick={(ev) => ev.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Conta Royal Sweets"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#00E5FF]/60 to-transparent" />

        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2">
            <UserRound className="h-4 w-4 text-[#E5B84B]" />
            <h2 className="text-base font-bold text-white">
              {loggedIn ? 'A Minha Conta' : 'Conta Royal Sweets'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#8B95A5] transition hover:bg-white/[0.06] hover:text-white"
            aria-label="Fechar conta"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loggedIn && user ? (
          <div className="space-y-4 px-5 py-5">
            <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#0B1224]/80 p-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5B84B]/35 bg-[#E5B84B]/10 text-[#E5B84B]">
                <User className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div id="account-username" className="truncate text-sm font-bold text-white">
                  {user.username}
                </div>
                <div className="truncate text-xs text-[#8B95A5]">{user.email}</div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0B1224]/80 px-3 py-2.5 text-xs">
              <span className="flex items-center gap-2 text-[#8B95A5]">
                {status === 'offline' ? (
                  <CloudOff className="h-4 w-4 text-[#F59E0B]" />
                ) : (
                  <Cloud className="h-4 w-4 text-[#10B981]" />
                )}
                Estado
              </span>
              <span id="account-sync-status" className="font-semibold text-white">
                {statusLabel}
              </span>
            </div>
            <div className="flex items-center justify-between px-1 text-[11px] text-[#8B95A5]">
              <span>Última sincronização</span>
              <span className="tabular text-white">{formatTime(lastSyncAt)}</span>
            </div>

            {notice && (
              <div className="rounded-xl border border-[#00E5FF]/25 bg-[#00E5FF]/[0.07] px-3 py-2 text-xs text-[#BAF3FF]">
                {notice}
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-[#8B95A5]">
              O teu saldo, diamantes, nível, VIP, missões, Slot Tour, boosters e histórico são
              sincronizados automaticamente entre o telemóvel e o PC.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                id="account-sync-now"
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
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-[#060913]/80 p-1">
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
                      ? 'bg-[#00E5FF]/14 text-[#00E5FF] shadow-[inset_0_0_0_1px_rgba(0,229,255,0.35)]'
                      : 'text-[#8B95A5] hover:text-white'
                  }`}
                >
                  {m === 'login' ? 'Entrar' : 'Criar conta'}
                </button>
              ))}
            </div>

            <p className="text-xs leading-relaxed text-[#8B95A5]">
              {mode === 'login'
                ? 'Entra para sincronizar o teu progresso entre dispositivos.'
                : 'Cria uma conta gratuita para guardares o teu progresso na cloud e jogares no telemóvel e no PC.'}{' '}
              Podes continuar a jogar sem conta — o progresso fica guardado neste dispositivo.
            </p>

            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#8B95A5]">Email</span>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B95A5]" />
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
                <span className="mb-1 block text-[11px] font-medium text-[#8B95A5]">
                  Nome de utilizador
                </span>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B95A5]" />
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
              <span className="mb-1 block text-[11px] font-medium text-[#8B95A5]">
                Palavra-passe {mode === 'register' && '(mín. 8 caracteres)'}
              </span>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B95A5]" />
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
              <div className="rounded-xl border border-[#00E5FF]/25 bg-[#00E5FF]/[0.07] px-3 py-2 text-xs text-[#BAF3FF]">
                {notice}
              </div>
            )}

            <button
              type="submit"
              id="account-submit"
              disabled={busy}
              className="btn-primary-emerald flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold uppercase tracking-wider disabled:opacity-60"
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
