// node --test src/games/hand-of-anubis/tests/ui.test.mjs
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const vite = await createServer({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
});
after(() => vite.close());

const motion = await vite.ssrLoadModule('/src/games/hand-of-anubis/motion/motion.ts');
const timeline = await vite.ssrLoadModule('/src/games/hand-of-anubis/motion/timeline.ts');
const { StepRunner } = await vite.ssrLoadModule('/src/games/hand-of-anubis/motion/StepRunner.ts');
const engine = await vite.ssrLoadModule('/src/games/hand-of-anubis/engine/spinResolver.ts');
const roundMod = await vite.ssrLoadModule('/src/games/hand-of-anubis/round.ts');

test('motion: perfis normal > turbo > skip e física de gravidade + dry bounce', () => {
  const normal = motion.getMotionProfile('normal');
  const turbo = motion.getMotionProfile('turbo');
  const skip = motion.getMotionProfile('skip');

  for (const key of [
    'dropDuration',
    'colStagger',
    'bounceDuration',
    'clusterHighlight',
    'clusterPop',
    'gravityDuration',
    'orbBeamDuration',
    'specialPulse',
    'judgmentDrop',
    'judgmentResolve',
    'crusherSlam',
    'betweenCascades',
    'betweenSpins',
    'scatterTriggerHold',
    'bonusBannerHold',
    'bonusExitSettle',
  ]) {
    assert.ok(normal[key] > turbo[key], `${key}: normal (${normal[key]}) > turbo (${turbo[key]})`);
    assert.ok(turbo[key] > skip[key], `${key}: turbo (${turbo[key]}) > skip (${skip[key]})`);
  }

  // Gravidade real: monotonicamente crescente e acelera na segunda metade
  assert.equal(motion.gravityEase(0), 0);
  assert.equal(motion.gravityEase(1), 1);
  assert.ok(motion.gravityEase(0.5) < 0.35, 'aceleração de gravidade real (lento no início, rápido no impacto)');
  let prev = -1;
  for (let i = 0; i <= 20; i++) {
    const v = motion.gravityEase(i / 20);
    assert.ok(v >= prev);
    prev = v;
  }

  // Dry bounce: 0 nas extremidades, impulso negativo (para cima) no meio
  assert.equal(motion.dryBounceOffset(0, 80, 0.085), 0);
  assert.equal(motion.dryBounceOffset(1, 80, 0.085), 0);
  const peak = motion.dryBounceOffset(0.35, 80, 0.085);
  assert.ok(peak < 0 && peak > -10, `dry bounce contido (${peak})`);

  // Stagger: coluna 0 antes da coluna 4, linha de baixo antes da de cima
  assert.ok(motion.computeDropDelay(0, 5, 6, normal) < motion.computeDropDelay(4, 5, 6, normal));
  assert.ok(motion.computeDropDelay(2, 5, 6, normal) < motion.computeDropDelay(2, 0, 6, normal));

  // Punch e títulos de celebração
  assert.equal(motion.punchIntensity('cluster_small', 5), 0);
  assert.ok(motion.punchIntensity('cluster_large', 11) > 4);
  assert.ok(motion.punchIntensity('crusher') > motion.punchIntensity('green_orb'));
  assert.equal(motion.winBannerTitle(10), null);
  assert.equal(motion.winBannerTitle(15), 'BIG WIN');
  assert.equal(motion.winBannerTitle(40), 'MEGA WIN');
  assert.equal(motion.winBannerTitle(100), 'SENSATIONAL WIN');
});

