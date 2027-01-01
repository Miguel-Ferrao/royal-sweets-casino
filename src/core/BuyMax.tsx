import type { useBetLadder } from './useBetLadder';
import { MaxBetButton } from './MaxBetButton';
import { formatCompactCoins, formatCoins } from './formatMoney';

export function BuyMax({ ladder, factor }: { ladder: ReturnType<typeof useBetLadder>; factor: number }) {
  return (
    <span className="inline-flex items-center justify-center gap-2 text-xs font-bold" title={formatCoins(ladder.selected)}>
      Aposta {formatCompactCoins(ladder.selected)}
      <MaxBetButton compact disabled={!ladder.canMax(factor)} isAtMax={ladder.atMax(factor)}
        onClick={() => ladder.selectMax(factor)} />
    </span>
  );
}
