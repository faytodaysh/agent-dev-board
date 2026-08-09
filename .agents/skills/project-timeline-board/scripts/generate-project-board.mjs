import { readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const workspace = resolve(here, '../../../..');
if (process.argv.length !== 4) {
  console.error('用法：node generate-project-board.mjs <input.json> <output.html>');
  process.exit(2);
}
const inputArgument = process.argv[2];
const outputArgument = process.argv[3];

const OUTCOMES = new Set(['in_progress', 'completed', 'rolled_back', 'pending_confirmation']);
const ROLES = new Set(['history', 'current_version', 'current_goal']);
const REQUIREMENT_STATUSES = new Set(['uncommitted', 'planned', 'cancelled']);
const LANGUAGES = new Set(['zh-CN', 'en']);

function fail(message) {
  throw new Error(`project-board.json 校验失败：${message}`);
}

function isInside(root, candidate) {
  const relativePath = relative(root, candidate);
  return relativePath !== '' && relativePath !== '..' && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath);
}

async function confinedPath(argument, label, root) {
  const requested = resolve(argument);
  let canonical;
  try {
    canonical = await realpath(requested);
  } catch (error) {
    if (label !== '输出路径' || error?.code !== 'ENOENT') fail(`${label}无法解析：${requested}`);
    try {
      canonical = resolve(await realpath(dirname(requested)), requested.split(sep).at(-1));
    } catch {
      fail(`${label}父目录无法解析：${dirname(requested)}`);
    }
  }
  if (!isInside(root, canonical)) fail(`${label}必须位于项目根目录内：${requested}`);
  return canonical;
}

async function sameFile(first, second) {
  if (first === second) return true;
  try {
    const [firstStat, secondStat] = await Promise.all([stat(first), stat(second)]);
    return firstStat.dev === secondStat.dev && firstStat.ino === secondStat.ino;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

function requiredString(value, path) {
  if (typeof value !== 'string' || value.trim() === '') fail(`${path} 必须是非空字符串`);
  return value;
}

function visibleText(data) {
  const values = [data.project.name, data.project.description];
  for (const node of data.timeline) values.push(node.title, node.summary);
  for (const requirement of data.laterRequirements) values.push(requirement.title);
  return values.filter((value) => typeof value === 'string').join(' ');
}

function detectLanguage(data) {
  const text = visibleText(data);
  const han = (text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g) || []).length;
  const latinWords = (text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) || []).length;
  return han >= Math.max(2, latinWords) ? 'zh-CN' : 'en';
}

function languageFor(data) {
  if (data.project.language !== undefined && !LANGUAGES.has(data.project.language)) {
    fail('project.language 必须为 zh-CN 或 en');
  }
  return data.project.language ?? detectLanguage(data);
}

function optionalString(value, path) {
  if (value !== undefined && (typeof value !== 'string' || value.trim() === '')) {
    fail(`${path} 必须是非空字符串`);
  }
}

