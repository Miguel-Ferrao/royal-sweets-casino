// node --test src/games/hand-of-anubis/tests/ui.test.mjs
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const vite = await createServer({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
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

test('Underworld UI: anubis_mult em coluna inativa atualiza o número mantendo estado visual inativo', () => {
  const inactiveMultApp = {
    uid: 10,
    col: 1,
    row: 2,
    symbol: 'anubis_mult',
    modifierValue: 3,
    columnBefore: { multiplier: 4, active: false },
    columnAfter: { multiplier: 12, active: false },
    freeSpinsAwarded: 0,
    activated: false,
  };
  const zeroInactiveMultApp = {
    uid: 11,
    col: 2,
    row: 1,
    symbol: 'anubis_mult',
    modifierValue: 5,
    columnBefore: { multiplier: 0, active: false },
    columnAfter: { multiplier: 0, active: false },
    freeSpinsAwarded: 0,
    activated: false,
  };
  const greenOrbApp = {
    uid: 12,
    col: 1,
    row: 4,
    symbol: 'green_orb',
    columnBefore: { multiplier: 12, active: false },
    columnAfter: { multiplier: 12, active: true },
    freeSpinsAwarded: 3,
    activated: true,
  };

  // 1) Passo de anubis_mult numa coluna inativa: número sobe 4× -> 12×, mas visual continua inativo e sem VFX de ativação
  const fxInactive = timeline.describeUnderworldSpecialEffect(inactiveMultApp);
  assert.equal(fxInactive.kind, 'mult_inactive');
  assert.equal(fxInactive.columnAfter.multiplier, 12);
  assert.equal(fxInactive.columnAfter.active, false);
  assert.equal(fxInactive.triggersActivationVfx, false);
  assert.equal(fxInactive.triggersShake, false);
  assert.equal(fxInactive.popupText, null);

  // 2) anubis_mult numa coluna inativa a 0×: noop visual (sem feixe/popup enganador)
  const fxZero = timeline.describeUnderworldSpecialEffect(zeroInactiveMultApp);
  assert.equal(fxZero.kind, 'noop');
  assert.equal(fxZero.columnAfter.active, false);
  assert.equal(fxZero.triggersActivationVfx, false);
  assert.equal(fxZero.triggersShake, false);
  assert.equal(fxZero.popupText, null);

  // 3) Estado visual dos pedestais após anubis_mult em coluna inativa: mostra "12×", tone "inactive", activeSum = 0
  const boardAfterMult = timeline.computeUnderworldPedestalBoardState([
    { multiplier: 0, active: false },
    fxInactive.columnAfter,
    fxZero.columnAfter,
    { multiplier: 0, active: false },
    { multiplier: 0, active: false },
  ]);
  assert.equal(boardAfterMult.columns[1].label, '12×');
  assert.equal(boardAfterMult.columns[1].active, false);
  assert.equal(boardAfterMult.columns[1].tone, 'inactive');
  assert.equal(boardAfterMult.activeCount, 0);
  assert.equal(boardAfterMult.activeSum, 0);
  assert.equal(boardAfterMult.effectiveFactor, 1);

  // 4) Apenas a green_orb muda o efeito para ativação visual e passa o pedestal para tone "active"
  const fxGreen = timeline.describeUnderworldSpecialEffect(greenOrbApp);
  assert.equal(fxGreen.kind, 'green_activate');
  assert.equal(fxGreen.triggersActivationVfx, true);
  assert.equal(fxGreen.triggersShake, true);
  assert.equal(fxGreen.popupText, '+3 FS');

  const boardAfterGreen = timeline.computeUnderworldPedestalBoardState([
    { multiplier: 0, active: false },
    fxGreen.columnAfter,
    { multiplier: 0, active: false },
    { multiplier: 0, active: false },
    { multiplier: 0, active: false },
  ]);
  assert.equal(boardAfterGreen.columns[1].label, '12×');
  assert.equal(boardAfterGreen.columns[1].active, true);
  assert.equal(boardAfterGreen.columns[1].tone, 'active');
  assert.equal(boardAfterGreen.activeCount, 1);
  assert.equal(boardAfterGreen.activeSum, 12);
  assert.equal(boardAfterGreen.effectiveFactor, 12);

  // 5) buildUnderworldSpinSteps inclui columnsBefore em todos os passos underworld_specials e nunca ativa via anubis_mult
  let checkedInactiveStep = false;
  for (let i = 0; i < 60 && !checkedInactiveStep; i++) {
    const sess = engine.resolveUnderworldSession({ baseBet: 2, seed: `ui-uw-inactive-mult-${i}` });
    for (const sp of sess.spins) {
      const steps = timeline.buildUnderworldSpinSteps(sp);
      for (const st of steps) {
        if (st.kind !== 'underworld_specials') continue;
        assert.equal(st.columnsBefore.length, 5);
        assert.equal(st.columnsAfter.length, 5);
        const onlyInactiveMults =
          st.specials.length > 0 &&
          st.specials.every((a) => a.symbol === 'anubis_mult' && !a.columnBefore.active);
        if (onlyInactiveMults) {
          checkedInactiveStep = true;
          const beforeBoard = timeline.computeUnderworldPedestalBoardState(st.columnsBefore);
          const afterBoard = timeline.computeUnderworldPedestalBoardState(st.columnsAfter);
          assert.equal(afterBoard.activeCount, beforeBoard.activeCount);
          for (const a of st.specials) {
            assert.equal(afterBoard.columns[a.col].active, false);
            assert.equal(afterBoard.columns[a.col].tone, 'inactive');
          }
        }
      }
    }
  }
  assert.ok(checkedInactiveStep, 'validou passo underworld_specials com anubis_mult apenas em colunas inativas');
});

test('Judgment UI: estado visual inicial começa sempre em [1, 1, 1, 1, 1] e tabuleiro vazio antes do Respin 1', () => {
  let sawWithModifiers = false;
  let sawWithoutModifiers = false;

  for (let i = 0; i < 40; i++) {
    const full = engine.resolveRound({ baseBet: 2, seed: `ui-jd-init-${i}`, buy: 'judgment' });
    assert.equal(full.bonus.kind, 'judgment_session');
    assert.deepStrictEqual(full.bonus.initialTops, [1, 1, 1, 1, 1]);

    const firstRespin = full.bonus.respins[0];
    const steps = timeline.buildJudgmentRespinSteps(firstRespin);
    assert.equal(steps[0].kind, 'judgment_drop');
    assert.deepStrictEqual(steps[0].respin.topsBefore, [1, 1, 1, 1, 1]);
    assert.equal(steps[0].respin.respinsBefore, 3);
    assert.ok(
      steps[0].respin.blocksBefore.flat().every((b) => b === null),
      'tabuleiro inicial vazio (0×) antes do Respin 1',
    );

    const hasModStep = steps.some((s) => s.kind === 'judgment_modifiers');
    if (hasModStep) {
      sawWithModifiers = true;
    } else {
      sawWithoutModifiers = true;
      assert.deepStrictEqual(firstRespin.topsAfter, [1, 1, 1, 1, 1]);
    }
  }
  assert.ok(sawWithModifiers && sawWithoutModifiers, 'exercitou Respin 1 com e sem modificadores de topo');
});

// Exercise the Pixi display objects and the stage dispatcher without a GPU.
// The generated low-symbol textures use the renderer's Texture.WHITE fallback.
async function makeGrid(t) {
  const { GridRenderer } = await vite.ssrLoadModule('/src/games/hand-of-anubis/renderer/GridRenderer.ts');
  const effects = {
    shootBeam: t.mock.fn(),
    traceToLockedCounter: t.mock.fn(),
    emitShockwave: t.mock.fn(),
    showPopup: t.mock.fn(),
  };
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => null }) };
  try {
    const grid = new GridRenderer({ symbols: {}, blocks: {} }, effects, t.mock.fn(), t.mock.fn());
    t.after(() => grid.container.destroy({ children: true }));
    return grid;
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}

