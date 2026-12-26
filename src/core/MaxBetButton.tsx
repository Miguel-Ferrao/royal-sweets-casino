interface MaxBetButtonProps {
  disabled: boolean;
  isAtMax?: boolean;
  compact?: boolean;
  onClick: () => void;
}

/**
 * Compact MAX bet button placed alongside `- / bet / +` across every slot footer.
 * Designed to fit cleanly on 360px mobile, tablet portrait/landscape, and desktop without overflow.
 */
export function MaxBetButton({
  disabled,
  isAtMax = false,
  compact = false,
  onClick,
}: MaxBetButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label="Aposta máxima"
      title="Selecionar a maior aposta coberta pelo saldo"
      className={`inline-flex shrink-0 items-center justify-center rounded-md border font-black uppercase tracking-wider transition disabled:cursor-not-allowed disabled:opacity-35 ${
        compact ? 'h-6 px-1.5 text-[9px]' : 'h-7 px-2 text-[10px]'
      } ${
        isAtMax
          ? 'border-[#FFE484]/75 bg-[#E5B84B]/28 text-[#FFF3C4] shadow-[0_0_10px_rgba(229,184,75,0.28)]'
          : 'border-[#E5B84B]/45 bg-[#E5B84B]/12 text-[#FFE484] hover:border-[#FFE484]/70 hover:bg-[#E5B84B]/22'
      }`}
    >
      MAX
    </button>
  );
}
