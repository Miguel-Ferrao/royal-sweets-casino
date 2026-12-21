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
  const [wheelAngle, setWheelAngle] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [resultState, setResultState] = useState<'idle' | 'won' | 'lost' | 'maxed'>('idle');
  const [statusMsg, setStatusMsg] = useState('');

  const spinTimerRef = useRef<number | null>(null);
  const tickTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      setCurrentSpins(initialSpins);
      setWheelAngle(0);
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
      if (tickTimerRef.current) window.clearInterval(tickTimerRef.current);
    };
  }, [open, initialSpins]);

  if (!open) return null;

  const nextSpins = getNextGambleSpins(currentSpins);
  const winChance = GAMBLE_WIN_PROBABILITY[currentSpins] ?? 0.65;
  const greenDeg = Math.round(winChance * 360);
  const canGamble = !isSpinning && nextSpins !== null && resultState !== 'lost';
  const canCollect = !isSpinning && resultState !== 'lost' && currentSpins > 0;

  const handleCollect = () => {
    if (!canCollect) return;
    audioManager.play('free_spins_trigger');
    onComplete(currentSpins);
  };

  const handleGamble = () => {
    if (!canGamble) return;

    const outcome = resolveGambleWheelStep(currentSpins);
    onStep(outcome.won, outcome.nextSpins);
    setIsSpinning(true);
    setResultState('idle');
    setStatusMsg(`A girar para ${nextSpins} Rodadas Grátis...`);
    audioManager.play('spin_start');

    // Compute forward cumulative wheel rotation so top pointer lands at `outcome.targetSectorAngleDeg`
    // Note: top pointer sits at 0deg; when wheel rotates clockwise by `R`, sector angle under pointer is `(360 - (R % 360)) % 360`.
    const desiredMod = (360 - (outcome.targetSectorAngleDeg % 360) + 360) % 360;
    const currentMod = ((wheelAngle % 360) + 360) % 360;
    const deltaMod = (desiredMod - currentMod + 360) % 360;
    const extraTurns = (turbo ? 3 : 5) * 360;
    const nextAngle = wheelAngle + extraTurns + deltaMod;
    setWheelAngle(nextAngle);

    // Audible tension ticks during spin
    let tickCount = 0;
    const maxTicks = turbo ? 10 : 18;
    if (tickTimerRef.current) window.clearInterval(tickTimerRef.current);
    tickTimerRef.current = window.setInterval(() => {
      tickCount += 1;
      audioManager.play('coin_tick');
      if (tickCount >= maxTicks && tickTimerRef.current) {
        window.clearInterval(tickTimerRef.current);
        tickTimerRef.current = null;
      }
    }, turbo ? 110 : 165);

    const spinMs = turbo ? 1500 : 3200;
    if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    spinTimerRef.current = window.setTimeout(() => {
      if (tickTimerRef.current) {
        window.clearInterval(tickTimerRef.current);
        tickTimerRef.current = null;
      }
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
    }, spinMs + 80);
  };

  const transitionDuration = turbo ? '1.5s' : '3.2s';

  return (
    <div
      id="merlin-gamble-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040612]/88 p-3 backdrop-blur-md sm:p-4"
    >
      <div className="glass-panel relative w-full max-w-2xl overflow-hidden rounded-2xl border border-[#38BDF8]/40 bg-[#0B1024]/96 p-4 shadow-[0_24px_80px_rgba(0,0,0,0.85)] sm:p-6">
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
            id="merlin-gamble-status"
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
            <div className="relative flex h-56 w-56 items-center justify-center sm:h-64 sm:w-64">
              {/* Top Golden Pointer Needle */}
              <div className="pointer-events-none absolute -top-2.5 left-1/2 z-20 -translate-x-1/2">
                <div className="h-0 w-0 border-l-[11px] border-r-[11px] border-t-[20px] border-l-transparent border-r-transparent border-t-[#FFE484] drop-shadow-[0_3px_8px_rgba(0,0,0,0.9)]" />
              </div>

              {/* Outer Ornate Gold Rim */}
              <div className="relative h-full w-full rounded-full border-[5px] border-[#E5B84B] bg-[#0B1024] p-1.5 shadow-[0_0_38px_rgba(56,189,248,0.28)]">
                {/* Rotating Conic Wheel Disc */}
                <div
                  id="merlin-gamble-wheel-disc"
                  className="h-full w-full rounded-full border-2 border-white/20 shadow-inner"
                  style={{
                    background: `conic-gradient(from 0deg, #10B981 0deg ${greenDeg}deg, #DC2626 ${greenDeg}deg 360deg)`,
                    transform: `rotate(${wheelAngle}deg)`,
                    transition: isSpinning
                      ? `transform ${transitionDuration} cubic-bezier(0.11, 0.84, 0.14, 1)`
                      : 'none',
                  }}
                >
                  {/* Subtle inner radial gloss + sector divider line */}
                  <div
                    className="h-full w-full rounded-full"
                    style={{
                      background:
                        'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.22), transparent 55%)',
                    }}
                  />
                </div>

                {/* Center Medallion */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="flex h-20 w-20 flex-col items-center justify-center rounded-full border-[3px] border-[#E5B84B] bg-[#0B1024] shadow-[0_0_24px_rgba(0,0,0,0.85)] sm:h-24 sm:w-24">
                    <img
                      src={MERLIN_SPRITE_URLS.scatter}
                      alt="Livro Scatter"
                      className="h-9 w-9 object-contain sm:h-11 sm:w-11"
                    />
                    <span className="tabular text-[11px] font-black text-[#FFE484]">
                      {Math.round(winChance * 100)}%
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Zone Legend */}
            <div className="mt-3 flex items-center gap-4 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#34D399]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                Verde: {nextSpins ? `Sobe para ${nextSpins} FS` : '30 FS Máximo'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-400">
                <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
                Vermelho: Perde Bónus
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
            <span>RECOLHER ({currentSpins} RODADAS)</span>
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
                  <span>ARRISCAR PARA {nextSpins} FS</span>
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
