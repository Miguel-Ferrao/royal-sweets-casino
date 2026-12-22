import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FS } from '../math.ts';
import { pace, reelStops } from '../motion.ts';

test('the second visible FS delays only the remaining reels', () => {
  const grid = Array(25).fill(0);
  const times = () => reelStops(grid, pace(false)).map((stop) => stop.at);
  grid[3] = FS;
  assert.deepEqual(times(), [660, 820, 980, 1140, 1300]);
  grid[14] = FS;
  assert.deepEqual(times(), [660, 820, 980, 1620, 2260]);
  grid[17] = FS;
  assert.deepEqual(times(), [660, 820, 980, 1620, 2260]);
});

test('Turbo keeps the full reveal sequence and finishes counting before the next spin', () => {
  const normal = pace(false);
  const turbo = pace(true);
  for (const key of Object.keys(normal)) {
    assert.equal(turbo[key], Math.round(normal[key] * 0.38));
  }
  for (const speed of [normal, turbo]) {
    assert.ok(speed.count < speed.win);
    const stops = reelStops(Array(25).fill(0), speed);
    assert.equal(stops[4].at - stops[0].at, 4 * speed.cycle);
  }
});
