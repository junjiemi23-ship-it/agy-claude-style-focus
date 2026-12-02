import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  normalizeCrabSignboardMode,
  readCrabSignboardState,
  countCrabSignboardSession,
  chooseCrabSignboard,
  pickNextQuoteIndex,
  signboardReactionForKind,
} = require('../focus-core.js');

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = 100 * HOUR;

function choose({ state, ...options } = {}) {
  return chooseCrabSignboard({
    now: NOW,
    hour: 14,
    mountedAt: NOW - HOUR,
    trigger: 'tickle',
    rand: () => 0,
    state: readCrabSignboardState({ sessions: 3, ...state }),
    ...options,
  });
}

test('tickle picker uses all other quotes without immediate repeats', () => {
  assert.equal(pickNextQuoteIndex(0, 0), -1);
  assert.equal(pickNextQuoteIndex(1, 0), 0);
  assert.equal(pickNextQuoteIndex(21, -1, () => 0.999), 20);
  let last = 0;
  for (let i = 0; i < 100; i++) {
    const next = pickNextQuoteIndex(21, last, () => (i % 20) / 20);
    assert.notEqual(next, last);
    assert.ok(next >= 0 && next < 21);
    last = next;
  }
  const other = Array.from({ length: 20 }, (_, i) => pickNextQuoteIndex(21, 7, () => (i + 0.5) / 20));
  assert.deepEqual(other, Array.from({ length: 21 }, (_, i) => i).filter((i) => i !== 7));
});

test('normalizes legacy configuration and malformed signboard storage', () => {
  for (const mode of ['auto', 'care', 'off']) {
    assert.equal(normalizeCrabSignboardMode(mode), mode);
  }
  assert.equal(normalizeCrabSignboardMode(undefined), 'auto');
  assert.equal(normalizeCrabSignboardMode('invalid'), 'auto');
  assert.deepEqual(readCrabSignboardState({
    sessions: -1,
    starFed: 'true',
    starDismissed: true,
    starShownCount: 1.5,
    lastShownAt: Infinity,
  }), {
    sessions: 0,
    lastSessionCountedAt: 0,
    starFed: false,
    starDismissed: true,
    starShownCount: 0,
    lastShownAt: 0,
  });
  assert.equal(choose({ mode: 'off' }), null);
  assert.equal(choose({ mode: 'care' }), 'almanac');
  assert.equal(choose({ mode: 'auto' }), 'star');
});

test('counts the initial mount once and later mounts at least 30 minutes apart', () => {
  const first = countCrabSignboardSession(readCrabSignboardState(null), NOW);
  assert.equal(first.sessions, 1);
  assert.equal(first.lastSessionCountedAt, NOW);
  assert.strictEqual(countCrabSignboardSession(first, NOW + 30 * MINUTE - 1), first);
  const second = countCrabSignboardSession(first, NOW + 30 * MINUTE);
  assert.equal(second.sessions, 2);
  assert.equal(second.lastSessionCountedAt, NOW + 30 * MINUTE);
  assert.equal(first.sessions, 1);
});

test('active double-click shows Star immediately up to two displays and falls back to care during cooldown', () => {
  assert.equal(choose({ state: { sessions: 1 } }), 'star');
  assert.equal(choose({ state: { sessions: 2 } }), 'star');
  assert.equal(choose({ state: { starShownCount: 1, lastShownAt: NOW - 12 * HOUR + 1 } }), 'almanac');
  assert.equal(choose({ state: { starShownCount: 1, lastShownAt: NOW - 12 * HOUR } }), 'star');
  assert.equal(choose({ state: { starShownCount: 2 } }), 'almanac');
  assert.equal(choose({ trigger: 'idle', state: { starShownCount: 2 } }), null);
});

test('idle Star requests require a third session, 45 seconds quiet, and a 24-hour cooldown', () => {
  assert.equal(choose({ trigger: 'idle', state: { sessions: 2 } }), null);
  assert.equal(choose({ trigger: 'idle', mountedAt: NOW }), null);
  assert.equal(choose({ trigger: 'idle', lastTypingAt: NOW - 44_999 }), null);
  assert.equal(choose({ trigger: 'idle', lastBubbleAt: NOW - 24 * HOUR + 1 }), null);
  assert.equal(choose({
    trigger: 'idle',
    state: { starShownCount: 1, lastShownAt: NOW - 24 * HOUR + 1 },
  }), null);
  assert.equal(choose({
    trigger: 'idle',
    lastTypingAt: NOW - 45_000,
    lastBubbleAt: NOW - 24 * HOUR,
  }), 'star');
});

