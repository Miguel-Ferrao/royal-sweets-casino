import { HelpCircle, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { formatCompactCoins } from '../../core/types/game';
import { FIVE_LIONS_SPRITE_URLS } from './assets';
import {
  FREE_SPIN_OPTIONS,
  MYSTERY_MULTIPLIER_POOLS,
  MYSTERY_SPIN_POOL,
  type FreeSpinVolatilityId,
} from './config/symbols';
import {
  fiveLionsEngine,
  type ResolvedFreeSpinChoice,
} from './engine/FiveLionsEngine';

interface FreeSpinsPickerProps {
  scatterCount: number;
  scatterPayout: number;
  compactLandscape: boolean;
  onSelect: (choice: ResolvedFreeSpinChoice) => void;
}

/**
 * Cinematic 7-Option Free Spins Volatility Picker (faithful to Pragmatic Play 5 Lions Megaways):
 * 6 Guardian Lion tiers (25 FS [2x/3x/5x] down to 6 FS [15x/30x/40x]) + 1 Mystery (?) option
 * with an animated reveal before launching Free Spins.
 */
export function FreeSpinsPicker({
  scatterCount,
  scatterPayout,
  compactLandscape,
  onSelect,
}: FreeSpinsPickerProps) {
  const [revealingMystery, setRevealingMystery] = useState(false);
  const [mysteryPreview, setMysteryPreview] = useState<{
    spins: number;
    multipliers: readonly [number, number, number];
  } | null>(null);
  const [confirmedChoice, setConfirmedChoice] = useState<ResolvedFreeSpinChoice | null>(
    null
  );

  const handlePick = (optionId: FreeSpinVolatilityId) => {
    if (revealingMystery || confirmedChoice) return;
    audioManager.play('click');

    const resolved = fiveLionsEngine.resolveFreeSpinOption(optionId);

    if (optionId === 'fs_mystery') {
      setRevealingMystery(true);
      audioManager.play('lion_roar');
      let ticks = 0;
      const interval = window.setInterval(() => {
        ticks += 1;
        setMysteryPreview({
          spins: MYSTERY_SPIN_POOL[ticks % MYSTERY_SPIN_POOL.length],
          multipliers:
            MYSTERY_MULTIPLIER_POOLS[(ticks * 2) % MYSTERY_MULTIPLIER_POOLS.length],
        });
        if (ticks >= 11) {
          window.clearInterval(interval);
          setMysteryPreview({
            spins: resolved.spins,
            multipliers: resolved.multipliers,
          });
          setConfirmedChoice(resolved);
          audioManager.play('gong');
          window.setTimeout(() => onSelect(resolved), 950);
        }
      }, 95);
      return;
    }

    setConfirmedChoice(resolved);
    audioManager.play('gong');
    window.setTimeout(() => onSelect(resolved), 420);
  };

  return (
    <div
      id="fl-free-spins-picker"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030714]/88 p-2.5 backdrop-blur-md sm:p-5"
    >
      <div
        className={`relative flex max-h-[96dvh] w-full flex-col overflow-y-auto rounded-2xl border border-[#E5B84B]/50 bg-gradient-to-b from-[#0C1736]/96 via-[#081026]/98 to-[#050916]/98 shadow-[0_0_60px_rgba(229,184,75,0.22)] ${
          compactLandscape ? 'max-w-4xl px-3.5 py-2.5' : 'max-w-4xl p-4 sm:p-6'
        }`}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#FFE484] to-transparent" />

        {/* Header */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 ${
            compactLandscape ? 'mb-2' : 'mb-4 flex-col text-center'
          }`}
        >
          <div className="flex items-center gap-2">
            <img
              src={FIVE_LIONS_SPRITE_URLS.scatter}
              alt="Yin-Yang"
              className={compactLandscape ? 'h-7 w-7' : 'h-10 w-10'}
            />
            <div className={compactLandscape ? 'text-left' : 'text-center'}>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#E5B84B]">
                {scatterCount}× Yin-Yang Scatter • Rodadas Grátis Ativadas
              </div>
              <h2
                className={`font-extrabold tracking-tight text-white ${
                  compactLandscape ? 'text-sm' : 'text-lg sm:text-2xl'
                }`}
              >
                Escolhe o Teu Estilo de Volatilidade (7 Opções)
              </h2>
            </div>
          </div>

          {scatterPayout > 0 && (
            <div className="tabular rounded-lg border border-[#E5B84B]/35 bg-[#E5B84B]/12 px-3 py-1 text-xs font-bold text-[#FFE484]">
              Prémio Scatter: +{formatCompactCoins(scatterPayout)}
            </div>
          )}
        </div>

        {/* Mystery Reveal Banner */}
        {mysteryPreview && (
          <div className="mb-2.5 flex items-center justify-center gap-3 rounded-xl border border-[#FFE484]/60 bg-[#E5B84B]/15 px-4 py-2 text-center shadow-lg">
            <Sparkles className="h-4 w-4 text-[#FFE484]" />
            <span className="tabular text-xs font-extrabold text-white sm:text-sm">
              {confirmedChoice ? 'MISTÉRIO REVELADO: ' : 'A SORTEAR MISTÉRIO: '}
              <span className="text-[#FFE484]">{mysteryPreview.spins} Rodadas Grátis</span>
              {' • '}
              <span className="text-[#00E5FF]">
                Wild {mysteryPreview.multipliers.map((m) => `${m}×`).join(' / ')}
              </span>
            </span>
          </div>
        )}

        {/* 7 Volatility Cards Grid */}
        <div
          className={`grid gap-2 ${
            compactLandscape
              ? 'grid-cols-4'
              : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
          }`}
        >
          {FREE_SPIN_OPTIONS.map((opt) => {
            const isMystery = opt.id === 'fs_mystery';
            const isSelected = confirmedChoice?.optionId === opt.id;
            return (
              <button
                key={opt.id}
                id={`fl-picker-${opt.id}`}
                type="button"
                disabled={revealingMystery || Boolean(confirmedChoice)}
                onClick={() => handlePick(opt.id)}
                className={`group relative flex flex-col items-center justify-between overflow-hidden rounded-xl border bg-gradient-to-b text-center transition duration-200 ${
                  opt.badgeBg
                } ${
                  isMystery
                    ? compactLandscape
                      ? 'col-span-2 border-[#E5B84B]/70'
                      : 'col-span-2 sm:col-span-3 lg:col-span-2 border-[#E5B84B]/70'
                    : 'border-white/[0.14]'
                } ${
                  isSelected
                    ? 'scale-[1.02] border-[#FFE484] ring-2 ring-[#FFE484]/60'
                    : 'hover:-translate-y-0.5 hover:border-[#FFE484]/80 hover:shadow-[0_0_24px_rgba(229,184,75,0.28)]'
                } ${compactLandscape ? 'px-2.5 py-2' : 'p-3.5 sm:p-4'}`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span
                    className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider"
                    style={{
                      color: opt.accentCss,
                      backgroundColor: 'rgba(6, 9, 19, 0.72)',
                      border: `1px solid ${opt.accentCss}55`,
                    }}
                  >
                    {opt.volatilityLabel}
                  </span>
                  {isMystery ? (
                    <HelpCircle className="h-4 w-4 text-[#FFE484]" />
                  ) : (
                    <img
                      src={FIVE_LIONS_SPRITE_URLS.wild}
                      alt="Leão Wild"
                      className={compactLandscape ? 'h-5 w-5' : 'h-7 w-7'}
                    />
                  )}
                </div>

                <div className={compactLandscape ? 'my-1' : 'my-2'}>
                  <div
                    className={`tabular font-black leading-none text-white ${
                      compactLandscape ? 'text-base' : 'text-2xl sm:text-3xl'
                    }`}
                  >
                    {opt.spins !== null ? opt.spins : '?'}
                  </div>
                  <div className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-[#CBD5E1]">
                    {opt.spins !== null ? 'Rodadas Grátis' : 'Escolha Mistério'}
                  </div>
                </div>

                {opt.multipliers ? (
                  <div className="tabular flex w-full items-center justify-center gap-1 rounded-lg border border-white/[0.1] bg-[#060913]/75 px-1.5 py-1 text-[11px] font-extrabold text-[#FFE484]">
                    {opt.multipliers.map((m) => (
                      <span
                        key={m}
                        className="rounded bg-[#E5B84B]/15 px-1.5 py-0.5"
                      >
                        {m}×
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="w-full rounded-lg border border-[#E5B84B]/40 bg-[#060913]/75 px-2 py-1 text-[10px] font-bold text-[#FFE484]">
                    6–25 FS + Wilds até 40×
                  </div>
                )}

                {!compactLandscape && (
                  <p className="mt-2 hidden text-[11px] leading-snug text-[#94A3B8] sm:block">
                    {opt.description}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