function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail('根节点必须是对象');
  if (data.schemaVersion !== 1) fail('schemaVersion 必须为 1');
  if (!data.project || typeof data.project !== 'object' || Array.isArray(data.project)) fail('project 必须是对象');
  requiredString(data.project.name, 'project.name');
  requiredString(data.project.description, 'project.description');
  if (data.project.language !== undefined && !LANGUAGES.has(data.project.language)) fail('project.language 必须为 zh-CN 或 en');
  if (!Array.isArray(data.timeline) || data.timeline.length === 0) fail('timeline 必须是非空数组');
  if (!Array.isArray(data.laterRequirements)) fail('laterRequirements 必须是数组');

  const ids = new Set();
  let currentVersions = 0;
  let currentGoals = 0;
  for (const [index, node] of data.timeline.entries()) {
    const path = `timeline[${index}]`;
    if (!node || typeof node !== 'object' || Array.isArray(node)) fail(`${path} 必须是对象`);
    const id = requiredString(node.id, `${path}.id`);
    if (ids.has(id)) fail(`${path}.id 重复：${id}`);
    ids.add(id);
    requiredString(node.title, `${path}.title`);
    if (!OUTCOMES.has(node.outcome)) fail(`${path}.outcome 必须为 in_progress、completed、rolled_back 或 pending_confirmation`);
    if (!ROLES.has(node.role)) fail(`${path}.role 必须为 history、current_version 或 current_goal`);
    if (node.role === 'current_version') currentVersions += 1;
    if (node.role === 'current_goal') currentGoals += 1;
    for (const field of ['summary', 'date', 'evidence', 'replaces', 'rolledBackTo']) optionalString(node[field], `${path}.${field}`);
    if (node.replaces !== undefined && !ids.has(node.replaces)) fail(`${path}.replaces 必须引用前面已有节点`);
    if (node.rolledBackTo !== undefined && !ids.has(node.rolledBackTo)) fail(`${path}.rolledBackTo 必须引用前面已有节点`);
  }
  if (currentVersions > 1) fail('timeline 最多只能有一个 role 为 current_version 的节点');
  if (currentGoals > 1) fail('timeline 最多只能有一个 role 为 current_goal 的节点');

  for (const [index, requirement] of data.laterRequirements.entries()) {
    const path = `laterRequirements[${index}]`;
    if (!requirement || typeof requirement !== 'object' || Array.isArray(requirement)) fail(`${path} 必须是对象`);
    requiredString(requirement.title, `${path}.title`);
    requiredString(requirement.source, `${path}.source`);
    if (!REQUIREMENT_STATUSES.has(requirement.status)) fail(`${path}.status 无效`);
    if (!ids.has(requirement.source)) fail(`${path}.source 必须引用 timeline 节点`);
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function labelsFor(language) {
  return language === 'en'
    ? { path: 'Development path', state: 'Current status', later: 'Later requirements', version: 'Current version', phase: 'Current phase', phaseStatus: 'Phase status', unset: 'Not set', notStarted: 'Not started', none: 'None', summary: 'Main line: what to complete; later: ideas not yet committed.', inspirationAria: 'Record an inspiration', inspirationLabel: 'Enter an inspiration', placeholder: 'Write down an inspiration', add: 'Add', local: 'Local inspirations', delete: 'Delete', status: { rolled_back: 'Rolled back', in_progress: 'In progress', pending_confirmation: 'Pending confirmation', current_version: 'Current version', current_goal: 'Current goal', completed: 'Completed' }, details: { summary: 'Change', date: 'Time', evidence: 'Evidence', replaces: 'Replaces', rolledBackTo: 'Rolled back to', toggle: 'Expand or collapse details', closed: 'Expand', open: 'Collapse' } }
    : { path: '开发路径', state: '当前状态', later: '后续需求', version: '当前版本', phase: '当前阶段', phaseStatus: '阶段状态', unset: '未设定', notStarted: '未开始', none: '暂无', summary: '主线：要完成什么；后续：尚未承诺的想法。', inspirationAria: '记录灵感', inspirationLabel: '输入灵感', placeholder: '记下一条灵感', add: '添加', local: '本地灵感', delete: '删除', status: { rolled_back: '已回滚', in_progress: '开发中', pending_confirmation: '待确认', current_version: '当前版本', current_goal: '当前目标', completed: '已完成' }, details: { summary: '变化', date: '时间', evidence: '依据', replaces: '替代', rolledBackTo: '回滚至', toggle: '展开或收起详情', closed: '展开', open: '收起' } };
}

function statusLabel(node, labels) {
  const key = node.outcome === 'completed' && node.role !== 'history' ? node.role : node.outcome;
  return labels.status[key];
}

function eventClass(node) {
  if (node.role === 'current_version') return 'current';
  if (node.role === 'current_goal') return 'goal';
  if (node.outcome === 'rolled_back') return 'rollback';
  return 'done';
}

function icon(node) {
  if (node.outcome === 'rolled_back') return '↩';
  return '';
}

function eventMarkup(node, labels) {
  const detailLabels = labels.details;
  const details = [];
  if (node.summary) details.push(`<p><span>${detailLabels.summary}</span>${escapeHtml(node.summary)}</p>`);
  if (node.date) details.push(`<p><span>${detailLabels.date}</span>${escapeHtml(node.date)}</p>`);
  if (node.evidence) details.push(`<p><span>${detailLabels.evidence}</span>${escapeHtml(node.evidence)}</p>`);
  if (node.replaces) details.push(`<p><span>${detailLabels.replaces}</span>${escapeHtml(node.replaces)}</p>`);
  if (node.rolledBackTo) details.push(`<p><span>${detailLabels.rolledBackTo}</span>${escapeHtml(node.rolledBackTo)}</p>`);
  const disclosure = details.length ? `<span class="disclosure-label disclosure-closed" aria-hidden="true">${detailLabels.closed}</span><span class="disclosure-label disclosure-open" aria-hidden="true">${detailLabels.open}</span>` : '';
  const row = `<span class="event-row"><span class="dot" aria-hidden="true">${icon(node)}</span><span class="event-copy"><span class="event-head"><span class="event-title">${escapeHtml(node.title)}</span>${disclosure}<span class="status">${escapeHtml(statusLabel(node, labels))}</span></span></span></span>`;
  return details.length ? `<details><summary aria-label="${detailLabels.toggle}">${row}</summary><div class="details-body">${details.join('')}</div></details>` : row;
}

function render(data) {
  const language = languageFor(data);
  const ui = labelsFor(language);
  const currentVersion = data.timeline.find((node) => node.role === 'current_version');
  const currentGoal = data.timeline.find((node) => node.role === 'current_goal');
  const currentStatus = `<dl>
          <div><dt>${ui.version}</dt><dd>${escapeHtml(currentVersion?.title ?? ui.unset)}</dd></div>
          <div><dt>${ui.phase}</dt><dd>${escapeHtml(currentGoal?.title ?? ui.unset)}</dd></div>
          <div><dt>${ui.phaseStatus}</dt><dd>${escapeHtml(currentGoal ? statusLabel(currentGoal, ui) : ui.notStarted)}</dd></div>
        </dl>`;
  const timeline = data.timeline.map((node) => `
          <article class="event ${eventClass(node)}">${eventMarkup(node, ui)}</article>`).join('');
  const requirements = data.laterRequirements.map((item) => `<li>${escapeHtml(item.title)}</li>`).join('');
  return `<!doctype html>
<html lang="${language}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(data.project.name)}</title>
  <style>
    :root { color-scheme: light; --ink:#30343b; --muted:#8a9098; --line:#dfe2e5; --blue:#2f6ee5; --green:#43a66d; --red:#d85b5b; }
    * { box-sizing:border-box; }
    body { margin:0; background:#fff; color:var(--ink); font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; overflow-x:hidden; }
    .page { max-width:1120px; margin:0 auto; padding:86px 42px 92px; }
    .identity { display:flex; align-items:baseline; gap:8px; }
    h1 { margin:0 0 9px; font-size:21px; font-weight:560; letter-spacing:-.02em; color:#363a40; }
    .summary { max-width:560px; margin:0 0 58px; color:var(--muted); font-size:11px; }
    .layout { display:grid; grid-template-columns:minmax(0, 1fr) 224px; gap:72px; }
    h2 { margin:0 0 20px; font-size:10px; font-weight:650; color:var(--muted); letter-spacing:.04em; }
    .timeline { position:relative; padding-left:26px; }
    .timeline::before { content:""; position:absolute; left:10px; top:11px; bottom:13px; width:1px; background:var(--line); }
    .event { position:relative; padding:0 0 34px; }
    .event:last-child { padding-bottom:0; }
    .event-row { position:relative; display:flex; align-items:baseline; min-height:24px; cursor:pointer; list-style:none; }
    .dot { position:absolute; left:-25px; top:2px; display:grid; place-items:center; width:19px; height:19px; border:1px solid #9aa0a7; border-radius:50%; background:#fff; color:#9aa0a7; font-size:11px; font-weight:650; line-height:1; }
    .current .dot { border:2px solid var(--blue); background:var(--blue); color:#fff; }
    .rollback .dot { border:2px solid var(--red); color:var(--red); font-size:12px; }
    .rollback .status { color:var(--red); }
    .goal .dot { border:2px solid var(--green); color:var(--green); }
    .event-head { display:flex; align-items:baseline; flex-wrap:wrap; gap:0; min-height:19px; }
    .event-title { color:#454a51; font-size:12px; font-weight:560; }
    .status { margin-left:8px; color:var(--muted); font-size:9px; }
    details { color:#69717b; font-size:10px; }
    details summary { display:block; margin:0; padding:0; color:#9aa0a7; list-style:none; }
    details summary::-webkit-details-marker { display:none; }
    details summary:focus-visible { outline:1px solid #68717b; outline-offset:3px; }
    .disclosure-label { flex:none; margin-left:7px; color:#a4a9ae; font-size:9px; line-height:1; transition:color .12s ease; }
    .disclosure-open { display:none; }
    .event-row:hover .disclosure-label, details summary:focus-visible .disclosure-label { color:#68717b; }
    details[open] .disclosure-closed { display:none; }
    details[open] .disclosure-open { display:inline-block; }
    .current .event-title { color:#315aab; font-weight:650; }
    .current .status { color:var(--blue); }
    .goal .event-title { color:#47795a; font-weight:650; }
    .goal .status { color:var(--green); }
    .event-copy { min-width:0; flex:1; }
    .details-body { margin-top:6px; border-left:1px solid var(--line); padding-left:10px; overflow-wrap:anywhere; }
    .details-body p { margin:3px 0; }
    .details-body span { display:inline-block; width:34px; color:#9aa0a7; }
    .side { border-left:1px solid var(--line); padding-left:24px; }
    .side-section { margin-bottom:38px; }
    .side dl { margin:0; }
    .side dl div { display:block; margin:0 0 22px; }
    .side dt { color:var(--muted); font-size:9px; }
    .side dd { margin:5px 0 0; color:#596069; font-size:12px; line-height:1.45; overflow-wrap:anywhere; }
    .side p { display:flex; justify-content:space-between; gap:10px; margin:0 0 9px; color:#596069; font-size:11px; }
    .side p span { color:var(--muted); font-size:9px; white-space:nowrap; }
    .bullet-list { margin:0; padding-left:14px; color:#596069; font-size:11px; }
    .bullet-list li { margin:0 0 8px; padding-left:1px; }
    .inspiration-form { display:flex; gap:6px; margin-top:18px; }
    .sr-only { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0, 0, 0, 0); white-space:nowrap; border:0; }
    .inspiration-input { min-width:0; flex:1; border:1px solid var(--line); border-radius:2px; padding:6px 7px; color:var(--ink); font:11px inherit; }
    .inspiration-input:focus-visible, .inspiration-form button:focus-visible, .inspiration-delete:focus-visible { outline:1px solid var(--blue); outline-offset:2px; }
    .inspiration-form button { border:1px solid #68717b; border-radius:2px; background:#fff; padding:5px 8px; color:#596069; cursor:pointer; font:10px inherit; }
    .inspiration-list { margin:12px 0 0; padding:0; list-style:none; color:#596069; font-size:11px; }
    .inspiration-list:empty { display:none; }
    .inspiration-item { display:flex; align-items:baseline; gap:7px; margin:0 0 8px; }
    .inspiration-item::before { content:"•"; color:var(--muted); }
    .inspiration-text { min-width:0; flex:1; overflow-wrap:anywhere; }
    .inspiration-delete { flex:none; border:0; background:transparent; padding:0; color:var(--muted); cursor:pointer; font:10px inherit; }
    @media (max-width:760px) { .page { padding:54px 22px 62px; } .layout { display:block; } .side { margin-top:52px; padding:28px 0 0; border:0; border-top:1px solid var(--line); } }
  </style>
</head>
<body>
  <main class="page">
    <div class="identity"><h1>${escapeHtml(data.project.name)}</h1></div>
    <p class="summary">${escapeHtml(data.project.description)} ${ui.summary}</p>
    <div class="layout">
      <section aria-labelledby="timeline-heading">
        <h2 id="timeline-heading">${ui.path}</h2>
        <div class="timeline">${timeline}
        </div>
      </section>
      <aside class="side">
        <section class="side-section" aria-labelledby="state-heading"><h2 id="state-heading">${ui.state}</h2>${currentStatus}</section>
        <section class="side-section" aria-labelledby="later-heading"><h2 id="later-heading">${ui.later}</h2><ul class="bullet-list">${requirements || `<li>${ui.none}</li>`}</ul><form class="inspiration-form" aria-label="${ui.inspirationAria}"><label class="sr-only" for="inspiration-input">${ui.inspirationLabel}</label><input id="inspiration-input" class="inspiration-input" type="text" autocomplete="off" placeholder="${ui.placeholder}"><button type="submit">${ui.add}</button></form><ul id="inspiration-list" class="inspiration-list" aria-label="${ui.local}"></ul></section>
      </aside>
    </div>
  </main>
  <script>
    (() => {
      const storageKey = 'project-timeline-board:inspirations:' + window.location.pathname;
      const form = document.querySelector('.inspiration-form');
      const input = document.querySelector('#inspiration-input');
      const list = document.querySelector('#inspiration-list');
      let inspirations = [];

      try {
        const saved = JSON.parse(window.localStorage.getItem(storageKey) || '[]');
        if (Array.isArray(saved)) inspirations = saved.filter((item) => typeof item === 'string');
      } catch {
        inspirations = [];
      }

      function persist() {
        try { window.localStorage.setItem(storageKey, JSON.stringify(inspirations)); } catch {}
      }

      function renderInspirations() {
        while (list.firstChild) list.removeChild(list.firstChild);
        inspirations.forEach((value, index) => {
          const item = document.createElement('li');
          item.className = 'inspiration-item';
          const text = document.createElement('span');
          text.className = 'inspiration-text';
          text.textContent = value;
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'inspiration-delete';
          remove.textContent = '${ui.delete}';
          remove.addEventListener('click', () => {
            inspirations.splice(index, 1);
            persist();
            renderInspirations();
          });
          item.append(text, remove);
          list.append(item);
        });
      }

      function addInspiration() {
        const value = input.value.trim();
        if (!value) return false;
        inspirations.push(value);
        persist();
        renderInspirations();
        input.value = '';
        input.focus();
        return true;
      }

      form.addEventListener('submit', (event) => {
        event.preventDefault();
        addInspiration();
      });
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        addInspiration();
      });
      renderInspirations();
    })();
  </script>
</body>
</html>
`;
}

try {
  const projectRoot = await realpath(workspace);
  const inputPath = await confinedPath(inputArgument, '输入路径', projectRoot);
  const outputPath = await confinedPath(outputArgument, '输出路径', projectRoot);
  if (await sameFile(inputPath, outputPath)) fail('输入路径和输出路径必须不同');
  const data = JSON.parse(await readFile(inputPath, 'utf8'));
  validate(data);
  await writeFile(outputPath, render(data), 'utf8');
  console.log(`已生成 ${outputPath}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
