import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAT, FS } from '../math.ts';
import { pace, reelStops, visibleCats, winTitle } from '../motion.ts';
import { initialState, resolveGrid } from '../engine.ts';

test('only the remaining reels wait another 850ms after the second visible FS', () => {
  const grid = Array(25).fill(0);
  const times = () => reelStops(grid, pace(false)).map((stop) => stop.at);
  grid[3] = FS;
  assert.deepEqual(times(), [900, 1280, 1660, 2040, 2420]);
  grid[14] = FS;
  assert.deepEqual(times(), [900, 1280, 1660, 2890, 4120]);
  grid[17] = FS;
  assert.deepEqual(times(), [900, 1280, 1660, 2890, 4120]);
});

test('Turbo scales every phase and strip duration to 35%', () => {
  const normal = pace(false);
  const turbo = pace(true);
  for (const key of Object.keys(normal)) {
    assert.equal(turbo[key], normal[key] * 0.35);
  }
  for (const speed of [normal, turbo]) {
    assert.ok(speed.count < speed.win);
    const stops = reelStops(Array(25).fill(0), speed);
    for (const stop of stops)
      assert.ok(Math.abs(stop.cycles * stop.cycle + speed.landing - stop.at) < 1e-6);
    assert.equal(stops[4].at - stops[0].at, 4 * speed.interval);
  }
});

test('head-only wins stretch without changing the award or drawing another multiplier', () => {
  const grid = Array.from({ length: 25 }, (_, i) => Math.floor(i / 5));
  grid[0] = CAT;
  const resolve = () => resolveGrid(grid, {}, initialState(), 1);
  assert.deepEqual(visibleCats(resolve()), []);
  grid[5] = grid[10] = 6;
  grid[6] = 4;
  grid[11] = 3;
  const board = resolve();
  assert.deepEqual(visibleCats(board), [{ reel: 0, row: 0, multiplier: 1 }]);
  assert.deepEqual(board.newExpandingWilds, []);
});
test('inclusive celebration thresholds', () => {
  assert.deepEqual([14.99, 15, 34.99, 35, 74.99, 75].map(winTitle), [
    '',
    'BIG WIN',
    'BIG WIN',
    'MEGA WIN',
    'MEGA WIN',
    'EPIC WIN',
  ]);
});