test('feeding switches to care and dismissal limits auto mode to active interaction', () => {
  const fed = { starFed: true, starShownCount: 1 };
  const dismissed = { starDismissed: true, starShownCount: 1 };
  assert.equal(choose({ state: fed }), 'fedPraise');
  assert.equal(choose({ state: fed, trigger: 'idle' }), 'water');
  assert.equal(choose({ state: dismissed }), 'almanac');
  assert.equal(choose({ state: dismissed, trigger: 'idle' }), null);
  assert.equal(choose({ state: dismissed, trigger: 'idle', mode: 'care' }), 'water');
  assert.equal(choose({ state: { ...dismissed, ...fed }, trigger: 'idle' }), 'water');
});

test('care chooses night before water, shares an hourly idle cooldown, and rotates tickle copy', () => {
  const idleCare = { mode: 'care', trigger: 'idle' };
  for (const hour of [23, 0, 4]) {
    assert.equal(choose({ ...idleCare, hour }), 'night');
  }
  for (const hour of [5, 22]) {
    assert.equal(choose({ ...idleCare, hour }), 'water');
  }
  assert.equal(choose({ ...idleCare, mountedAt: NOW - 45 * MINUTE + 1 }), null);
  assert.equal(choose({ ...idleCare, mountedAt: NOW - 45 * MINUTE }), 'water');
  assert.equal(choose({ ...idleCare, lastCareAt: NOW - HOUR + 1 }), null);
  assert.equal(choose({ ...idleCare, lastCareAt: NOW - HOUR }), 'water');
  assert.equal(choose({ mode: 'care', rand: () => 0.75 }), 'praise');
  assert.equal(choose({ state: { starFed: true }, rand: () => 0.5 }), 'almanac');
  assert.equal(choose({ state: { starFed: true }, rand: () => 0.9 }), 'praise');
});

test('meteor, takeover, error, hidden windows and disabled mascot block all signboards; focus mode blocks only idle popups', () => {
  for (const blocker of [
    { isFlightActive: true },
    { hasDecisionCard: true },
    { hasError: true },
    { isVisible: false },
    { mascot: 'off' },
  ]) {
    assert.equal(choose(blocker), null);
    assert.equal(choose({ ...blocker, mode: 'care', trigger: 'idle' }), null);
  }
  assert.equal(choose({ focusMode: true, trigger: 'idle' }), null);
  assert.equal(choose({ focusMode: true, mode: 'care', trigger: 'idle' }), null);
  assert.equal(choose({ focusMode: true }), 'star');
  assert.equal(choose({ isRunning: true, trigger: 'idle' }), null);
  assert.equal(choose({ lastTypingAt: NOW - 500, trigger: 'idle' }), null);
  assert.equal(choose({ lastTypingAt: NOW - 500 }), 'star');
});

test('signboardReactionForKind maps every signboard kind to dedicated crab animations', () => {
  assert.deepEqual(signboardReactionForKind('star'), { key: 'hold-star', mode: 'loop', holdWhileOpen: true });
  assert.deepEqual(signboardReactionForKind('celebration'), { key: 'star-cheer', mode: 'loop', holdWhileOpen: true });
  assert.deepEqual(signboardReactionForKind('fedPraise'), {
    key: 'building',
    mode: 'once',
    nextKey: 'happy',
    nextMode: 'once',
    holdWhileOpen: true,
  });
  assert.deepEqual(signboardReactionForKind('almanac'), { key: 'conducting', mode: 'loop', holdWhileOpen: true });
  assert.deepEqual(signboardReactionForKind('praise'), { key: 'conducting', mode: 'loop', holdWhileOpen: true });
  assert.deepEqual(signboardReactionForKind('water'), { key: 'waking', mode: 'once', holdWhileOpen: false });
  assert.deepEqual(signboardReactionForKind('night'), { key: 'sleeping', mode: 'loop', holdWhileOpen: true });
  assert.equal(signboardReactionForKind('unknown'), null);
});