test('Underworld Pixi: só a esfera verde ilumina a coluna e anuncia os 3 FS no instante da ativação', async (t) => {
  const { AnubisStage } = await vite.ssrLoadModule('/src/games/hand-of-anubis/renderer/AnubisStage.ts');
  const grid = await makeGrid(t);
  const before = engine.initialColumns();
  before[1].multiplier = 4;
  const applied = engine.applyUnderworldModifiers(before, [
    { uid: 1, col: 1, row: 0, symbol: 'anubis_mult', modifierValue: 3 },
    { uid: 2, col: 1, row: 3, symbol: 'green_orb' },
  ], 0);
  const step = timeline.buildUnderworldSpinSteps({
    columnsBefore: before, columnsAfter: applied.columns, cascades: [], trailingSpecials: applied.applications,
  }).at(-1);
  const awards = [];
  const play = (mode) => AnubisStage.prototype.playStep.call(
    { ready: true, grid }, step, motion.getMotionProfile(mode),
    { onFreeSpinsAwarded: (fs) => awards.push(fs) },
  );
  const box = grid.pedestalBoxes[1];
  const playing = play('normal');
  const inactiveAlpha = box.label.alpha;
  grid.update(16);
  assert.equal(box.label.text, '12×');
  assert.equal(box.label.alpha, inactiveAlpha);
  assert.deepEqual(awards, []);
  assert.equal(grid.effects.shootBeam.mock.callCount(), 0);
  assert.equal(grid.effects.traceToLockedCounter.mock.callCount(), 1);
  assert.equal(grid.effects.emitShockwave.mock.callCount(), 0);
  assert.equal(grid.effects.showPopup.mock.callCount(), 0);
  assert.equal(grid.onShake.mock.callCount(), 0);
  grid.snapTweens();
  await playing;
  assert.deepEqual(awards, [3]);
  assert.equal(grid.effects.shootBeam.mock.callCount(), 1);
  assert.equal(grid.effects.emitShockwave.mock.callCount(), 1);
  assert.ok(box.label.alpha > inactiveAlpha);

  // Both delayed effects can start during the same frame on skip.
  const skipped = play('skip');
  grid.update(20);
  assert.ok(box.label.alpha > inactiveAlpha);
  grid.snapTweens();
  await skipped;
  assert.deepEqual(awards, [3, 3]);
});

