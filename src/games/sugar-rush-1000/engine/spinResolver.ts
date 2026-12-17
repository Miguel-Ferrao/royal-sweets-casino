import {
  sugarRushEngine,
  type SugarRushSpinOptions,
  type SugarRushSpinResult,
} from './SugarRushEngine';

export type SugarRushTimeline = SugarRushSpinResult;

export function resolveSugarRushSpin(opts: SugarRushSpinOptions): SugarRushTimeline {
  return sugarRushEngine.spin(opts);
}
