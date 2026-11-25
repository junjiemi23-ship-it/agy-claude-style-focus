import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  extractFollowUpSuggestion,
  sanitizeHistoryPromptEntry,
  matchHistoryPrefixGhost,
  splitNextGhostWord,
} = require('../focus-core.js');

test('explicit follow-up copy wins over later recommended options and action questions', () => {
  const blocks = [
    '⏱️ **2 分钟内能做的下一步：** 我想先核对测试结果。',
    '1. **直接安装（推荐）**：使用现有安装包。',
    '要不要我开始安装？',
  ];
  assert.equal(extractFollowUpSuggestion(blocks, 'zh-CN'), '我想先核对测试结果。');
  assert.equal(
    extractFollowUpSuggestion([...blocks, '检查流程已就绪。'], 'zh-CN'),
    '按推荐方案执行：直接安装',
  );
  assert.equal(
    extractFollowUpSuggestion(['下一步：请检查摘要。', '建议追问：可以展开验收步骤吗？'], 'zh-CN'),
    '可以展开验收步骤吗？',
  );
});

test('explicit instructions extract user copy from inline code and quotes', () => {
  const cases = [
    ['下一条建议：如果你同意，可以直接回复 `开始`，我会处理。', '开始'],
    ['下一步：直接发送「先保存备份，再进行修改」。', '先保存备份，再进行修改'],
    ['建議追問：直接輸入『請展示核對結果』。', '請展示核對結果'],
    ['💡 Suggested next message: Reply with “Check the local files first.”', 'Check the local files first.'],
    ['Suggested follow-up: **Please check the local files first.**', 'Please check the local files first.'],
    ['Next action completed.\nSuggested follow-up: I would like a summary.', 'I would like a summary.'],
  ];
  for (const [input, expected] of cases) assert.equal(extractFollowUpSuggestion([input]), expected, input);
});

test('quoted one-line slash commands can be drafted without admitting ordinary slash paths', () => {
  assert.equal(extractFollowUpSuggestion(['下一步建议：直接输入 `/compact`']), '/compact');
  assert.equal(extractFollowUpSuggestion(['Suggested follow-up: “/review changes”']), '/review changes');
  assert.equal(extractFollowUpSuggestion(['下一步：/compact']), '');
  assert.equal(extractFollowUpSuggestion(['下一步：直接输入 `/tmp/file.txt`']), '');
  assert.equal(extractFollowUpSuggestion(['下一步：直接输入 `/compact\n另一行文字`']), '');
  assert.equal(extractFollowUpSuggestion(['下一步：直接回复「 」']), '');
});

test('a marked recommendation heading produces a draft ahead of a binary fallback', () => {
  assert.equal(
    extractFollowUpSuggestion(['- 离线核对（推荐）\n- 直接安装', '是否继续？'], 'zh-CN'),
    '按推荐方案执行：离线核对',
  );
  assert.equal(
    extractFollowUpSuggestion(['方案甲（推薦）'], 'zh-TW'),
    '按推薦方案執行：方案甲',
  );
  assert.equal(
    extractFollowUpSuggestion(['1. **Local verification (Recommended)**: Keep the current installation.'], 'en'),
    "I'll go with the recommended option: Local verification",
  );
  const copy = extractFollowUpSuggestion([`1. 本地${'檔'.repeat(100)}（推荐）`], 'zh-CN');
  assert.equal(Array.from(copy).length, 80);
  assert.match(copy, /^按推荐方案执行：本地檔+…$/u);
});

test('ordinary prose and reply examples do not create a recommendation', () => {
  for (const input of [
    '下一步：系统会自动执行。',
    '下一步：好处很多。',
    '下一步：我可以帮你检查。',
    '上文提到了下一步：请继续。',
    '这个做法（推荐）可以节省时间。',
    '我建议先核对（推荐）：该方法风险较低。',
    'This has been validated (Recommended)',
    'I recommend checking first (Recommended): This is explanatory prose.',
    '> 下一步：请继续。',
  ]) assert.equal(extractFollowUpSuggestion([input]), '', input);
});

test('binary action fallback reads only the final sentence and uses the language of the question', () => {
  for (const input of [
    '摘要已完成。要不要我生成安装包？',
    '是否继续?',
    '需要我帮你核对当前状态吗？',
    '确认后我执行，可以吗？',
    '要不要现在运行检查？',
    '可以开始部署了吗？',
    '要不要我就这么做？',
  ]) assert.equal(extractFollowUpSuggestion([input], 'zh-CN'), '好，请按此继续执行', input);
  assert.equal(extractFollowUpSuggestion(['是否繼續？'], 'zh-TW'), '好，請按此繼續執行');
  for (const input of [
    'The checks passed. Shall I rerun them?',
    'Would you like me to install the package？',
    'Should I proceed?',
  ]) assert.equal(extractFollowUpSuggestion([input], 'en'), 'Yes, please go ahead', input);
  assert.equal(extractFollowUpSuggestion(['Shall I run the checks?', 'The install is ready.'], 'en'), '');
  assert.equal(extractFollowUpSuggestion(['Shall I run the checks? The install is ready.'], 'en'), '');
  assert.equal(extractFollowUpSuggestion([]), '');
});

