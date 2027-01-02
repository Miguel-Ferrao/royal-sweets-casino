export type ToastTone = 'gold' | 'coral' | 'emerald';

export type TransientToastIcon = 'coin' | 'gift' | 'mission' | 'diamond' | 'trophy' | 'check';

export interface TransientToastInput {
  id?: string;
  tone: ToastTone;
  kicker: string;
  title: string;
  detail?: string;
  icon?: TransientToastIcon;
  durationMs?: number;
}

export const TOAST_EVENT = 'ferrao-toast-push';

/** Push a transient non-blocking feedback toast (e.g., reward claimed). */
export function pushToast(toast: TransientToastInput): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<TransientToastInput>(TOAST_EVENT, { detail: toast }));
}