test('Underworld Pixi: os incrementos de cascata só enviam feixes a colunas ativas', async (t) => {
  const grid = await makeGrid(t);
  const columnsAfter = engine.initialColumns();
  columnsAfter[0] = { multiplier: 13, active: false };
  columnsAfter[1] = { multiplier: 2, active: true };
  await grid.animateCascadeWin({
    cascadeIndex: 0, clusters: [], orbGrowth: [], removed: [],
    underworld: { columnsAfter, increments: [{ col: 0 }, { col: 1 }] },
  }, 'underworld', motion.getMotionProfile('normal'), String);
  assert.equal(grid.pedestalBoxes[0].label.text, '13×');
  assert.equal(grid.effects.shootBeam.mock.callCount(), 1);
  assert.equal(grid.effects.shootBeam.mock.calls[0].arguments[2], grid.pedestalCenter(1).x);
});

test('Judgment Pixi: compra e quatro Scatters repõem 1× nos cinco topos até aterrar o primeiro modificador', async (t) => {
  const grid = await makeGrid(t);
  const labels = () => grid.pedestalBoxes.map((box) => box.label.text);
  const ones = Array(5).fill('1×');
  const profile = motion.getMotionProfile('normal');
  for (const options of [{ buy: 'judgment', seed: 'ui-jd-init-0' }, { seed: 'hoa-calib-1:base:6926' }]) {
    const { bonus, base } = engine.resolveRound({ baseBet: 1, ...options });
    assert.equal(base.scatters.count, 4);
    const first = bonus.respins[0];
    grid.enterJudgmentBoard(bonus.initialTops);
    assert.deepEqual(labels(), ones);
    assert.match(grid.pedestalHeaderBadge.text, /TABULEIRO 0×/);
    const falling = grid.animateJudgmentDrop(first, profile);
    grid.update(16);
    assert.deepEqual(labels(), ones);
    grid.snapTweens();
    await falling;
    assert.deepEqual(labels(), ones);
    const resolving = grid.animateJudgmentModifiers(first, profile);
    grid.snapTweens();
    await resolving;
    assert.deepEqual(labels(), first.topsAfter.map((value) => `${value}×`));
  }
});