test('timeline: compila base, Underworld (com especiais) e Judgment sem passos órfãos', () => {
  // Base com pelo menos 1 cascata
  let baseWithCascade = null;
  for (let i = 0; i < 60 && !baseWithCascade; i++) {
    const spin = engine.resolveBaseSpin({ baseBet: 2, seed: `ui-base-${i}` });
    if (spin.cascades.length >= 2) baseWithCascade = spin;
  }
  assert.ok(baseWithCascade, 'encontrou spin base com >= 2 cascatas');
  const baseSteps = timeline.buildBaseSpinSteps(baseWithCascade);
  assert.equal(baseSteps[0].kind, 'drop_grid');
  assert.equal(
    baseSteps.filter((s) => s.kind === 'cascade_win').length,
    baseWithCascade.cascades.length,
  );
  assert.equal(
    baseSteps.filter((s) => s.kind === 'cascade_gravity').length,
    baseWithCascade.cascades.length,
  );

  // Compra forçada Underworld inclui passo scatter_trigger
  const forcedUw = engine.resolveBaseSpin({ baseBet: 2, seed: 'ui-forced-uw', forceBonus: 'underworld' });
  const forcedSteps = timeline.buildBaseSpinSteps(forcedUw);
  assert.equal(forcedSteps.at(-1).kind, 'scatter_trigger');
  assert.equal(forcedSteps.at(-1).bonus, 'underworld');

  // Sessão Underworld: cada spin compila drop + especiais + cascatas
  const uwSess = engine.resolveUnderworldSession({ baseBet: 2, seed: 'ui-uw-sess' });
  let sawSpecialStep = false;
  for (const sp of uwSess.spins) {
    const steps = timeline.buildUnderworldSpinSteps(sp);
    assert.equal(steps[0].kind, 'drop_grid');
    if (steps.some((s) => s.kind === 'underworld_specials')) sawSpecialStep = true;
  }
  assert.ok(sawSpecialStep, 'sessão Underworld emitiu passos de especiais');

  // Sessão Judgment: compila fases reais (drop -> modifiers/ice/crushers -> settle)
  const jdSess = engine.resolveJudgmentSession({ baseBet: 2, seed: 'ui-jd-sess' });
  let sawMod = false;
  let sawIce = false;
  for (const r of jdSess.respins) {
    const steps = timeline.buildJudgmentRespinSteps(r);
    assert.equal(steps[0].kind, 'judgment_drop');
    assert.equal(steps.at(-1).kind, 'judgment_settle');
    if (steps.some((s) => s.kind === 'judgment_modifiers')) sawMod = true;
    if (steps.some((s) => s.kind === 'judgment_ice')) sawIce = true;
  }
  assert.ok(sawMod && sawIce, 'sessão Judgment emitiu modificadores e blocos de gelo');
});

test('StepRunner: skip acelera sem contaminar o próximo spin, Turbo ao vivo e dispose seguro', async () => {
  const runner = new StepRunner(false);
  assert.equal(runner.currentMode(), 'normal');

  runner.setTurbo(true);
  assert.equal(runner.currentMode(), 'turbo');

  // Skip acorda wait imediatamente e muda perfil para skip no spin atual
  const seenModes = [];
  const t0 = performance.now();
  const completed = await runner.run([1, 2, 3], async (step, ctx) => {
    seenModes.push(ctx.profile.mode);
    if (step === 1) {
      setTimeout(() => runner.requestSkip(), 10);
      await ctx.wait(5000);
    } else {
      await ctx.wait(5000);
    }
  });
  const elapsed = performance.now() - t0;
  assert.equal(completed, true);
  assert.ok(elapsed < 300, `skip resolveu depressa (${elapsed.toFixed(1)} ms)`);
  assert.deepEqual(seenModes, ['turbo', 'skip', 'skip']);

  // Próximo spin limpa o skip automaticamente e respeita Turbo
  let nextMode = null;
  await runner.run([1], async (_step, ctx) => {
    nextMode = ctx.profile.mode;
  });
  assert.equal(nextMode, 'turbo');
  assert.equal(runner.isSkipped(), false);

  // Dispose interrompe imediatamente passos pendentes
  const ranAfterDispose = [];
  const p = runner.run([1, 2, 3], async (step, ctx) => {
    ranAfterDispose.push(step);
    if (step === 1) {
      setTimeout(() => runner.dispose(), 10);
      await ctx.wait(5000);
    }
  });
  const okAfterDispose = await p;
  assert.equal(okAfterDispose, false);
  assert.deepEqual(ranAfterDispose, [1]);
});

test('round: payload compacto de torneio (< 250 bytes) reconstrói HandOfAnubisRound idêntico', () => {
  for (const buy of [undefined, 'underworld', 'judgment']) {
    const full = engine.resolveRound({ baseBet: 1000, seed: `ui-compact-${buy ?? 'base'}`, buy });
    const compact = roundMod.toCompactOutcome(full);
    const bytes = JSON.stringify(compact).length;
    assert.ok(bytes < 250, `payload compacto (${bytes} bytes)`);
    assert.deepStrictEqual(roundMod.reconstructRound(compact), full);
  }
});
