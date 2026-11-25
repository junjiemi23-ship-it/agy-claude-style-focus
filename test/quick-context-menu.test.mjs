import test from 'node:test';
import assert from 'node:assert/strict';
import focusCore from '../focus-core.js';
import cdp from '../cdp.js';

const { normalizeContextFilePath, findContextFilePath, quoteContextSelection } = focusCore;

test('quick context menu is enabled by default and can be turned off', () => {
  assert.equal(cdp.DEFAULT_CONFIG.quickContextMenu, true);
  assert.equal(cdp.validateConfigSetting('quickContextMenu', false), true);
  assert.equal(cdp.validateConfigSetting('quickContextMenu', 'true'), false);
});

test('context paths preserve filename spelling and decode local file links', () => {
  assert.equal(normalizeContextFilePath('src/renderer/main.ts:29:8'), 'src/renderer/main.ts');
  assert.equal(normalizeContextFilePath('package.json'), 'package.json');
  assert.equal(normalizeContextFilePath('Makefile'), 'Makefile');
  assert.equal(normalizeContextFilePath('.env.local'), '.env.local');
  assert.equal(normalizeContextFilePath('/etc/hosts'), '/etc/hosts');
  assert.equal(normalizeContextFilePath(String.raw`D:\my repo\render.ts`), String.raw`D:\my repo\render.ts`);
  assert.equal(normalizeContextFilePath('file:///C:/my%20repo/%E6%96%87.js#L3'), 'C:\\my repo\\文.js');
  assert.equal(normalizeContextFilePath('file:///home/me/folder%20x/main.py'), '/home/me/folder x/main.py');
  assert.equal(normalizeContextFilePath('file://server/share/folder%20x/main.py'), '\\\\server\\share\\folder x\\main.py');
  assert.equal(normalizeContextFilePath('src/unknown extension', true), 'src/unknown extension');
});

test('unrelated text and non-file resources stay with the native context menu', () => {
  for (const value of ['hello there', 'obj.method', '//example.test/file.js', 'https://example.test/file.js', 'javascript:alert(1)',
    '12/31/2026', '/compact', 'file:///bad%ZZ', 'file:///a%0Ab', 'first line\nsecond line']) {
    assert.equal(normalizeContextFilePath(value), '', value);
  }
  assert.equal(normalizeContextFilePath('https://example.test/file.js', true), '');
});

test('plain-text paths are resolved only at the clicked text offset', () => {
  const paragraph = 'Open (src/main.ts:42), then check package.json.';
  assert.equal(findContextFilePath(paragraph, paragraph.indexOf('src') + 3), 'src/main.ts');
  assert.equal(findContextFilePath(paragraph, paragraph.indexOf('package') + 4), 'package.json');
  assert.equal(findContextFilePath(paragraph, paragraph.indexOf('then') + 1), '');
  const quoted = 'Open "D:\\my repo\\render.ts" to check it.';
  assert.equal(findContextFilePath(quoted, quoted.indexOf('repo')), 'D:\\my repo\\render.ts');
});

test('quoted selections retain indentation and blank lines across newline formats', () => {
  assert.equal(quoteContextSelection('  first\r\n\rsecond\n  third'), '>   first\n>\n> second\n>   third\n\n');
});
