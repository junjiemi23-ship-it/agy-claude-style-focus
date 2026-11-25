import test from 'node:test';
import assert from 'node:assert/strict';
import focusCore from '../focus-core.js';

const {
  countCodeLines, describeHistoryPrompt, filterHistoryEntries, findCurrentHistoryIndex,
  findHistoryMessageIndex, getCollapsedScrollTop, matchHistoryHotkey,
} = focusCore;

test('code folding counts logical lines across newline formats and ignores the renderer terminator', () => {
  assert.equal(countCodeLines(''), 0);
  assert.equal(countCodeLines('one'), 1);
  assert.equal(countCodeLines('one\n\n'), 2);
  assert.equal(countCodeLines('one\r\ntwo\rthree\n'), 3);
  assert.equal(countCodeLines('line\n'.repeat(47)), 47);
  assert.equal(countCodeLines('line\n'.repeat(48)), 48);
});

test('folding adjusts scrollTop for the clipped portion above the viewport', () => {
  assert.equal(getCollapsedScrollTop(1000, -40, 768, 192), 1000);
  assert.equal(getCollapsedScrollTop(1000, 180, 768, 192), 1000);
  assert.equal(getCollapsedScrollTop(1000, 250, 768, 192), 942);
  assert.equal(getCollapsedScrollTop(1000, 900, 768, 192), 424);
  assert.equal(getCollapsedScrollTop(100, 900, 768, 192), 0);
});

test('Alt+Arrow navigation respects native and nested editors plus IME and modifiers', () => {
  const up = { key: 'ArrowUp', altKey: true };
  const matches = (key) => ({ closest: () => ({ matches: (tags) => tags.includes(key) }) });
  const editableAncestor = (value) => ({ closest: () => ({ matches: () => false, getAttribute: () => value }) });
  assert.equal(matchHistoryHotkey(up), -1);
  assert.equal(matchHistoryHotkey({ ...up, key: 'ArrowDown' }), 1);
  for (const key of ['ctrlKey', 'shiftKey', 'metaKey', 'isComposing', 'defaultPrevented']) {
    assert.equal(matchHistoryHotkey({ ...up, [key]: true }), 0, key);
  }
  assert.equal(matchHistoryHotkey({ ...up, altKey: false }), 0);
  assert.equal(matchHistoryHotkey({ ...up, key: 'ArrowLeft' }), 0);
  assert.equal(matchHistoryHotkey({ ...up, target: matches('input') }), 0);
  assert.equal(matchHistoryHotkey(up, matches('textarea')), 0);
  assert.equal(matchHistoryHotkey({ ...up, target: editableAncestor('true') }), 0);
  assert.equal(matchHistoryHotkey({ ...up, target: editableAncestor('') }), 0);
  assert.equal(matchHistoryHotkey({ ...up, target: editableAncestor('plaintext-only') }), 0);
  assert.equal(matchHistoryHotkey({ ...up, target: editableAncestor('false') }), -1);
  assert.equal(matchHistoryHotkey({ ...up, composedPath: () => [{ isContentEditable: true }] }), 0);
});

test('history navigation chooses targets from current scroll position then follows the last jump without wrapping', () => {
  const offsets = [-600, -240, 0, 120, 220];
  assert.equal(findHistoryMessageIndex(offsets, -1, -1), 1);
  assert.equal(findHistoryMessageIndex(offsets, 1, -1), 3);
  assert.equal(findHistoryMessageIndex(offsets, -1, -1, 300), 4);
  assert.equal(findHistoryMessageIndex(offsets, -1, 2), 1);
  assert.equal(findHistoryMessageIndex(offsets, 1, 2), 3);
  assert.equal(findHistoryMessageIndex(offsets, -1, 0), -1);
  assert.equal(findHistoryMessageIndex(offsets, 1, 4), -1);
  assert.equal(findHistoryMessageIndex([], 1, -1), -1);
});

test('history directory uses a single-line 28-character summary without breaking Unicode code points', () => {
  const prefix = '问'.repeat(27) + '😀';
  assert.deepEqual(describeHistoryPrompt('  first\r\n\t second  '), { prompt: 'first second', summary: 'first second' });
  assert.deepEqual(describeHistoryPrompt(prefix + '剩余内容'), { prompt: prefix + '剩余内容', summary: prefix + '…' });
  assert.equal(describeHistoryPrompt(prefix).summary, prefix);
  assert.deepEqual(describeHistoryPrompt('\n\t'), { prompt: '', summary: '' });
});

test('history directory filters all terms against the full prompt case-insensitively', () => {
  const entries = [
    describeHistoryPrompt('中文 ' + '问'.repeat(30) + ' SQL GROUP BY'),
    describeHistoryPrompt('SQL indexes'),
    describeHistoryPrompt('中文 GROUP BY'),
    describeHistoryPrompt(''),
  ];
  assert.equal(filterHistoryEntries(entries, '   '), entries);
  assert.deepEqual(filterHistoryEntries(entries, '  group \t Sql  '), [entries[0]]);
  assert.deepEqual(filterHistoryEntries(entries, '中文'), [entries[0], entries[2]]);
  assert.deepEqual(filterHistoryEntries(entries, 'missing'), []);
});

test('history rail tracks the turn spanning the viewport top and selects the last turn at bottom', () => {
  const current = (offsets, atBottom = false) => findCurrentHistoryIndex(offsets.length, (index) => offsets[index], atBottom);
  assert.equal(current([]), -1);
  assert.equal(current([6, 99]), 0);
  assert.equal(current([-800, -80, 1, 100]), 2);
  assert.equal(current([-800, -80, 2, 100]), 1);
  assert.equal(current([-800, -80, 2, 100], true), 3);
});
