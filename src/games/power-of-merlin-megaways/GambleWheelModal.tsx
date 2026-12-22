import './MerlinWheel.css';
import { CheckCircle2, Flame, ShieldAlert, Sparkles, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { MERLIN_SPRITE_URLS } from './assets';
import {
  GAMBLE_LADDER_STEPS,
  GAMBLE_WIN_PROBABILITY,
  getNextGambleSpins,
} from './mathConfig';
import { resolveGambleWheelStep } from './MerlinEngine';

interface GambleWheelModalProps {
  open: boolean;
  initialSpins: number;
  scatterCount: number;
  turbo: boolean;
  /** Called with final Free Spins count (0 if player gambled and lost; >= 10 if collected or hit 30) */
  onStep: (won: boolean, next: number) => void;
  onComplete: (finalSpins: number) => void;
}

export function GambleWheelModal({
  open,
  initialSpins,
  scatterCount,
  turbo,
  onStep,
  onComplete,
}: GambleWheelModalProps) {
  const [currentSpins, setCurrentSpins] = useState(initialSpins);
  const disc = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const angle = useRef(270);

  const [isSpinning, setIsSpinning] = useState(false);
  const [resultState, setResultState] = useState<'idle' | 'won' | 'lost' | 'maxed'>('idle');
  const [statusMsg, setStatusMsg] = useState('');

  const spinTimerRef = useRef<number | null>(null);
  const frame = useRef(0);

  useEffect(() => {
    if (open) {
      setCurrentSpins(initialSpins);
      angle.current = 270;
      busy.current = false;
      if (disc.current) disc.current.style.transform = 'rotate(270deg)';
      setIsSpinning(false);
      setResultState(initialSpins >= 30 ? 'maxed' : 'idle');
      setStatusMsg(
        initialSpins >= 30
          ? 'Máximo de 30 Rodadas Grátis alcançado!'
          : 'Arrisca na Roda Mágica para ganhar +4 Rodadas Grátis ou Recolhe agora!'
      );
    }
    return () => {
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
      cancelAnimationFrame(frame.current);
    };
  }, [open, initialSpins]);

  if (!open) return null;

  const nextSpins = getNextGambleSpins(currentSpins);
  // The ladder only widens the green sector after a win, including the final 30 FS.
  const displayedChance = GAMBLE_WIN_PROBABILITY[currentSpins] ?? 1;
  const greenDeg = displayedChance * 360;
  const canGamble = !isSpinning && nextSpins !== null && resultState !== 'lost';
  const canCollect = !isSpinning && resultState !== 'lost' && currentSpins > 0;

  const handleCollect = () => {
    if (!canCollect || busy.current) return;
    busy.current = true;
    audioManager.play('free_spins_trigger');
    onComplete(currentSpins);
  };

  const handleGamble = () => {
    if (!canGamble || busy.current) return;
    busy.current = true;

    const outcome = resolveGambleWheelStep(currentSpins);
    onStep(outcome.won, outcome.nextSpins);
    setIsSpinning(true);
    setResultState('idle');
    setStatusMsg(`A girar para ${nextSpins} Rodadas Grátis...`);
    audioManager.play('spin_start');

    const start = angle.current;
    const advance = (360 - outcome.targetSectorAngleDeg - start % 360 + 360) % 360;
    const end = start + (turbo ? 3 : 5) * 360 + advance;
    const duration = turbo ? 1500 : 3500;
    const started = performance.now();
    let lastTick = -Infinity;
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(frame.current);
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
      angle.current = end;
      if (disc.current) disc.current.style.transform = `rotate(${end}deg)`;
      pointer.current?.getAnimations().forEach((animation) => animation.cancel());
      busy.current = !outcome.won;
      setIsSpinning(false);

      if (outcome.won) {
        setCurrentSpins(outcome.nextSpins);
        audioManager.play('free_spins_trigger');
        if (outcome.nextSpins >= 30) {
          setResultState('maxed');
          setStatusMsg('LENDÁRIO! Alcançaste o máximo de 30 Rodadas Grátis!');
        } else {
          setResultState('won');
          setStatusMsg(
            `GANHASTE! Subiste para ${outcome.nextSpins} Rodadas Grátis! Podes recolher ou arriscar novamente.`
          );
        }
      } else {
        setResultState('lost');
        audioManager.play('gong');
        setStatusMsg('Zona Vermelha! Perdeste as Rodadas Grátis.');
        spinTimerRef.current = window.setTimeout(() => {
          onComplete(0);
        }, turbo ? 1050 : 1800);
      }
    };

    const animate = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - started) / duration));
      if (t >= 1) return finish();
      // Cubic Bézier (1/3, 1, 2/3, 1). The same angle drives both pins and pointer.
      const rotation = start + (end - start) * (1 - (1 - t) ** 3);
      if (Math.floor(rotation / 15) > Math.floor(angle.current / 15)) {
        pointer.current?.animate(
          [{ transform: 'rotate(-13deg)' }, { transform: 'rotate(3deg)' }, { transform: 'rotate(0)' }],
          { duration: 95, easing: 'ease-out' }
        );
        if (now - lastTick > 85) {
          audioManager.play('coin_tick');
          lastTick = now;
        }
      }
      angle.current = rotation;
      if (disc.current) disc.current.style.transform = `rotate(${rotation}deg)`;
      frame.current = requestAnimationFrame(animate);
    };
    frame.current = requestAnimationFrame(animate);
    spinTimerRef.current = window.setTimeout(finish, duration + 120);
  };


  return (
    <div
      id="merlin-gamble-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040612]/88 p-3 backdrop-blur-md sm:p-4"
    >
      <div className="glass-panel relative w-full max-w-2xl max-h-full overflow-y-auto rounded-2xl border border-[#38BDF8]/40 bg-[#0B1024]/96 p-4 shadow-[0_24px_80px_rgba(0,0,0,0.85)] sm:p-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#38BDF8] to-transparent" />

        {/* Header */}
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#7DD3FC]">
            <Sparkles className="h-3.5 w-3.5 text-[#E5B84B]" />
            <span>{scatterCount} Livros Scatter • Roda de Gamble</span>
            <Sparkles className="h-3.5 w-3.5 text-[#E5B84B]" />
          </div>
          <h2 className="mt-1 text-xl font-black tracking-tight text-white sm:text-2xl">
            {currentSpins} Rodadas Grátis
          </h2>
          <p
            aria-live="polite" id="merlin-gamble-status"
            className={`mt-1 text-xs font-medium sm:text-sm ${
              resultState === 'lost'
                ? 'text-rose-400'
                : resultState === 'won' || resultState === 'maxed'
                  ? 'text-[#34D399]'
                  : 'text-[#94A3B8]'
            }`}
          >
            {statusMsg}
          </p>
        </div>

        {/* Main Grid: Ladder Tower + Spinning Gamble Wheel */}
        <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:mt-5 sm:grid-cols-12">
          {/* Left: Ladder Tower (30 down to 10) */}
          <div className="order-2 flex flex-row justify-between gap-1.5 sm:order-1 sm:col-span-4 sm:flex-col-reverse sm:gap-2">
            {GAMBLE_LADDER_STEPS.map((stepSpins) => {
              const isCurrent = stepSpins === currentSpins && resultState !== 'lost';
              const isNext = stepSpins === nextSpins && resultState !== 'lost';
              const isPassed = stepSpins < currentSpins && resultState !== 'lost';
              return (
                <div
                  key={stepSpins}
                  className={`tabular flex flex-1 items-center justify-center rounded-xl border px-2 py-2 text-xs font-extrabold transition sm:flex-none sm:justify-between sm:px-3.5 sm:py-2 sm:text-sm ${
                    isCurrent
                      ? 'border-[#E5B84B] bg-[#E5B84B]/20 text-[#FFE484] shadow-[0_0_18px_rgba(229,184,75,0.28)]'
                      : isNext
                        ? 'border-[#38BDF8]/65 bg-[#38BDF8]/14 text-[#7DF9FF]'
                        : isPassed
                          ? 'border-[#10B981]/30 bg-[#10B981]/10 text-[#6EE7B7]/75'
                          : 'border-white/[0.08] bg-white/[0.03] text-[#64748B]'
                  }`}
                >
                  <span>{stepSpins}</span>
                  <span className="hidden text-[10px] font-bold uppercase tracking-wider sm:inline">
                    {isCurrent
                      ? 'ATUAL'
                      : isNext
                        ? 'ALVO (+4)'
                        : stepSpins === 30
                          ? 'MÁX'
                          : 'FS'}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Right: Arcane Spinning Gamble Wheel */}
          <div className="order-1 flex flex-col items-center justify-center sm:order-2 sm:col-span-8">
            <div className="merlin-wheel">
              <div className="merlin-needle" ref={pointer} />
              <div id="merlin-gamble-wheel-disc" ref={disc}>
                <div className="merlin-sectors" style={{
                  background: `conic-gradient(#008458 0deg ${greenDeg}deg, #a51337 ${greenDeg}deg 360deg)`,
                }}>
                  {nextSpins !== null && [0, greenDeg].map((deg) => (
                    <i key={deg} style={{ transform: `rotate(${deg}deg)` }} />
                  ))}
                </div>
                {Array.from({ length: 24 }, (_, i) => (
                  <span key={i} className="merlin-pin" aria-hidden="true"
                    style={{ transform: `rotate(${i * 15}deg)` }}>
                    {['ᚱ', 'ᛟ', 'ᚷ', 'ᛉ'][i % 4]}
                  </span>
                ))}
              </div>
              <div className="merlin-medallion">
                <img src={MERLIN_SPRITE_URLS.scatter} alt="Livro Scatter" />
                <strong>{nextSpins === null ? 'MÁX' : displayedChance.toLocaleString('pt-PT', {
                  style: 'percent', maximumFractionDigits: 1,
                })}</strong>
              </div>
            </div>

            {/* Zone Legend */}
            <div className="mt-3 flex flex-wrap justify-center items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#34D399]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                Verde: {nextSpins ? `Sobe para ${nextSpins} FS` : '30 FS Máximo'}
              </span>
              {nextSpins !== null && <span className="inline-flex items-center gap-1.5 text-rose-400">
                <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
                Vermelho: Perde Bónus
              </span>}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            id="merlin-gamble-collect-btn"
            type="button"
            disabled={!canCollect}
            onClick={handleCollect}
            className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold transition ${
              canCollect
                ? 'btn-primary-emerald shadow-[0_8px_24px_rgba(16,185,129,0.28)]'
                : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#64748B]'
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>RECOLHER {currentSpins} FS</span>
          </button>

          {nextSpins !== null ? (
            <button
              id="merlin-gamble-spin-btn"
              type="button"
              disabled={!canGamble}
              onClick={handleGamble}
              className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold transition ${
                canGamble
                  ? 'border border-[#E5B84B]/70 bg-gradient-to-r from-[#B45309] via-[#E5B84B] to-[#D97706] text-[#090C18] shadow-[0_8px_24px_rgba(229,184,75,0.28)] hover:brightness-110'
                  : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#64748B]'
              }`}
            >
              {resultState === 'lost' ? (
                <>
                  <ShieldAlert className="h-4 w-4" />
                  <span>A regressar ao Jogo Base...</span>
                </>
              ) : (
                <>
                  <Flame className="h-4 w-4" />
                  <span>ARRISCAR • {nextSpins} FS</span>
                </>
              )}
            </button>
          ) : (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/12 py-3 text-xs font-bold text-[#7DF9FF]">
              <Zap className="h-4 w-4" />
              <span>Teto Máximo (30 FS) Desbloqueado!</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
