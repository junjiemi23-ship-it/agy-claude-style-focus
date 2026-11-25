import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { normalizePalette, resolvePalette } = require('../focus-core.js');
const { DEFAULT_CONFIG, readConfig, updateConfigSetting } = require('../cdp.js');

test('palette normalization preserves supported settings and falls back to Obsidian', () => {
  for (const palette of ['obsidian', 'warm', 'crystal', 'alabaster', 'auto', 'claude', 'host']) {
    assert.equal(normalizePalette(palette), palette);
  }
  for (const invalid of [undefined, null, '', 'sepia', 'AUTO', ['warm'], true]) {
    assert.equal(normalizePalette(invalid), 'obsidian');
  }
  assert.equal(DEFAULT_CONFIG.palette, 'obsidian');
});

test('system preference resolves Auto only', () => {
  assert.equal(resolvePalette('auto', true), 'alabaster');
  assert.equal(resolvePalette('auto', false), 'obsidian');
  assert.equal(resolvePalette('auto'), 'obsidian');
  for (const palette of ['obsidian', 'warm', 'crystal', 'alabaster', 'claude', 'host']) {
    assert.equal(resolvePalette(palette, false), palette);
    assert.equal(resolvePalette(palette, true), palette);
  }
});

test('the config binding persists all new choices and preserves other settings', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'agcs-palette-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const configPath = path.join(folder, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ inlineStats: false, palette: 'claude' }));
  for (const palette of ['warm', 'crystal', 'alabaster', 'auto']) {
    assert.equal(updateConfigSetting('palette', palette, configPath), true);
    assert.equal(readConfig(configPath).palette, palette);
    assert.equal(readConfig(configPath).inlineStats, false);
  }
  assert.equal(updateConfigSetting('palette', 'sepia', configPath), false);
  assert.equal(readConfig(configPath).palette, 'auto');
});
