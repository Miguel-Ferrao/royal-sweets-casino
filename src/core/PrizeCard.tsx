import { Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatPopupAmount } from './formatMoney';
import './prize.css';

export interface Prize {
  title: string;
  label: string;
  amount: number;
  message?: string;
  duration?: number;
  hold?: number;
}

export function PrizeCard({
  title,
  label,
  amount,
  message,
  duration = 2400,
  hold,
  close,
}: Prize & { close: () => void }) {
  const [value, setValue] = useState(0);
  const done = value === amount;
  useEffect(() => {
    if (done) {
      if (hold === undefined) return;
      const timer = window.setTimeout(close, hold);
      return () => clearTimeout(timer);
    }
    const start = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      setValue(amount * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [amount, duration, done, hold, close]);

  const formatted = formatPopupAmount(value, { scaleReferenceValue: amount });

  return (
    <section onClick={() => setValue(amount)}>
      <Trophy aria-hidden="true" size={42} className="mx-auto mb-3 text-[#ffe484]" />
      <p className="text-sm font-semibold tracking-wide">{label}</p>
      <h2 className="mt-2 text-2xl font-black text-[#ffe484] sm:text-4xl">{title}</h2>
      <strong
        className="tabular fp-prize-amount"
        style={{ fontSize: formatted.fontSizeCss }}
        title={formatted.full}
      >
        {formatted.primary}
      </strong>
      {formatted.secondary && (
        <p
          className="tabular fp-prize-exact"
          style={{ fontSize: formatted.secondaryFontSizeCss }}
        >
          {formatted.secondary}
        </p>
      )}
      {message && <p className="mx-auto mt-2 max-w-sm text-sm text-slate-200">{message}</p>}
      <button
        className="btn-primary-emerald mt-5 rounded-xl px-8 py-3 font-bold"
        onClick={(e) => {
          e.stopPropagation();
          if (done) close();
          else setValue(amount);
        }}
      >
        {done ? 'Continuar' : 'Mostrar total'}
      </button>
    </section>
  );
}
