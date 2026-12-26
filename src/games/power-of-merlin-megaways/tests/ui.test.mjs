import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());

const load = file => vite.ssrLoadModule('/src/games/power-of-merlin-megaways/' + file + '.ts');
const { ALL_MERLIN_SYMBOLS } = await load('symbols');
const { MERLIN_SPRITE_URLS, MERLIN_STAGE_ASSETS } = await load('assets');
const { MerlinStage } = await load('MerlinStage');

test('Merlin: um WebP transparente por ID e dois cenários distintos', async () => {
  assert.deepEqual(Object.keys(MERLIN_SPRITE_URLS).sort(), [...ALL_MERLIN_SYMBOLS].sort());
  for (const id of ALL_MERLIN_SYMBOLS) {
    const file = MERLIN_SPRITE_URLS[id];
    assert.ok(file.endsWith('/symbols/' + id + '.webp'));
    const data = await readFile(new URL('../assets/symbols/' + id + '.webp', import.meta.url));
    assert.equal(data.toString('ascii', 8, 12), 'WEBP');
    assert.ok(data.includes(Buffer.from('ALPH')));
  }
  assert.notEqual(MERLIN_STAGE_ASSETS.bgChamberUrl, MERLIN_STAGE_ASSETS.bgStormUrl);
});

test('Merlin: skip interrompe a animação e repõe o resultado dos rolos, tracker e multiplicador', async t => {
  const { resolveMerlinSpin } = await load('MerlinEngine');
  let seed = 3209;
  const spin = resolveMerlinSpin({ mode: 'free_spin', baseBet: 1, currentMultiplier: 5, rng: () => (seed = seed * 16807 % 2147483647) / 2147483647 });
  const stage = Object.assign(Object.create(MerlinStage.prototype), {
    app: {}, moving: new Set(), verticalNodes: [], trackerNodes: [],
    effects: { finish: t.mock.fn() }, thunder: { stop: t.mock.fn() },
    animateSpin() { return new Promise(resolve => { this.wake = resolve; }); },
    setScatterTease: t.mock.fn(), rebuildBoardNodes: t.mock.fn(), updateMegawaysDisplay: t.mock.fn(),
    setMachineWin: t.mock.fn(), setFsMultiplier: t.mock.fn(),
  });
  const play = stage.playTimeline(spin, false);
  stage.requestSkip();
  await play;
  assert.equal(stage.effects.finish.mock.callCount(), 1);
  assert.deepEqual(stage.rebuildBoardNodes.mock.calls[0].arguments, [spin.finalVertical, spin.finalTracker]);
  assert.deepEqual(stage.setMachineWin.mock.calls[0].arguments, [spin.totalWin]);
  assert.deepEqual(stage.setFsMultiplier.mock.calls[0].arguments, [spin.endingMultiplier]);
  assert.equal(stage.skipping, false);
  assert.equal(stage.playing, false);
});
