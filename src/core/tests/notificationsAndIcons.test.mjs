import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  formatDecimalPt,
  formatIntPt,
  formatMultiplierPt,
  formatPercentPt,
  pluralPt,
} from '../formatPt.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function collectFiles(dirRel) {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
    }
  };
  walk(path.join(ROOT, dirRel));
  return out;
}

test('formatIntPt groups thousands with PT-PT dot separators', () => {
  assert.equal(formatIntPt(0), '0');
  assert.equal(formatIntPt(42), '42');
  assert.equal(formatIntPt(1000), '1.000');
  assert.equal(formatIntPt(66023), '66.023');
  assert.equal(formatIntPt(1250000), '1.250.000');
  assert.equal(formatIntPt(-12500), '−12.500');
  assert.equal(formatIntPt(Number.NaN), '0');
});

test('formatDecimalPt and formatPercentPt use PT-PT comma decimal', () => {
  assert.equal(formatDecimalPt(9.5, 1), '9,5');
  assert.equal(formatDecimalPt(96.5, 2), '96,50');
  assert.equal(formatDecimalPt(1234.56, 2), '1.234,56');
  assert.equal(formatDecimalPt(12.0, 2, true), '12');
  assert.equal(formatDecimalPt(12.5, 2, true), '12,5');

  assert.equal(formatPercentPt(0.095, 1), '9,5%');
  assert.equal(formatPercentPt(0.15, 1), '15,0%');
  assert.equal(formatPercentPt(0.965, 2), '96,50%');
});

test('formatMultiplierPt formats multipliers consistently in PT-PT', () => {
  assert.equal(formatMultiplierPt(12.2, 1), '12,2×');
  assert.equal(formatMultiplierPt(1.5, 2), '1,5×');
  assert.equal(formatMultiplierPt(2.0, 2), '2×');
  assert.equal(formatMultiplierPt(1.25, 2), '1,25×');
  assert.equal(formatMultiplierPt(12500, 0), '12.500×');
});

test('pluralPt handles European Portuguese singular and plural properly', () => {
  assert.equal(pluralPt(1, 'recompensa', 'recompensas'), '1 recompensa');
  assert.equal(pluralPt(2, 'recompensa', 'recompensas'), '2 recompensas');
  assert.equal(pluralPt(0, 'recompensa', 'recompensas'), '0 recompensas');
  assert.equal(pluralPt(1, 'missão', 'missões'), '1 missão');
  assert.equal(pluralPt(3, 'missão', 'missões'), '3 missões');
  assert.equal(pluralPt(1500, 'giro', 'giros'), '1.500 giros');
});

test('No amateur pluralization like "recompensa(s)" remains in lobby UI', () => {
  const files = collectFiles('src/lobby');
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(
      /recompensa\(s\)/i.test(src),
      false,
      `Found amateur pluralization in ${path.relative(ROOT, file)}`
    );
  }
});

test('Premium notification system, unified badge, and bespoke icon family are wired cleanly', () => {
  const app = read('src/App.tsx');
  const header = read('src/lobby/components/GlobalHeader.tsx');
  const lobby = read('src/lobby/LobbyView.tsx');
  const notifCenter = read('src/core/ui/NotificationCenter.tsx');
  const badge = read('src/core/ui/NotificationBadge.tsx');
  const icons = read('src/core/ui/CasinoIcons.tsx');

  // App mounts centralized floating NotificationCenter instead of legacy overlapping toasts
  assert.match(app, /<NotificationCenter\b/);
  assert.doesNotMatch(app, /<AchievementToast\b/);
  assert.doesNotMatch(app, /<LevelUpModal\b/);
  assert.doesNotMatch(app, /<ChallengeToast\b/);

  // LobbyView no longer renders the layout-shifting inline mission banner
  assert.doesNotMatch(lobby, /id="lobby-mission-toast"/);
  assert.match(lobby, /StatusPill/);
  assert.match(lobby, /NotificationBadge/);
  assert.match(lobby, /VaultIcon/);
  assert.match(lobby, /FortuneWheelIcon/);

  // GlobalHeader uses bespoke icons, unified NotificationBadge, and removes tiny Cloud icon in profile dot
  assert.match(header, /VaultIcon/);
  assert.match(header, /GoldCoinIcon/);
  assert.match(header, /DiamondIcon/);
  assert.match(header, /NotificationBadge/);
  assert.doesNotMatch(header, /<CloudOff|<Cloud\b/);

  // NotificationCenter enforces floating overlay, max 2 visible, corner close button, and swipe dismiss
  assert.match(notifCenter, /slice\(0,\s*2\)/);
  assert.match(notifCenter, /domId:\s*'lobby-mission-toast'/);
  assert.match(notifCenter, /domId:\s*'achievement-unlock-toast'/);
  assert.match(notifCenter, /domId:\s*'level-up-banner'/);
  assert.match(notifCenter, /onPointerMove/);

  // NotificationBadge guarantees fixed tabular counter, 99+ cap, cutout ring, and single-line StatusPill
  assert.match(badge, /min-w-\[18px\]/);
  assert.match(badge, /99\+/);
  assert.match(badge, /whitespace-nowrap/);

  // Bespoke icon family exports all required casino icons on the unified 24x24 grid
  for (const name of [
    'VaultIcon',
    'FortuneWheelIcon',
    'GoldCoinIcon',
    'DiamondIcon',
    'SlotsIcon',
    'OriginalsIcon',
    'MissionsIcon',
    'CrownVipIcon',
    'ChallengesIcon',
    'TrophyIcon',
    'ProfileIcon',
    'GiftBonusIcon',
    'HistoryClockIcon',
    'SoundOnIcon',
    'SoundOffIcon',
  ]) {
    assert.match(icons, new RegExp(`export function ${name}\\b`), `Missing bespoke icon ${name}`);
  }
});
