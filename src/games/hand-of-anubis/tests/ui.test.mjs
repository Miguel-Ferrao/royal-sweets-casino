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
});

test('alertas por jogada e total do bónus: patamares inclusivos sobre a aposta base', () => {
  const cases = [
    [15, 'GRANDE GANHO', 2400],
    [35, 'MEGA GANHO', 3000],
    [75, 'SUPER GANHO', 3600],
    [150, 'GANHO LENDÁRIO', 4400],
  ];
  for (const source of ['base', 'underworld', 'underworld_total', 'judgment_total']) {
    const get = (amount, turbo = false) => motion.winAlert(source, amount, 2, turbo);
    assert.equal(get(0), null);
    assert.equal(get(0.01).tier, 'regular');
    assert.equal(get(1).duration - get(1).countDuration, 800);
    for (const [threshold, title, duration] of cases) {
      const amount = threshold * 2;
      assert.notEqual(get(amount - 0.01).title, title);
      assert.equal(get(amount).title, title);
      assert.equal(get(amount + 0.01).title, title);
      assert.equal(get(amount).duration, duration);
      assert.equal(get(amount, true).duration, duration * 0.375);
    }
  }
});

test('um skip anterior nunca suprime o primeiro frame do alerta, novo clique termina-o', async (t) => {
  let frame;
  globalThis.requestAnimationFrame = fn => { frame = fn; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = null; };
  t.after(() => {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  const runner = new StepRunner();
  runner.requestSkip();
  const painted = [];
  const alert = runner.present(2400, elapsed => painted.push(elapsed));
  assert.equal(runner.isSkipped(), false);
  frame(8000);
  frame(8016);
  assert.deepEqual(painted, [0, 16]);
  runner.requestSkip();
  await alert;
  assert.equal(frame, null);
});

test('cadência total inclui a última coluna, a última linha e o ressalto', () => {
  const normal = motion.getMotionProfile('normal');
  const turbo = motion.getMotionProfile('turbo');
  assert.deepEqual(
    [normal.colStagger, normal.clusterHighlight, normal.clusterPop, normal.orbBeamDuration,
      normal.specialPulse, normal.judgmentResolve, normal.iceFreeze, normal.crusherSlam,
      normal.betweenSpins, normal.bonusBannerHold, normal.bonusExitSettle],
    [65, 560, 310, 600, 620, 620, 580, 780, 800, 1600, 1600],
  );
  for (const profile of [normal, turbo]) {
    const end = motion.computeDropDelay(4, 0, 6, profile) + profile.dropDuration + profile.bounceDuration;
    const jdEnd = 4 * profile.colStagger + profile.judgmentDrop + profile.bounceDuration;
    const target = profile === normal ? 600 : 225;
    assert.ok(Math.abs(end - target) <= 2);
    assert.ok(Math.abs(jdEnd - target) <= 2);
    for (let col = 0; col < 5; col++) {
      const { delay, totalDur } = motion.cascadeTiming(col, profile);
      assert.equal(delay + totalDur, profile === normal ? 460 : 173);
    }
  }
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
    emitBurst: t.mock.fn(),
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
  for (const options of [{ buy: 'judgment', seed: 'ui-jd-init-0' }, { seed: 'hoa-calib-1:base:69298' }]) {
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

test('Pixi: uma grelha anterior não prolonga a queda e o valor de cada cluster fica durante o destaque', async t => {
  const profile = motion.getMotionProfile('normal');
  for (const mode of ['base', 'underworld']) {
    const grid = await makeGrid(t);
    let spin;
    for (let i = 0; i < 200; i++) {
      const resolve = mode === 'base' ? engine.resolveBaseSpin : engine.resolveUnderworldSpin;
      spin = resolve({ baseBet: 2, seed: 'popup-' + i });
      if (spin.cascades.length && !spin.cascades[0].orbGrowth.length) break;
    }
    const step = spin.cascades[0];
    grid.setStaticGrid(spin.initialGrid, mode, spin.columnsBefore);
    const falling = grid.animateDropGrid(spin.initialGrid, mode, profile, spin.columnsBefore);
    grid.update(599);
    assert.ok(grid.tweens.length > 0);
    grid.update(1);
    assert.equal(grid.tweens.length, 0);
    await falling;
    grid.effects.emitBurst.mock.resetCalls();
    const glow = grid.animateCascadeWin(step, mode, profile, String);
    const calls = grid.effects.showPopup.mock.calls;
    assert.equal(calls.length, step.clusters.length);
    step.clusters.forEach((cl, i) => {
      assert.ok(calls[i].arguments[2].startsWith('+' + cl.win));
      assert.equal(calls[i].arguments[5], 870);
    });
    grid.update(559);
    assert.equal(grid.effects.emitBurst.mock.callCount(), 0);
    grid.update(1);
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(grid.effects.emitBurst.mock.callCount(), step.removed.length);
    grid.update(310);
    await glow;
    const refill = grid.animateCascadeGravity(step, profile);
    grid.update(459);
    assert.ok(grid.tweens.length > 0);
    grid.update(1);
    await refill;
  }
});

test('Judgment: dois modificadores ocupam dois tempos e os cinco feixes do épico partem juntos', async t => {
  const grid = await makeGrid(t);
  const profile = motion.getMotionProfile('normal');
  const { step } = engine.resolveJudgmentRespin(engine.createJudgmentState(),
    [{ kind: 'skull', value: 3 }, { kind: 'epic_anubis_skull', value: 2 }, null, null, null]);
  const falling = grid.animateJudgmentDrop(step, profile);
  grid.update(599);
  assert.ok(grid.tweens.length > 0);
  grid.update(1);
  await falling;
  const resolve = grid.animateJudgmentModifiers(step, profile);
  grid.update(619);
  assert.equal(grid.effects.shootBeam.mock.callCount(), 1);
  assert.equal(grid.pedestalBoxes[0].label.text, '4×');
  grid.update(1);
  assert.equal(grid.effects.shootBeam.mock.callCount(), 6);
  assert.equal(grid.pedestalBoxes[0].label.text, '8×');
  grid.update(620);
  await resolve;
});

test('Judgment Pixi: o gelo assenta e o Crusher desce antes do impacto, com skip imediato', async t => {
  const grid = await makeGrid(t);
  const normal = motion.getMotionProfile('normal');
  let state = engine.createJudgmentState();
  for (const kind of ['ice', 'ice', 'crusher']) {
    const result = engine.resolveJudgmentRespin(state, [{ kind }, null, null, null, null]);
    const { step } = result;
    const falling = grid.animateJudgmentDrop(step, normal);
    grid.update(600);
    await falling;
    if (kind === 'ice') {
      const ice = grid.animateJudgmentIce(step, normal);
      grid.update(579);
      assert.ok(grid.tweens.length);
      grid.update(1);
      await ice;
    } else {
      const crusher = grid.judgmentTempNodes.get(0);
      const start = crusher.y;
      const crush = grid.animateJudgmentCrushers(step, normal);
      grid.update(300);
      assert.ok(crusher.y > start);
      assert.equal(grid.judgmentNodes.size, 2);
      grid.update(129);
      await Promise.resolve();
      assert.equal(grid.judgmentNodes.size, 1);
      grid.update(350);
      assert.ok(grid.tweens.length);
      grid.update(1);
      await crush;
      const again = grid.animateJudgmentDrop(step, normal);
      grid.skipSpin();
      await again;
      await grid.animateJudgmentCrushers(step, normal);
      assert.equal(grid.tweens.length, 0);
    }
    grid.settleJudgmentRespin(step);
    state = result.state;
  }
});

test('Underworld timeline: nunca emite eventos duplicados de green_orb para a mesma célula/coluna na mesma rodada', () => {
  for (let i = 0; i < 400; i++) {
    const session = engine.resolveUnderworldSession({ baseBet: 1, seed: `uw-tl-orb-${i}` });
    const sessionGreenCols = new Set();
    for (const spin of session.spins) {
      const steps = timeline.buildUnderworldSpinSteps(spin, 0);
      const seenUids = new Set();
      const seenGreenColsInSpin = new Set();
      const seenCellKeysInStep = new Set();
      for (const st of steps) {
        if (st.kind !== 'underworld_specials') continue;
        seenCellKeysInStep.clear();
        for (const sp of st.specials) {
          assert.ok(!seenUids.has(sp.uid), `Evento duplicado na timeline para uid ${sp.uid}`);
          seenUids.add(sp.uid);
          const cellKey = `${sp.col}:${sp.row}`;
          assert.ok(!seenCellKeysInStep.has(cellKey), `2 especiais na mesma célula ${cellKey} no mesmo passo`);
          seenCellKeysInStep.add(cellKey);
          if (sp.symbol === 'green_orb') {
            assert.ok(!seenGreenColsInSpin.has(sp.col), `2 eventos green_orb na coluna ${sp.col} na mesma rodada`);
            assert.ok(!sessionGreenCols.has(sp.col), `2 eventos green_orb na coluna ${sp.col} no mesmo bónus`);
            seenGreenColsInSpin.add(sp.col);
            sessionGreenCols.add(sp.col);
            assert.equal(sp.activated, true);
          }
        }
      }
    }
  }
});


test('Bónus: tempo de ponta a ponta da timeline Pixi, incluindo espera após assentar', async t => {
  const { AnubisStage } = await vite.ssrLoadModule('/src/games/hand-of-anubis/renderer/AnubisStage.ts');
  async function measure(steps, turbo = false) {
    const grid = await makeGrid(t);
    const runner = new StepRunner(turbo);
    const clock = [];
    runner.wait = async ms => { clock.push(['pause', ms]); };
    await runner.runBonusSpin(steps, async (step, ctx) => {
      const playing = AnubisStage.prototype.playStep.call({ ready: true, grid }, step, ctx.profile, { formatAmount: String });
      let elapsed = 0;
      // Advance to each actual Pixi tween boundary, including delayed and sequential work.
      while (grid.tweens.length) {
        const dt = Math.max(...grid.tweens.map(tw => tw.delay + tw.duration - tw.elapsed));
        grid.update(dt);
        elapsed += dt;
        await Promise.resolve();
        await Promise.resolve();
      }
      await playing;
      clock.push([step.kind, elapsed]);
    }, async () => { clock.push(['settled', 0]); });
    assert.equal(clock.at(-2)[0], 'settled');
    return clock.reduce((total, [, ms]) => total + ms, 0);
  }
  const session = engine.resolveUnderworldSession({ baseBet: 1, seed: 'timing' });
  const empty = session.spins.map(spin => timeline.buildUnderworldSpinSteps(spin)).find(steps => steps.length === 1);
  const jd = drops => timeline.buildJudgmentRespinSteps(engine.resolveJudgmentRespin(engine.createJudgmentState(), drops).step);
  for (const steps of [empty, jd(Array(5).fill(null))]) {
    assert.equal(await measure(steps), 1800);
    assert.ok(await measure(steps, true) < 700);
  }
  assert.equal(await measure(jd([{ kind: 'ice' }, { kind: 'ice' }, { kind: 'skull', value: 2 },
    { kind: 'epic_skull', value: 2 }, null])), 1800 + 4 * 850);
  const pair = kind => [{ kind }, { kind }, null, null, null];
  const first = engine.resolveJudgmentRespin(engine.createJudgmentState(), pair('ice'));
  const second = engine.resolveJudgmentRespin(first.state, pair('ice'));
  const crushers = engine.resolveJudgmentRespin(second.state, pair('crusher'));
  assert.equal(await measure(timeline.buildJudgmentRespinSteps(crushers.step)), 1800 + 2 * 850);
  let spin;
  for (let i = 0; i < 500; i++) {
    spin = engine.resolveUnderworldSpin({ baseBet: 1, seed: 'multi-' + i });
    if (spin.cascades.some(c => c.clusters.length > 1)) break;
  }
  assert.ok(spin.cascades.some(c => c.clusters.length > 1));
  const clusters = spin.cascades.reduce((n, c) => n + c.clusters.length, 0);
  const specials = spin.cascades.reduce((n, c) => n + c.underworld.specialsApplied.length, spin.trailingSpecials.length);
  assert.equal(await measure(timeline.buildUnderworldSpinSteps(spin)),
    1800 + clusters * 770 + (specials + spin.cascades.length) * 750);
});

test('Bónus (Underworld e Judgment): toque/clique no ecrã nunca acelera nem salta o spin/respin, só o botão Turbo controla a velocidade', async (t) => {
  let frame;
  globalThis.requestAnimationFrame = (fn) => { frame = fn; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = null; };
  t.after(() => {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });

  const runner = new StepRunner(false);

  // 1) Underworld / Judgment bonus spin: requestSkip() é ignorado (retorna 'none'), não altera modo nem encurta esperas
  const seenModes = [];
  const skipResults = [];
  const originalWait = runner.wait.bind(runner);
  let waitedBetweenSpinsMs = 0;

  // Use short real timer for steps & spy on the trailing betweenSpins wait
  runner.wait = async (ms) => {
    if (ms >= 800) {
      // Simulate user tapping screen during the inter-spin pause as well
      skipResults.push(runner.requestSkip());
      waitedBetweenSpinsMs = ms;
      return originalWait(40);
    }
    return originalWait(ms);
  };

  const t0 = performance.now();
  const ok = await runner.runBonusSpin(
    ['drop_grid', 'underworld_specials', 'judgment_settle'],
    async (_step, ctx) => {
      seenModes.push(ctx.profile.mode);
      assert.equal(ctx.skipped, false);
      assert.equal(runner.isInBonus(), true);
      setTimeout(() => {
        skipResults.push(runner.requestSkip());
      }, 8);
      await ctx.wait(45);
      assert.equal(runner.isSkipped(), false);
      assert.equal(ctx.profile.mode, 'normal');
    },
    async () => {
      // Win celebration modal during bonus CAN be dismissed by click/tap...
      const modalDone = runner.present(2400, () => {});
      assert.equal(runner.isOverlayActive(), true);
      frame(1000);
      assert.equal(runner.requestSkip(), 'overlay');
      await modalDone;
      assert.equal(runner.isOverlayActive(), false);
      // ...and dismissing the modal MUST NOT leak skip into betweenSpins or the next spin!
      assert.equal(runner.isSkipped(), false);
      assert.equal(runner.currentMode(), 'normal');
    },
  );
  const elapsed = performance.now() - t0;

  assert.equal(ok, true);
  assert.equal(runner.isInBonus(), false);
  assert.deepEqual(seenModes, ['normal', 'normal', 'normal']);
  assert.ok(skipResults.length >= 4 && skipResults.every((r) => r === 'none'),
    `cliques durante bónus devem ser ignorados: ${JSON.stringify(skipResults)}`);
  assert.equal(waitedBetweenSpinsMs, motion.getMotionProfile('normal', true).betweenSpins);
  assert.ok(elapsed >= 150, `esperas do bónus não foram encurtadas pelo clique (${elapsed.toFixed(1)} ms)`);

  // 2) Fechar o banner de entrada do bónus (waitOverlay) não propaga skip para o 1.º spin do bónus
  const bannerPromise = runner.waitOverlay(1600);
  assert.equal(runner.isOverlayActive(), true);
  assert.equal(runner.requestSkip(), 'overlay');
  await bannerPromise;
  assert.equal(runner.isSkipped(), false);
  assert.equal(runner.currentMode(), 'normal');

  // 3) Apenas o botão Turbo (setTurbo) acelera os bónus
  let observedTurboMode = null;
  await runner.runBonusSpin(['judgment_drop', 'judgment_settle'], async (step, ctx) => {
    if (step === 'judgment_drop') {
      assert.equal(runner.requestSkip(), 'none');
      assert.equal(ctx.profile.mode, 'normal');
      runner.setTurbo(true);
    } else {
      observedTurboMode = ctx.profile.mode;
    }
  });
  assert.equal(observedTurboMode, 'turbo');
});

