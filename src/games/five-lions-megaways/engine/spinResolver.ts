import {
  fiveLionsEngine,
  type FiveLionsSpinRequest,
  type FiveLionsSpinResult,
} from './FiveLionsEngine';

export interface FiveLionsTimeline extends FiveLionsSpinResult {
  id: string;
  timestamp: number;
  maxWildMultiplierInSpin: number;
}

export function resolveFiveLionsSpin(
  request: FiveLionsSpinRequest
): FiveLionsTimeline {
  const result = fiveLionsEngine.spin(request);
  let maxWild = 0;
  for (const step of result.cascades) {
    if (step.wildMultiplier > maxWild) {
      maxWild = step.wildMultiplier;
    }
  }
  return {
    ...result,
    id: `fl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    maxWildMultiplierInSpin: maxWild,
  };
}
