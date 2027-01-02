import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCoins,
  formatCompactCoins,
  formatHudAmount,
  formatPopupAmount,
  getResponsiveAmountFontSize,
  POPUP_COMPACT_THRESHOLD,
} from '../formatMoney.ts';
import { computeViewportMode } from '../hooks/useViewportMode.ts';
import {
  getWinCelebrationTheme,
  getWinCelebrationTierMeta,
  resolveWinCelebrationTier,
} from '../winCelebration/winCelebrationConfig.ts';

test('formatCompactCoins handles euros, K, M and B up to 15+ digits', () => {
  assert.equal(formatCompactCoins(950), '€950,00');
  assert.equal(formatCompactCoins(12_500), '€12.500,00');
  assert.equal(formatCompactCoins(12_500_000), '€12,5M');
  assert.equal(formatCompactCoins(4_982_141_042), '€4,98B');
  assert.equal(formatCompactCoins(4_982_141_042_898), '€4.982,14B');
  assert.equal(formatCompactCoins(999_999_999_999_999), '€1.000.000B');
});

test('formatPopupAmount keeps full display below 1M and switches to compact + secondary line at >= 1M', () => {
  const below = formatPopupAmount(999_999);
  assert.equal(below.isCompact, false);
  assert.equal(below.secondary, null);
  assert.equal(below.primary, formatCoins(999_999));
  assert.match(below.fontSizeCss, /^clamp\(/);

  const atThreshold = formatPopupAmount(POPUP_COMPACT_THRESHOLD);
  assert.equal(atThreshold.isCompact, true);
  assert.equal(atThreshold.primary, '€1M');
  assert.equal(atThreshold.secondary, formatCoins(POPUP_COMPACT_THRESHOLD));

  // 13-digit payout like 4 982 141 042 898,00
  const huge13 = formatPopupAmount(4_982_141_042_898);
  assert.equal(huge13.isCompact, true);
  assert.equal(huge13.primary, '€4.982,14B');
  assert.equal(huge13.secondary, formatCoins(4_982_141_042_898));
  assert.equal(huge13.full, formatCoins(4_982_141_042_898));
  assert.ok(huge13.primary.length <= 10, `compact hero must stay short, got "${huge13.primary}"`);
  assert.match(huge13.fontSizeCss, /^clamp\(/);
  assert.match(huge13.secondaryFontSizeCss, /^clamp\(/);

  // 15-digit extreme payout
  const huge15 = formatPopupAmount(987_654_321_987_654);
  assert.equal(huge15.isCompact, true);
  assert.equal(huge15.primary, '€987.654,32B');
  assert.equal(huge15.secondary, formatCoins(987_654_321_987_654));
  assert.ok(huge15.primary.length <= 12);

  // Locking scaleReferenceValue keeps compact mode consistent during count-up from 0
  const midCountUp = formatPopupAmount(150_000, { scaleReferenceValue: 4_982_141_042_898 });
  assert.equal(midCountUp.isCompact, true);
  assert.equal(midCountUp.primary, '€150K');
  assert.equal(midCountUp.secondary, formatCoins(150_000));
});

test('getResponsiveAmountFontSize scales down denominator as character count grows', () => {
  const shortCss = getResponsiveAmountFontSize('120,00', 'hero');
  const longCss = getResponsiveAmountFontSize('999 999 999,00', 'hero');
  assert.match(shortCss, /calc\(128cqw \/ 6\)/);
  assert.match(longCss, /calc\(128cqw \/ 14\)/);
});

test('formatHudAmount compacts large HUD balances while preserving full exact tooltip value', () => {
  const huge = 4_982_141_042_898;
  const desktop = formatHudAmount(huge, { compact: false });
  assert.equal(desktop.isCompact, true);
  assert.equal(desktop.display, '€4.982,14B');
  assert.equal(desktop.full, formatCoins(huge));

  const mobileMid = formatHudAmount(25_400, { compact: true });
  assert.equal(mobileMid.isCompact, false);
  assert.equal(mobileMid.display, '€25.400,00');
  assert.equal(mobileMid.full, formatCoins(25_400));

  const desktopMid = formatHudAmount(25_400, { compact: false });
  assert.equal(desktopMid.isCompact, false);
  assert.equal(desktopMid.display, '€25.400,00');
  assert.equal(desktopMid.full, formatCoins(25_400));
});

test('computeViewportMode enables 2-row compact footer on mobile & tablet portrait and 1-row on landscape/desktop', () => {
  // Mobile portrait
  assert.equal(computeViewportMode(360, 800).isCompactFooter, true);
  assert.equal(computeViewportMode(390, 844).isCompactFooter, true);

  // Tablet portrait (720px–1099px portrait)
  for (const [w, h] of [
    [720, 1024],
    [768, 1024],
    [820, 1180],
    [1024, 1366],
  ]) {
    const mode = computeViewportMode(w, h);
    assert.equal(mode.isTabletPortrait, true, `expected ${w}x${h} to be tablet portrait`);
    assert.equal(mode.isCompactFooter, true, `expected ${w}x${h} to use compact 2-row footer`);
  }

  // Tablet landscape & PC desktop
  for (const [w, h] of [
    [1024, 768],
    [1180, 820],
    [1280, 800],
    [1440, 900],
    [1920, 1080],
  ]) {
    const mode = computeViewportMode(w, h);
    assert.equal(mode.isTabletPortrait, false, `expected ${w}x${h} not to be tablet portrait`);
    assert.equal(mode.isCompactFooter, false, `expected ${w}x${h} to use desktop 1-row footer`);
  }

  // Mobile landscape uses dedicated side dock
  const phoneLand = computeViewportMode(844, 390);
  assert.equal(phoneLand.isMobileLandscape, true);
  assert.equal(phoneLand.isCompactFooter, false);
});

test('resolveWinCelebrationTier maps exact thresholds (15x, 35x, 75x, 150x, max_win)', () => {
  assert.equal(resolveWinCelebrationTier(10), 'summary');
  assert.equal(resolveWinCelebrationTier(14.99), 'summary');

  assert.equal(resolveWinCelebrationTier(15), 'big');
  assert.equal(getWinCelebrationTierMeta('big').title, 'GRANDE GANHO');

  assert.equal(resolveWinCelebrationTier(35), 'mega');
  assert.equal(getWinCelebrationTierMeta('mega').title, 'MEGA GANHO');

  assert.equal(resolveWinCelebrationTier(75), 'super');
  assert.equal(getWinCelebrationTierMeta('super').title, 'SUPER GANHO');

  assert.equal(resolveWinCelebrationTier(150), 'legendary');
  assert.equal(getWinCelebrationTierMeta('legendary').title, 'GANHO LENDÁRIO');

  assert.equal(resolveWinCelebrationTier(500, true), 'max_win');
  assert.equal(getWinCelebrationTierMeta('max_win').title, 'GANHO MÁXIMO!');
});

test('getWinCelebrationTheme provides distinct thematic presets for all 5 slots and Zeus/Hades modes', () => {
  const anubis = getWinCelebrationTheme('hand-of-anubis');
  const sugar = getWinCelebrationTheme('sugar-rush-1000');
  const bandit = getWinCelebrationTheme('le-bandit');
  const olympus = getWinCelebrationTheme('zeus-vs-hades', 'olympus');
  const hades = getWinCelebrationTheme('zeus-vs-hades', 'hades');
  const merlin = getWinCelebrationTheme('power-of-merlin-megaways');

  const all = [anubis, sugar, bandit, olympus, hades, merlin];
  assert.equal(new Set(all.map((t) => t.id)).size, 6);
  assert.equal(new Set(all.map((t) => t.cssClass)).size, 6);
  assert.equal(new Set(all.map((t) => t.badgeLabel)).size, 6);
  assert.equal(new Set(all.map((t) => t.particleStyle)).size, 6);

  assert.equal(anubis.cssClass, 'wcm-theme-anubis');
  assert.equal(sugar.cssClass, 'wcm-theme-sugar');
  assert.equal(bandit.cssClass, 'wcm-theme-bandit');
  assert.equal(olympus.cssClass, 'wcm-theme-olympus');
  assert.equal(hades.cssClass, 'wcm-theme-hades');
  assert.equal(merlin.cssClass, 'wcm-theme-merlin');
});

test('resolveMaxBetIndex selects highest valid affordable bet step respecting level caps and stake multipliers', async () => {
  const { resolveMaxBetIndex } = await import('../betUtils.ts');
  const steps = [1, 2, 5, 10, 20, 50, 100, 250, 500, 1000];

  // Picks highest step covered by balance
  assert.equal(resolveMaxBetIndex(steps, steps.length - 1, 150), 6); // 100
  assert.equal(resolveMaxBetIndex(steps, steps.length - 1, 250), 7); // 250 exact
  assert.equal(resolveMaxBetIndex(steps, steps.length - 1, 4_982_141_042_898), 9); // 1000

  // Respects progression unlock cap (maxAllowedIndex)
  assert.equal(resolveMaxBetIndex(steps, 5, 100_000), 5); // capped at 50

  // Respects Ante Bet (1.25x) and Bonus Hunt (3x) stake multipliers
  assert.equal(resolveMaxBetIndex(steps, steps.length - 1, 120, 1.25), 5); // 50*1.25=62.5 <= 120 (100*1.25=125 > 120)
  assert.equal(resolveMaxBetIndex(steps, steps.length - 1, 125, 1.25), 6); // 100*1.25=125 <= 125
  assert.equal(resolveMaxBetIndex(steps, steps.length - 1, 299, 3), 5); // 50*3=150 <= 299 (100*3=300 > 299)
  assert.equal(resolveMaxBetIndex(steps, steps.length - 1, 300, 3), 6); // 100*3=300 <= 300

  // Falls back safely to index 0 when balance is below minimum bet
  assert.equal(resolveMaxBetIndex(steps, steps.length - 1, 0), 0);
  assert.equal(resolveMaxBetIndex(steps, steps.length - 1, 0.5), 0);
});

test('Auto-Spin infinito (∞) arranca, mantém estado entre jogadas, para manualmente e para sem saldo', async () => {
  const {
    AUTO_SPIN_INFINITE,
    AUTO_SPIN_OPTIONS,
    advanceAutoSpin,
    consumeAutoSpin,
    formatAutoSpinBadge,
    isAutoSpinActive,
    isAutoSpinInfinite,
    stopAutoSpin,
  } = await import('../autoSpin.ts');

  // Options include finite tiers + infinite
  assert.deepEqual([...AUTO_SPIN_OPTIONS], [10, 25, 50, 100, Infinity]);

  // Start infinite mode
  let state = AUTO_SPIN_INFINITE;
  assert.equal(isAutoSpinActive(state), true);
  assert.equal(isAutoSpinInfinite(state), true);
  assert.equal(formatAutoSpinBadge(state), '∞');

  // Stays infinite across repeated spins while balance covers spin cost
  let balance = 100;
  const bet = 20;
  for (let i = 0; i < 5; i++) {
    const step = advanceAutoSpin(state, balance, bet);
    assert.equal(step.shouldSpin, true);
    assert.equal(step.nextRemaining, Infinity);
    state = step.nextRemaining;
    balance -= bet;
  }
  assert.equal(balance, 0);

  // Stops automatically when balance becomes insufficient
  const insufficient = advanceAutoSpin(state, balance, bet);
  assert.equal(insufficient.shouldSpin, false);
  assert.equal(insufficient.nextRemaining, 0);
  assert.equal(isAutoSpinActive(insufficient.nextRemaining), false);

  // Manual stop clears infinite state immediately
  state = AUTO_SPIN_INFINITE;
  assert.equal(consumeAutoSpin(state), Infinity);
  state = stopAutoSpin();
  assert.equal(state, 0);
  assert.equal(isAutoSpinActive(state), false);

  // Finite countdown decrements normally down to 0
  assert.equal(consumeAutoSpin(10), 9);
  assert.equal(consumeAutoSpin(1), 0);
  assert.equal(formatAutoSpinBadge(25), '25');
});



test('saldos e prémios compactos nos jogos, incluindo High Roller', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  for (const [value, label] of [[500e6,'€500M'],[483980000000,'€483,98B'],[7220000000000,'€7.220B']]) {
    assert.equal(formatCompactCoins(value),label);
    for (const compact of [true,false]) assert.equal(formatHudAmount(value,{compact}).display,label);
  }
  const games = new URL('../../games/',import.meta.url);
  for (const path of readdirSync(games,{recursive:true}).filter(p=>p.endsWith('.tsx'))) {
    const visible = readFileSync(new URL(path,games),'utf8').replace(/(?:title|aria-label)=\{[^}]+\}/g,'');
    assert.doesNotMatch(visible,/format(?:Whole)?Coins\((?:balance|displayBalance|displayedBalance|freeSpinsTotalWin|cumWin|buyNormalCost|buySuperCost|displayWin|price)\)|balance\.to(?:LocaleString|Fixed)\(/i,path);
  }
});