test('Underworld Pixi: leque único para os cinco contadores inferiores, sem ativar os apagados', async (t) => {
  const grid = await makeGrid(t);
  grid.setTheme('underworld');
  const before = [0, 4, 7, 6000, 9998].map((multiplier, col) => ({ multiplier, active: col === 2 || col === 3 }));
  const result = engine.applyUnderworldModifiers(before, [
    { uid: 1, col: 0, row: 3, symbol: 'epic_anubis_mult', modifierValue: 3 },
    { uid: 2, col: 1, row: 4, symbol: 'green_orb' },
  ], 2);
  const [epic] = result.applications;
  const fx = timeline.describeUnderworldSpecialEffect(epic);
  assert.equal(fx.kind, 'mult_epic');
  assert.equal(fx.triggersActivationVfx, false);
  const awards = [];
  const animation = grid.animateUnderworldSpecials(result.applications, before, motion.getMotionProfile('normal'),
    (fs) => awards.push(fs));
  grid.update(16);
  const boxes = grid.pedestalBoxes;
  assert.ok(boxes.every((b) => b.label.y > grid.cellCenter(0, 5).y));
  assert.deepEqual(boxes.map((b) => b.label.text), ['0×', '12×', '21×', '9999×', '9999×']);
  assert.deepEqual(boxes.map((b) => b.label.alpha === 1), before.map((c) => c.active));
  const endpoints = (fn) => fn.mock.calls.map((c) => c.arguments[2]);
  const x = (col) => grid.pedestalCenter(col).x;
  assert.deepEqual(endpoints(grid.effects.shootBeam), [x(2), x(3)]);
  assert.deepEqual(endpoints(grid.effects.traceToLockedCounter), [x(0), x(1), x(4)]);
  assert.deepEqual(awards, []);
  grid.snapTweens();
  await animation;
  assert.deepEqual(awards, [3]);
  assert.equal(boxes[1].label.alpha, 1);
  assert.equal(boxes[4].label.alpha, boxes[0].label.alpha);
});

test('Judgment Pixi: feixes simultâneos nos topos certos e cinco ondas nos épicos', async (t) => {
  for (const kind of ['skull', 'epic_skull', 'anubis_skull', 'epic_anubis_skull']) {
    const grid = await makeGrid(t);
    grid.setTheme('underworld');
    grid.setTheme('judgment');
    const { step } = engine.resolveJudgmentRespin(engine.createJudgmentState(),
      [null, null, { kind, value: 3 }, null, null]);
    const animation = grid.animateJudgmentModifiers(step, motion.getMotionProfile('normal'));
    const epic = kind.startsWith('epic');
    const targets = epic ? [0, 1, 2, 3, 4] : [2];
    const beams = grid.effects.shootBeam.mock.calls;
    assert.deepEqual(beams.map((c) => c.arguments.slice(2, 4)), targets.map((col) => {
      const pt = grid.pedestalCenter(col);
      assert.ok(pt.y < grid.cellCenter(0, 0).y);
      return [pt.x, pt.y + Math.max(13, grid.rect.pedestalH * 0.33)];
    }));
    assert.equal(grid.effects.emitShockwave.mock.callCount(), epic ? 5 : 0);
    assert.deepEqual(grid.pedestalBoxes.map((box) => box.label.text), step.topsAfter.map((n) => `${n}×`));
    grid.snapTweens();
    await animation;
  }
});
