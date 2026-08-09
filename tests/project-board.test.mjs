import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { link, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const testsDirectory = dirname(fileURLToPath(import.meta.url));
const workspace = resolve(testsDirectory, '..');
const generator = join(workspace, '.agents', 'skills', 'project-timeline-board', 'scripts', 'generate-project-board.mjs');
const trackedFixtureJson = join(testsDirectory, 'fixtures', 'project-board.json');

function canonicalFixture() {
  return {
    schemaVersion: 1,
    project: {
      name: 'Canonical project',
      description: 'Minimal fixture for generator contract tests.',
      language: 'zh-CN'
    },
    timeline: [
      {
        id: 'completed-history',
        title: 'Completed history',
        outcome: 'completed',
        role: 'history',
        summary: 'A completed historical node.',
        evidence: 'Canonical fixture evidence'
      },
      {
        id: 'rolled-back-history',
        title: 'Rolled back history',
        outcome: 'rolled_back',
        role: 'history',
        summary: 'A rolled back historical node.',
        evidence: 'Canonical fixture evidence',
        rolledBackTo: 'completed-history'
      },
      {
        id: 'current-version',
        title: 'Current version',
        outcome: 'completed',
        role: 'current_version',
        summary: 'The adopted current version.',
        evidence: 'Canonical fixture evidence',
        replaces: 'completed-history'
      },
      {
        id: 'in-progress-history',
        title: 'In progress history',
        outcome: 'in_progress',
        role: 'history',
        summary: 'An active development node.',
        evidence: 'Canonical fixture evidence'
      },
      {
        id: 'current-goal',
        title: 'Current goal',
        outcome: 'pending_confirmation',
        role: 'current_goal',
        summary: 'The next goal awaiting confirmation.',
        evidence: 'Canonical fixture evidence'
      }
    ],
    laterRequirements: [
      {
        title: 'Later requirement',
        source: 'current-goal',
        status: 'uncommitted'
      }
    ]
  };
}

function languageFixture(language) {
  const data = canonicalFixture();
  data.project.language = language;
  if (language === 'zh-CN') {
    data.project.name = '语言功能测试项目';
    data.project.description = '用于验证项目语言自动识别与本地化看板。';
    data.timeline.forEach((node) => {
      node.title = `节点 ${node.id}`;
      node.summary = '这是中文用户可见摘要。';
    });
    data.laterRequirements[0].title = '增加更多语言';
  }
  return data;
}

async function loadTrackedFixture() {
  return JSON.parse(await readFile(trackedFixtureJson, 'utf8'));
}

async function withTempDirectory(callback) {
  const temporaryRoot = join(workspace, '.codex');
  await mkdir(temporaryRoot, { recursive: true });
  const directory = await mkdtemp(join(temporaryRoot, 'project-board-test-'));
  try {
    return await callback(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function runGenerator(data, directory) {
  const input = join(directory, 'project-board.json');
  const output = join(directory, 'project-board.html');
  await writeFile(input, JSON.stringify(data), 'utf8');
  const result = spawnSync(process.execPath, [generator, input, output], {
    cwd: workspace,
    encoding: 'utf8'
  });
  return {
    ...result,
    input,
    output,
    html: result.status === 0 ? await readFile(output, 'utf8') : ''
  };
}

function assertHtmlIncludes(html, patterns) {
  for (const pattern of patterns) assert.match(html, pattern);
}

async function runGeneratorAtPaths(data, input, output) {
  await writeFile(input, JSON.stringify(data), 'utf8');
  return spawnSync(process.execPath, [generator, input, output], {
    cwd: workspace,
    encoding: 'utf8'
  });
}

function assertGenerationFailed(result) {
  assert.notEqual(result.status, 0, '无效数据必须以非零退出码失败');
  assert.match(result.stderr, /校验失败/);
}

test('tracked fixture 成功生成且项目名正确', async () => {
  await withTempDirectory(async (directory) => {
    const data = await loadTrackedFixture();
    const result = await runGenerator(data, directory);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /已生成/);
    assert.match(result.html, /Example project timeline/);
  });
});

test('canonical fixture 成功生成 HTML', async () => {
  await withTempDirectory(async (directory) => {
    const result = await runGenerator(canonicalFixture(), directory);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.html.startsWith('<!doctype html>'));
  });
});

test('必填字段缺失失败', async () => {
  await withTempDirectory(async (directory) => {
    const data = canonicalFixture();
    delete data.project.name;
    assertGenerationFailed(await runGenerator(data, directory));
  });
});

test('非法 outcome、role、status 失败', async () => {
  await withTempDirectory(async (directory) => {
    const invalidOutcome = canonicalFixture();
    invalidOutcome.timeline[0].outcome = 'unknown';
    assertGenerationFailed(await runGenerator(invalidOutcome, directory));

    const invalidRole = canonicalFixture();
    invalidRole.timeline[0].role = 'unknown';
    assertGenerationFailed(await runGenerator(invalidRole, directory));

    const invalidStatus = canonicalFixture();
    invalidStatus.laterRequirements[0].status = 'unknown';
    assertGenerationFailed(await runGenerator(invalidStatus, directory));
  });
});

test('明确 zh-CN 字段生成中文固定 UI，明确 en 字段生成英文固定 UI', async () => {
  await withTempDirectory(async (directory) => {
    const zh = await runGenerator(languageFixture('zh-CN'), directory);
    assert.equal(zh.status, 0, zh.stderr);
    assertHtmlIncludes(zh.html, [
      ...['开发路径', '当前状态', '后续需求', '当前版本', '当前阶段', '阶段状态', '已完成', '已回滚', '开发中', '待确认', '变化', '依据', '记录灵感', '记下一条灵感', '添加', '删除', '本地灵感'].map((label) => new RegExp(label)),
      /<html lang="zh-CN">/
    ]);

    const en = await runGenerator(languageFixture('en'), directory);
    assert.equal(en.status, 0, en.stderr);
    assertHtmlIncludes(en.html, [
      ...['Development path', 'Current status', 'Later requirements', 'Current version', 'Current phase', 'Phase status', 'Completed', 'Rolled back', 'In progress', 'Pending confirmation', 'Change', 'Evidence', 'Record an inspiration', 'Write down an inspiration', 'Add', 'Delete', 'Local inspirations'].map((label) => new RegExp(label)),
      /<html lang="en">/
    ]);
  });
});

test('无当前版本、当前阶段和后续需求时本地化空值文案', async () => {
  await withTempDirectory(async (directory) => {
    const data = languageFixture('en');
    data.timeline.forEach((node) => { node.role = 'history'; });
    data.laterRequirements = [];
    const result = await runGenerator(data, directory);
    assert.equal(result.status, 0, result.stderr);
    assertHtmlIncludes(result.html, ['Not set', 'Not started', 'None'].map((label) => new RegExp(label)));
  });
});

test('缺失 language 时从中文用户可见文本自动识别 zh-CN', async () => {
  await withTempDirectory(async (directory) => {
    const data = languageFixture('zh-CN');
    delete data.project.language;
    const result = await runGenerator(data, directory);
    assert.equal(result.status, 0, result.stderr);
    assertHtmlIncludes(result.html, [/<html lang="zh-CN">/, /开发路径/]);
  });
});

test('缺失 language 时从英文用户可见文本自动识别 en', async () => {
  await withTempDirectory(async (directory) => {
    const data = languageFixture(undefined);
    delete data.project.language;
    const result = await runGenerator(data, directory);
    assert.equal(result.status, 0, result.stderr);
    assertHtmlIncludes(result.html, [/<html lang="en">/, /Development path/]);
  });
});

test('中文自然语言包含多个英文技术名词仍识别 zh-CN，短英文产品名保持 en', async () => {
  await withTempDirectory(async (directory) => {
    const chinese = languageFixture('zh-CN');
    delete chinese.project.language;
    chinese.project.name = '项目 API';
    chinese.project.description = '这是一个 Swift JSON API 项目';
    const zhResult = await runGenerator(chinese, directory);
    assert.equal(zhResult.status, 0, zhResult.stderr);
    assertHtmlIncludes(zhResult.html, [/<html lang="zh-CN">/]);

    const english = languageFixture(undefined);
    delete english.project.language;
    english.project.name = 'App';
    english.project.description = 'API';
    const enResult = await runGenerator(english, directory);
    assert.equal(enResult.status, 0, enResult.stderr);
    assertHtmlIncludes(enResult.html, [/<html lang="en">/]);
  });
});

test('非法 language 失败', async () => {
  await withTempDirectory(async (directory) => {
    const data = languageFixture('fr');
    assertGenerationFailed(await runGenerator(data, directory));
  });
});

test('重复 timeline ID 失败', async () => {
  await withTempDirectory(async (directory) => {
    const data = canonicalFixture();
    data.timeline[1].id = data.timeline[0].id;
    assertGenerationFailed(await runGenerator(data, directory));
  });
});

test('多个 current_goal 失败', async () => {
  await withTempDirectory(async (directory) => {
    const data = canonicalFixture();
    data.timeline.push({ ...data.timeline.find((node) => node.role === 'current_goal'), id: 'second-current-goal' });
    assertGenerationFailed(await runGenerator(data, directory));
  });
});

test('多个 current_version 失败', async () => {
  await withTempDirectory(async (directory) => {
    const data = canonicalFixture();
    data.timeline.push({ ...data.timeline.find((node) => node.role === 'current_version'), id: 'second-current-version' });
    assertGenerationFailed(await runGenerator(data, directory));
  });
});

test('CLI 必须恰好接收 input 和 output 两个参数', async () => {
  const missing = spawnSync(process.execPath, [generator], { cwd: workspace, encoding: 'utf8' });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /用法/);

  const extra = spawnSync(process.execPath, [generator, 'input.json', 'output.html', 'extra'], {
    cwd: workspace,
    encoding: 'utf8'
  });
  assert.equal(extra.status, 2);
  assert.match(extra.stderr, /用法/);
});

test('输入与输出路径相同时拒绝且保留 JSON 数据源', async () => {
  await withTempDirectory(async (directory) => {
    const sharedPath = join(directory, 'project-board.json');
    const data = canonicalFixture();
    const source = JSON.stringify(data);
    await writeFile(sharedPath, source, 'utf8');
    const result = spawnSync(process.execPath, [generator, sharedPath, sharedPath], {
      cwd: workspace,
      encoding: 'utf8'
    });
    assertGenerationFailed(result);
    assert.match(result.stderr, /输入路径和输出路径必须不同/);
    assert.equal(await readFile(sharedPath, 'utf8'), source);
  });
});

test('输入与输出为同一硬链接文件时拒绝且保留 JSON 数据源', async () => {
  await withTempDirectory(async (directory) => {
    const input = join(directory, 'project-board.json');
    const output = join(directory, 'project-board.html');
    const source = JSON.stringify(canonicalFixture());
    await writeFile(input, source, 'utf8');
    await link(input, output);
    const result = spawnSync(process.execPath, [generator, input, output], {
      cwd: workspace,
      encoding: 'utf8'
    });
    assertGenerationFailed(result);
    assert.match(result.stderr, /输入路径和输出路径必须不同/);
    assert.equal(await readFile(input, 'utf8'), source);
  });
});

test('无效 replaces、rolledBackTo、laterRequirements.source 引用失败', async () => {
  await withTempDirectory(async (directory) => {
    const invalidReplaces = canonicalFixture();
    invalidReplaces.timeline[2].replaces = 'missing-node';
    assertGenerationFailed(await runGenerator(invalidReplaces, directory));

    const invalidRollback = canonicalFixture();
    invalidRollback.timeline[1].rolledBackTo = 'missing-node';
    assertGenerationFailed(await runGenerator(invalidRollback, directory));

    const invalidSource = canonicalFixture();
    invalidSource.laterRequirements[0].source = 'missing-node';
    assertGenerationFailed(await runGenerator(invalidSource, directory));
  });
});

test('用户文本正确 HTML 转义，原始 script 标签不得出现', async () => {
  await withTempDirectory(async (directory) => {
    const data = canonicalFixture();
    data.project.name = '<script>alert("x")</script> & "demo"';
    data.timeline[0].summary = '<script>bad()</script> & <b>unsafe</b>';
    data.laterRequirements[0].title = '<img src=x onerror=alert(1)>';
    const result = await runGenerator(data, directory);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.html, /<script>alert/i);
    assert.doesNotMatch(result.html, /<img/i);
    assert.match(result.html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
    assert.match(result.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  });
});

test('同一输入两次生成内容完全一致', async () => {
  await withTempDirectory(async (directory) => {
    const data = canonicalFixture();
    const first = await runGenerator(data, directory);
    const firstHtml = first.html;
    const second = await runGenerator(data, directory);
    assert.equal(first.status, 0, first.stderr);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(second.html, firstHtml);
  });
});

test('HTML 结构包含四种状态、右侧推导状态、后续需求和原生 details', async () => {
  await withTempDirectory(async (directory) => {
    const result = await runGenerator(canonicalFixture(), directory);
    assert.equal(result.status, 0, result.stderr);
    assertHtmlIncludes(result.html, [
      /已完成/, /已回滚/, /开发中/, /待确认/, /<aside class="side">/,
      /<section class="side-section" aria-labelledby="state-heading">/,
      /<dt>当前版本<\/dt><dd>Current version<\/dd>/,
      /<dt>当前阶段<\/dt><dd>Current goal<\/dd>/,
      /<dt>阶段状态<\/dt><dd>待确认<\/dd>/,
      /Current goal<\/span><span class="disclosure-label disclosure-closed"[^>]*>展开<\/span><span class="disclosure-label disclosure-open"[^>]*>收起<\/span><span class="status">待确认<\/span>/,
      /<section class="side-section" aria-labelledby="later-heading">/, /Later requirement/,
      /<details>/, /<summary aria-label="展开或收起详情">/
    ]);
    assert.equal((result.html.match(/<article class="event /g) || []).length, 5);
    assert.equal((result.html.match(/<summary aria-label="展开或收起详情">/g) || []).length, 5);
    assert.match(result.html, /\.page \{ max-width:1120px; margin:0 auto; padding:86px 42px 92px; \}/);
    assert.match(result.html, /\.timeline::before \{ content:""; position:absolute; left:10px; top:11px; bottom:13px; width:1px; background:var\(--line\); \}/);
    const paddingLeft = Number(result.html.match(/\.timeline \{[^}]*padding-left:(\d+)px;/)[1]);
    const line = result.html.match(/\.timeline::before \{[^}]*left:(\d+)px;[^}]*width:(\d+)px;/);
    const dot = result.html.match(/\.dot \{[^}]*left:([\-\d]+)px;[^}]*width:(\d+)px;/);
    assert.equal(Number(line[1]) + Number(line[2]) / 2, paddingLeft + Number(dot[1]) + Number(dot[2]) / 2, '连接线中心必须与圆点中心对齐');
    assertHtmlIncludes(result.html, [
      /details summary \{ display:block; margin:0; padding:0;/,
      /\.event-row \{ position:relative; display:flex; align-items:baseline; min-height:24px;/,
      /\.event-head \{ display:flex; align-items:baseline; flex-wrap:wrap; gap:0; min-height:19px; \}/,
      /\.status \{ margin-left:8px; color:var\(--muted\); font-size:9px; \}/,
      /\.disclosure-label \{ flex:none; margin-left:7px; color:#a4a9ae; font-size:9px;/,
      /\.event-row:hover \.disclosure-label, details summary:focus-visible \.disclosure-label \{ color:#68717b; \}/,
      /details\[open\] \.disclosure-closed \{ display:none; \}/,
      /details\[open\] \.disclosure-open \{ display:inline-block; \}/
    ]);
    assert.equal((result.html.match(/class="disclosure-label disclosure-closed"/g) || []).length, 5, '有详情节点应各有关闭态展开文案');
    assert.equal((result.html.match(/class="disclosure-label disclosure-open"/g) || []).length, 5, '有详情节点应各有打开态收起文案');
    assert.match(result.html, /<span class="event-title">Completed history<\/span><span class="disclosure-label disclosure-closed"[^>]*>展开<\/span><span class="disclosure-label disclosure-open"[^>]*>收起<\/span><span class="status"/);
    assert.doesNotMatch(result.html, /disclosure-anchor|disclosure-marker|chevron|summary-hint|\.toggle::before|>详情<\/span>/);
    assertHtmlIncludes(result.html, [
      /\.side dl div \{ display:block; margin:0 0 22px; \}/,
      /主线：要完成什么；后续：尚未承诺的想法。/
    ]);
    assert.equal((result.html.match(/<meta name="viewport"/g) || []).length, 1, 'viewport meta 只能出现一次');
  });
});

test('回滚状态共用 --red，状态标记和键盘焦点规则存在', async () => {
  await withTempDirectory(async (directory) => {
    const result = await runGenerator(canonicalFixture(), directory);
    assert.equal(result.status, 0, result.stderr);
    assertHtmlIncludes(result.html, [
      /\.rollback \.dot \{ border:2px solid var\(--red\);/,
      /\.rollback \.status \{ color:var\(--red\); \}/,
      /\.current \.dot \{ border:2px solid var\(--blue\); background:var\(--blue\);/,
      /\.goal \.dot \{ border:2px solid var\(--green\);/,
      /\.current \.event-title \{ color:#315aab; font-weight:650; \}/,
      /\.goal \.event-title \{ color:#47795a; font-weight:650; \}/,
      /details summary:focus-visible \{ outline:1px solid #68717b;/,
      /\.inspiration-form button \{ border:1px solid #68717b;/,
      /@media \(max-width:760px\)/
    ]);
  });
});

test('无详情节点不生成展开/收起文案控件', async () => {
  await withTempDirectory(async (directory) => {
    const data = canonicalFixture();
    delete data.timeline[0].summary;
    delete data.timeline[0].evidence;
    const result = await runGenerator(data, directory);
    assert.equal(result.status, 0, result.stderr);
    assert.equal((result.html.match(/class="disclosure-label disclosure-closed"/g) || []).length, 4);
    const firstEvent = result.html.match(/<article class="event done">([\s\S]*?)<\/article>/)[1];
    assertHtmlIncludes(firstEvent, [/<span class="event-row">/]);
    assert.doesNotMatch(firstEvent, /disclosure-label disclosure-(?:closed|open)/);
  });
});

test('灵感输入 Demo 包含输入控件、Enter/按钮契约、pathname 隔离持久化和删除', async () => {
  await withTempDirectory(async (directory) => {
    const result = await runGenerator(canonicalFixture(), directory);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.html, /<form class="inspiration-form" aria-label="记录灵感">/);
    assert.match(result.html, /id="inspiration-input" class="inspiration-input" type="text"/);
    assert.match(result.html, /<button type="submit">添加<\/button>/);
    assert.match(result.html, /form\.addEventListener\('submit'/);
    assert.match(result.html, /function addInspiration\(\)/);
    assert.match(result.html, /addInspiration\(\);/g);
    assert.match(result.html, /input\.addEventListener\('keydown'/);
    assert.match(result.html, /if \(event\.key !== 'Enter'\) return/);
    assert.match(result.html, /event\.preventDefault\(\)/);
    assert.match(result.html, /const value = input\.value\.trim\(\)/);
    assert.match(result.html, /if \(!value\) return/);
    assert.match(result.html, /'project-timeline-board:inspirations:' \+ window\.location\.pathname/);
    assert.match(result.html, /window\.localStorage\.getItem\(storageKey\)/);
    assert.match(result.html, /window\.localStorage\.setItem\(storageKey, JSON\.stringify\(inspirations\)\)/);
    assert.match(result.html, /remove\.addEventListener\('click'/);
    assert.match(result.html, /inspirations\.splice\(index, 1\)/);
    assert.match(result.html, /text\.textContent = value/);
    assert.match(result.html, /remove\.textContent = '删除'/);
    assert.match(result.html, /\.sr-only \{ position:absolute; width:1px; height:1px;/);
    assert.doesNotMatch(result.html, /\.innerHTML\b/);
    assert.doesNotMatch(result.html, /fetch\s*\(/);
    assert.doesNotMatch(result.html, /project-board\.json.*setItem/s);
  });
});

test('项目外输入路径被拒绝', async () => {
  await withTempDirectory(async (directory) => {
    const external = join(tmpdir(), `project-board-input-${Date.now()}.json`);
    try {
      const result = await runGeneratorAtPaths(canonicalFixture(), external, join(directory, 'output.html'));
      assertGenerationFailed(result);
      assert.match(result.stderr, /输入路径必须位于项目根目录内/);
    } finally {
      await rm(external, { force: true });
    }
  });
});

test('项目外输出路径被拒绝', async () => {
  await withTempDirectory(async (directory) => {
    const input = join(directory, 'input.json');
    const external = join(tmpdir(), `project-board-output-${Date.now()}.html`);
    const result = await runGeneratorAtPaths(canonicalFixture(), input, external);
    assertGenerationFailed(result);
    assert.match(result.stderr, /输出路径必须位于项目根目录内/);
    await rm(external, { force: true });
  });
});

test('项目内 symlink 指向外部时被拒绝', async () => {
  await withTempDirectory(async (directory) => {
    const externalDirectory = await mkdtemp(join(tmpdir(), 'project-board-link-'));
    try {
      const externalInput = join(externalDirectory, 'input.json');
      const linkedInput = join(directory, 'linked-input.json');
      await writeFile(externalInput, JSON.stringify(canonicalFixture()), 'utf8');
      await symlink(externalInput, linkedInput);
      const result = spawnSync(process.execPath, [generator, linkedInput, join(directory, 'output.html')], {
        cwd: workspace,
        encoding: 'utf8'
      });
      assertGenerationFailed(result);
      assert.match(result.stderr, /输入路径必须位于项目根目录内/);
    } finally {
      await rm(externalDirectory, { recursive: true, force: true });
    }
  });
});

test('项目内已有输出 symlink 指向外部时被拒绝', async () => {
  await withTempDirectory(async (directory) => {
    const externalDirectory = await mkdtemp(join(tmpdir(), 'project-board-output-link-'));
    try {
      const externalOutput = join(externalDirectory, 'output.html');
      const linkedOutput = join(directory, 'output.html');
      await writeFile(externalOutput, 'sentinel', 'utf8');
      await symlink(externalOutput, linkedOutput);
      const result = await runGeneratorAtPaths(canonicalFixture(), join(directory, 'input.json'), linkedOutput);
      assertGenerationFailed(result);
      assert.match(result.stderr, /输出路径必须位于项目根目录内/);
      assert.equal(await readFile(externalOutput, 'utf8'), 'sentinel');
    } finally {
      await rm(externalDirectory, { recursive: true, force: true });
    }
  });
});

test('项目内输出目录 symlink 指向外部时被拒绝', async () => {
  await withTempDirectory(async (directory) => {
    const externalDirectory = await mkdtemp(join(tmpdir(), 'project-board-output-dir-link-'));
    try {
      const linkedDirectory = join(directory, 'linked-output');
      await symlink(externalDirectory, linkedDirectory);
      const result = await runGeneratorAtPaths(
        canonicalFixture(),
        join(directory, 'input.json'),
        join(linkedDirectory, 'output.html')
      );
      assertGenerationFailed(result);
      assert.match(result.stderr, /输出路径必须位于项目根目录内/);
    } finally {
      await rm(externalDirectory, { recursive: true, force: true });
    }
  });
});
