import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { normalizePalette, resolvePalette } = require('../focus-core.js');
const { DEFAULT_CONFIG, readConfig, updateConfigSetting, isInjectableTarget } = require('../cdp.js');

test('palette normalization preserves supported settings and falls back to Obsidian', () => {
  for (const palette of [
    'obsidian',
    'warm',
    'midnight',
    'crystal',
    'alabaster',
    'sepia',
    'sage',
    'auto',
    'claude',
    'host',
  ]) {
    assert.equal(normalizePalette(palette), palette);
  }
  for (const invalid of [undefined, null, '', 'neon-invalid', 'AUTO', ['warm'], true]) {
    assert.equal(normalizePalette(invalid), 'obsidian');
  }
  assert.equal(DEFAULT_CONFIG.palette, 'auto');
});

test('system/host preference resolves Auto to Alabaster on light and Obsidian on dark', () => {
  assert.equal(resolvePalette('auto', true), 'alabaster');
  assert.equal(resolvePalette('auto', false), 'obsidian');
  assert.equal(resolvePalette('auto'), 'obsidian');
  for (const palette of ['obsidian', 'warm', 'midnight', 'crystal', 'alabaster', 'sepia', 'sage', 'claude', 'host']) {
    assert.equal(resolvePalette(palette, false), palette);
    assert.equal(resolvePalette(palette, true), palette);
  }
});

test('the config binding persists all new choices and preserves other settings', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'agcs-palette-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const configPath = path.join(folder, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ inlineStats: false, palette: 'claude' }));
  for (const palette of ['warm', 'midnight', 'crystal', 'alabaster', 'sepia', 'sage', 'auto']) {
    assert.equal(updateConfigSetting('palette', palette, configPath), true);
    assert.equal(readConfig(configPath).palette, palette);
    assert.equal(readConfig(configPath).inlineStats, false);
  }
  assert.equal(updateConfigSetting('palette', 'neon-invalid', configPath), false);
  assert.equal(readConfig(configPath).palette, 'auto');
});

test('isInjectableTarget allows Antigravity loopback/app targets and Swarm sidecars while rejecting external web tabs', () => {
  const ws = 'ws://127.0.0.1:9222/devtools/page/1';
  assert.equal(isInjectableTarget({ type: 'page', url: 'https://127.0.0.1:51233/c/abc', webSocketDebuggerUrl: ws }), true);
  assert.equal(isInjectableTarget({ type: 'page', title: 'Antigravity', url: 'http://localhost:9999/', webSocketDebuggerUrl: ws }), true);
  assert.equal(isInjectableTarget({ type: 'page', title: 'Cocos Creator - NewProject', url: 'http://localhost:7456/', webSocketDebuggerUrl: ws }), false);
  assert.equal(isInjectableTarget({ type: 'page', url: 'vscode-file://vscode-app/index.html', webSocketDebuggerUrl: ws }), true);
  assert.equal(isInjectableTarget({ type: 'iframe', url: 'plugin://swarm--board/', webSocketDebuggerUrl: ws }), true);
  assert.equal(isInjectableTarget({ type: 'page', url: 'https://github.com/junjiemi23-ship-it/agy-claude-style-focus', webSocketDebuggerUrl: ws }), false);
  assert.equal(isInjectableTarget({ type: 'page', url: 'https://3d.hunyuan.tencent.com/login', webSocketDebuggerUrl: ws }), false);
  assert.equal(isInjectableTarget({ type: 'page', url: 'devtools://devtools/bundled/inspector.html', webSocketDebuggerUrl: ws }), false);
  assert.equal(isInjectableTarget({ type: 'page', url: 'data:text/html,hello', webSocketDebuggerUrl: ws }), false);
});