test('open, either-or, and unrelated questions never produce an automatic confirmation', () => {
  for (const input of [
    '需要我帮你检查哪个文件？',
    '要不要我先说说怎么选择？',
    '要不要我先核对还是直接安装？',
    '要不要我选 A/B？',
    '要不要我解释为什么？',
    '你怎么看？',
    '你已经准备好了吗？',
    'Shall I proceed with A or B?',
    'Would you like me to use either A or B?',
    'Would you like me to work on A / B?',
    'Shall I check which files need work?',
    'Would you like me to explain how it works?',
    'Should I continue with what I had started?',
    'What should I do first?',
    'Are the checks finished?',
  ]) assert.equal(extractFollowUpSuggestion([input]), '', input);
});

test('dedicated follow-up labels accept natural conversational phrasing while still blocking system prose', () => {
  assert.equal(
    extractFollowUpSuggestion(['下一步建议：另一个窗口已经停了，用方案 A 先热更新看看效果。'], 'zh-CN'),
    '另一个窗口已经停了，用方案 A 先热更新看看效果。',
  );
  assert.equal(
    extractFollowUpSuggestion(['下一步建议：那就按这个方案直接发版吧。'], 'zh-CN'),
    '那就按这个方案直接发版吧。',
  );
  assert.equal(
    extractFollowUpSuggestion(['建议追问：这个模块在断网时是怎么降级的？'], 'zh-CN'),
    '这个模块在断网时是怎么降级的？',
  );
  assert.equal(
    extractFollowUpSuggestion(['下一步建议：系统会自动在后台完成同步。'], 'zh-CN'),
    '',
  );
  assert.equal(
    extractFollowUpSuggestion(['Suggested next message: You can run npm test anytime.'], 'en'),
    '',
  );
});

test('broad natural action questions work out-of-the-box for users without custom system rules', () => {
  for (const input of [
    '补丁已写好。需要顺便把测试也跑一遍吗？',
    '所有检查都绿了。现在就开始打包发布吗？',
    '我已经改好了，你看这样可以吗？',
    '要一起提交并推送到远端吗？',
  ]) assert.equal(extractFollowUpSuggestion([input], 'zh-CN'), '好，请按此继续执行', input);

  for (const input of [
    'All unit tests pass. Do you want me to commit and push this?',
    'Patch is ready. Want me to apply it to the live config?',
    'Everything looks clean. Ready to ship v2.4.0?',
    'Would you like to proceed with the deployment?',
  ]) assert.equal(extractFollowUpSuggestion([input], 'en'), 'Yes, please go ahead', input);
});

test('zsh-style local history prefix ghost ranks recency + frequency, folds case/fullwidth, and filters secrets', () => {
  assert.equal(sanitizeHistoryPromptEntry('sk-' + 'proj-1234567890abcdefghijklmno'), '');
  assert.equal(sanitizeHistoryPromptEntry('ghp_' + '1234567890abcdefghijklmnopqrstuvwx'), '');
  assert.equal(sanitizeHistoryPromptEntry('line 1\nline 2'), '');
  assert.equal(sanitizeHistoryPromptEntry('继续按这个方案执行'), '继续按这个方案执行');

  const history = [
    '帮我检查一下单测为什么报错',
    '继续按这个方案执行',
    'git push origin main',
    '继续按这个方案执行',
    '继续把文档也更新一下',
    '继续按这个方案执行',
  ];
  // Repeated frequent phrase wins and returns exact remaining suffix
  assert.deepEqual(matchHistoryPrefixGhost('继续', history), {
    fullText: '继续按这个方案执行',
    suffix: '按这个方案执行',
  });
  // Case-insensitive & fullwidth punctuation folding
  assert.deepEqual(matchHistoryPrefixGhost('GIT P', history), {
    fullText: 'git push origin main',
    suffix: 'ush origin main',
  });
  assert.deepEqual(matchHistoryPrefixGhost('好,', ['好，请按此继续执行']), {
    fullText: '好，请按此继续执行',
    suffix: '请按此继续执行',
  });
  // Exact full match or multiline/empty returns null
  assert.equal(matchHistoryPrefixGhost('git push origin main', history), null);
  assert.equal(matchHistoryPrefixGhost('   ', history), null);
  assert.equal(matchHistoryPrefixGhost('继续\n下一行', history), null);

  // Word-by-word ArrowRight chunking for CJK and English
  assert.equal(splitNextGhostWord('ush origin main'), 'ush ');
  assert.equal(splitNextGhostWord('按这个方案执行'), '按这个');
});
