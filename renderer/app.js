'use strict';
const $ = (s) => document.querySelector(s);
const editor = $('#editor');
const preview = $('#preview');
const main = $('#main');
const MD_RE = /\.(md|markdown|mdown|mkd|txt)$/i;

const state = {
  folder: null,      // 侧边栏根目录
  mode: 'preview',
  expanded: new Set(),
};

// ---------- 多标签 ----------
// 每个标签: { id, file, saved, content, edTop, pvTop, sel }
const tabs = [];
let cur = null;
let tabSeq = 0;

const isDirty = (t = cur) => (t === cur ? editor.value : t.content) !== t.saved;
const docName = (t = cur) => (t.file ? api.basename(t.file) : '未命名');
const isPristine = (t) => !t.file && !t.saved && !(t === cur ? editor.value : t.content);

function stash() {
  if (!cur) return;
  cur.content = editor.value;
  cur.edTop = editor.scrollTop;
  cur.pvTop = $('#previewPane').scrollTop;
  cur.sel = [editor.selectionStart, editor.selectionEnd];
}

function activate(t) {
  if (cur && cur !== t && tabs.includes(cur)) stash();
  cur = t;
  editor.value = t.content;
  render();
  editor.scrollTop = t.edTop;
  $('#previewPane').scrollTop = t.pvTop;
  editor.setSelectionRange(t.sel[0], t.sel[1]);
  renderTabs();
  markActive();
  updateCurrentHeading();
  const el = document.querySelector('#tabbar .tab.active');
  if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function newTab(file, text) {
  const t = { id: ++tabSeq, file, saved: text, content: text, edTop: 0, pvTop: 0, sel: [0, 0] };
  const at = cur ? tabs.indexOf(cur) + 1 : tabs.length;
  tabs.splice(at, 0, t);
  activate(t);
  return t;
}

async function closeTab(t) {
  if (isDirty(t)) {
    if (t !== cur) activate(t);
    const r = await api.askSave(docName(t));
    if (r === 'cancel') return false;
    if (r === 'save' && !(await save())) return false;
  }
  const i = tabs.indexOf(t);
  tabs.splice(i, 1);
  if (!tabs.length) { cur = null; newTab(null, ''); }
  else if (t === cur) { cur = null; activate(tabs[Math.min(i, tabs.length - 1)]); }
  else renderTabs();
  return true;
}

function cycleTab(step) {
  if (tabs.length < 2) return;
  activate(tabs[(tabs.indexOf(cur) + step + tabs.length) % tabs.length]);
}

function renderTabs() {
  const bar = $('#tabbar');
  bar.innerHTML = '';
  for (const t of tabs) {
    const el = document.createElement('div');
    el.className = 'tab' + (t === cur ? ' active' : '') + (isDirty(t) ? ' dirty' : '');
    el.title = t.file || '未命名（未保存）';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = docName(t);
    const x = document.createElement('span');
    x.className = 'x';
    x.title = '关闭 (Ctrl+W)';
    x.addEventListener('click', (e) => { e.stopPropagation(); closeTab(t); });
    el.append(name, x);
    el.addEventListener('click', () => t !== cur && activate(t));
    el.addEventListener('auxclick', (e) => { if (e.button === 1) closeTab(t); });
    bar.appendChild(el);
  }
}
function refreshCurTab() {
  const el = document.querySelector('#tabbar .tab.active');
  if (el) el.classList.toggle('dirty', isDirty());
}

// ---------- 渲染 ----------
let renderTimer = null;
function render() {
  const src = editor.value;
  if (!src.trim() && !cur.file) {
    preview.innerHTML = '<div class="empty">打开或拖入一个 Markdown 文件<br>Ctrl+O 打开文件 · Ctrl+N 新建 · Ctrl+2 分屏编辑</div>';
  } else {
    preview.innerHTML = api.render(src);
    fixRelative();
  }
  buildOutline(src);
  updateStatus();
}
function scheduleRender() { clearTimeout(renderTimer); renderTimer = setTimeout(render, 120); }

function baseUrl() { return cur && cur.file ? api.fileUrl(api.dirname(cur.file) + '/') : null; }
function fixRelative() {
  const base = baseUrl();
  if (!base) return;
  preview.querySelectorAll('img[src]').forEach((img) => {
    const s = img.getAttribute('src');
    if (!/^([a-z]+:|\/\/|#)/i.test(s)) { try { img.src = new URL(s, base).href; } catch (_) {} }
    else if (/^[a-zA-Z]:[\\/]/.test(s)) img.src = api.fileUrl(s);
  });
}

preview.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute('href');
  if (href.startsWith('#')) {
    const id = decodeURIComponent(href.slice(1));
    const t = document.getElementById(id) || [...preview.querySelectorAll('h1,h2,h3,h4,h5,h6')].find((h) => slug(h.textContent) === slug(id));
    if (t) t.scrollIntoView({ behavior: 'smooth' });
    return;
  }
  if (/^(https?|mailto):/i.test(href)) return api.openExternal(href);
  const base = baseUrl();
  if (!base) return;
  try {
    const u = new URL(href, base);
    u.hash = '';
    const p = api.urlToPath(u.href);
    if (MD_RE.test(p)) openFile(p); else api.openExternal(u.href);
  } catch (_) {}
});
const slug = (s) => s.trim().toLowerCase().replace(/[^\w一-龥]+/g, '-').replace(/^-|-$/g, '');

// ---------- 状态/标题 ----------
function updateTitle() {
  const t = (isDirty() ? '● ' : '') + docName() + ' - MarkLite';
  api.setTitle(t);
  refreshCurTab();
}
function updateStatus() {
  $('#stPath').textContent = cur.file || '未命名（未保存）';
  const text = editor.value;
  const chars = text.replace(/\s/g, '').length;
  const lines = text ? text.split('\n').length : 0;
  $('#stInfo').textContent = `${lines} 行 · ${chars} 字${isDirty() ? ' · 未保存' : ''}`;
  updateTitle();
}

// ---------- 模式 ----------
function setMode(m) {
  state.mode = m;
  main.className = 'mode-' + m;
  document.querySelectorAll('#modeSeg button').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
  if (m !== 'preview') editor.focus();
  if (typeof updateCurrentHeading === 'function') setTimeout(updateCurrentHeading, 0);
}
document.querySelectorAll('#modeSeg button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

// ---------- 文件操作 ----------
async function openFile(p) {
  const exist = tabs.find((t) => t.file && t.file.toLowerCase() === p.toLowerCase());
  if (exist) { if (exist !== cur) activate(exist); return; }
  try {
    const text = await api.readFile(p);
    if (cur && isPristine(cur)) {
      // 空白的未命名标签直接复用
      Object.assign(cur, { file: p, saved: text, content: text, edTop: 0, pvTop: 0, sel: [0, 0] });
      const t = cur; cur = null; activate(t);
    } else {
      newTab(p, text);
    }
    if (!state.folder || !p.startsWith(state.folder)) await setFolder(api.dirname(p), false);
    else markActive();
  } catch (err) {
    alertMsg('无法打开文件：' + err.message);
  }
}

async function save() {
  if (!cur.file) return saveAs();
  try {
    await api.writeFile(cur.file, editor.value);
    cur.saved = editor.value;
    updateStatus();
    return true;
  } catch (err) { alertMsg('保存失败：' + err.message); return false; }
}

async function saveAs() {
  const p = await api.saveDialog(cur.file || '未命名.md');
  if (!p) return false;
  const dup = tabs.find((t) => t !== cur && t.file && t.file.toLowerCase() === p.toLowerCase());
  cur.file = p;
  const ok = await save();
  if (ok) {
    if (dup) { tabs.splice(tabs.indexOf(dup), 1); }
    await setFolder(api.dirname(p), false); render(); renderTabs();
  }
  return ok;
}

function newDoc() {
  newTab(null, '');
  if (state.mode === 'preview') setMode('split');
  editor.focus();
}

function alertMsg(m) { $('#stInfo').textContent = m; }

// ---------- 侧边栏 ----------
async function setFolder(dir, show = true) {
  state.folder = dir;
  state.expanded = new Set([dir]);
  $('#sideHead').textContent = api.basename(dir) || dir;
  $('#sideHead').title = dir;
  await drawTree();
  if (show) { $('#sidebar').classList.remove('hidden'); setTab('files'); }
}

async function drawTree() {
  const tree = $('#tree');
  tree.innerHTML = '';
  if (state.folder) await drawLevel(state.folder, tree, 0);
  markActive();
}
async function drawLevel(dir, container, depth) {
  let items = [];
  try { items = await api.listDir(dir); } catch (_) { return; }
  for (const it of items) {
    const n = document.createElement('div');
    n.className = 'node';
    n.style.paddingLeft = 8 + depth * 14 + 'px';
    n.dataset.path = it.path;
    n.title = it.path;
    const open = state.expanded.has(it.path);
    n.innerHTML = `<span class="ic">${it.dir ? (open ? '▾' : '▸') : ''}</span>`;
    n.appendChild(document.createTextNode(it.name));
    container.appendChild(n);
    if (it.dir) {
      const sub = document.createElement('div');
      container.appendChild(sub);
      if (open) await drawLevel(it.path, sub, depth + 1);
      n.addEventListener('click', async () => {
        if (state.expanded.has(it.path)) { state.expanded.delete(it.path); sub.innerHTML = ''; n.firstChild.textContent = '▸'; }
        else { state.expanded.add(it.path); n.firstChild.textContent = '▾'; await drawLevel(it.path, sub, depth + 1); markActive(); }
      });
    } else {
      n.addEventListener('click', () => openFile(it.path));
    }
  }
}
function markActive() {
  document.querySelectorAll('#tree .node').forEach((n) => n.classList.toggle('active', !!cur && n.dataset.path === cur.file));
}

// ---------- 大纲 ----------
let headings = [];
function buildOutline(src) {
  headings = api.headings(src);
  const box = $('#outline');
  box.innerHTML = '';
  if (!headings.length) { box.innerHTML = '<div class="outline-empty">当前文档没有标题</div>'; return; }
  const minLv = Math.min(...headings.map((h) => h.level));
  headings.forEach((h, i) => {
    const d = document.createElement('div');
    d.className = 'oh l' + h.level;
    d.style.paddingLeft = 10 + (h.level - minLv) * 14 + 'px';
    d.textContent = h.text || '(空标题)';
    d.title = h.text;
    d.dataset.i = i;
    d.addEventListener('click', () => gotoHeading(i));
    box.appendChild(d);
  });
  updateCurrentHeading();
}

// 计算编辑器中第 line 行顶部的像素位置（考虑自动换行）
function editorLineTop(line) {
  const m = $('#mirror');
  const cs = getComputedStyle(editor);
  for (const k of ['fontFamily', 'fontSize', 'lineHeight', 'paddingLeft', 'paddingRight', 'paddingTop', 'letterSpacing', 'tabSize']) m.style[k] = cs[k];
  m.style.width = editor.clientWidth + 'px';
  m.style.paddingBottom = '0px';
  const lines = editor.value.split('\n');
  m.textContent = lines.slice(0, line).join('\n') + (line > 0 ? '\n' : '');
  m.appendChild(document.createElement('span')).textContent = '\u200b';
  return m.lastChild.offsetTop;
}

let suppressSync = false;
function gotoHeading(i) {
  const h = headings[i];
  if (!h) return;
  suppressSync = true;
  if (state.mode !== 'preview') {
    editor.scrollTop = Math.max(0, editorLineTop(h.line) - 12);
    const lines = editor.value.split('\n');
    const pos = lines.slice(0, h.line).reduce((a, l) => a + l.length + 1, 0);
    editor.setSelectionRange(pos, pos);
  }
  if (state.mode !== 'edit') {
    const el = preview.querySelector(`[data-line="${h.line}"]`);
    if (el) {
      $('#previewPane').scrollTop = el.offsetTop - 16;
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    }
  }
  if (state.mode !== 'preview') editor.focus();
  setCurrent(i);
  setTimeout(() => { suppressSync = false; }, 80);
}

function setCurrent(i) {
  document.querySelectorAll('#outline .oh').forEach((d) => d.classList.toggle('current', +d.dataset.i === i));
  const cur = document.querySelector('#outline .oh.current');
  if (cur) cur.scrollIntoView({ block: 'nearest' });
}
function updateCurrentHeading() {
  if (!headings.length) return;
  let line;
  if (state.mode === 'edit') {
    const lh = parseFloat(getComputedStyle(editor).lineHeight) || 24;
    line = Math.floor(editor.scrollTop / lh) + 1;
  } else {
    const pane = $('#previewPane');
    let best = -1;
    preview.querySelectorAll('h1[data-line],h2[data-line],h3[data-line],h4[data-line],h5[data-line],h6[data-line]').forEach((el) => {
      if (el.offsetTop - 30 <= pane.scrollTop) best = +el.dataset.line;
    });
    line = best;
  }
  let idx = 0;
  headings.forEach((h, i) => { if (h.line <= line) idx = i; });
  setCurrent(idx);
}
$('#previewPane').addEventListener('scroll', () => { if (!suppressSync) updateCurrentHeading(); });
editor.addEventListener('scroll', () => { if (state.mode === 'edit' && !suppressSync) updateCurrentHeading(); });

function setTab(t) {
  document.querySelectorAll('#sideTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  $('#outlinePanel').classList.toggle('hidden', t !== 'outline');
  $('#filesPanel').classList.toggle('hidden', t !== 'files');
}
document.querySelectorAll('#sideTabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

// ---------- 编辑器增强 ----------
editor.addEventListener('input', () => { scheduleRender(); updateTitle(); });
editor.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    const { selectionStart: s, selectionEnd: en, value: v } = editor;
    if (s === en && !e.shiftKey) { editor.setRangeText('    ', s, en, 'end'); }
    else {
      const ls = v.lastIndexOf('\n', s - 1) + 1;
      const block = v.slice(ls, en);
      const out = e.shiftKey ? block.replace(/^ {1,4}/gm, '') : block.replace(/^/gm, '    ');
      editor.setRangeText(out, ls, en, 'select');
    }
    editor.dispatchEvent(new Event('input'));
  } else if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) {
    // 列表自动续行
    const { selectionStart: s, value: v } = editor;
    const ls = v.lastIndexOf('\n', s - 1) + 1;
    const line = v.slice(ls, s);
    const m = line.match(/^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?/);
    if (!m) return;
    e.preventDefault();
    if (line.trim() === m[0].trim()) { editor.setRangeText('', ls, s, 'end'); }
    else {
      let bullet = m[2];
      if (/^\d+/.test(bullet)) bullet = (parseInt(bullet, 10) + 1) + bullet.slice(-1);
      editor.setRangeText('\n' + m[1] + bullet + m[3] + (m[4] ? '[ ] ' : ''), s, editor.selectionEnd, 'end');
    }
    editor.dispatchEvent(new Event('input'));
  }
});
function wrap(before, after = before) {
  const { selectionStart: s, selectionEnd: e, value: v } = editor;
  const sel = v.slice(s, e);
  editor.setRangeText(before + sel + after, s, e, 'end');
  if (!sel) editor.selectionStart = editor.selectionEnd = s + before.length;
  editor.dispatchEvent(new Event('input'));
}

// 分屏滚动同步：编辑器 -> 预览
editor.addEventListener('scroll', () => {
  if (state.mode !== 'split' || suppressSync) return;
  const lh = parseFloat(getComputedStyle(editor).lineHeight) || 24;
  const topLine = Math.floor(editor.scrollTop / lh);
  const els = [...preview.querySelectorAll('[data-line]')];
  let target = null;
  for (const el of els) { if (+el.dataset.line <= topLine) target = el; else break; }
  const pane = $('#previewPane');
  if (editor.scrollTop + editor.clientHeight >= editor.scrollHeight - 2) pane.scrollTop = pane.scrollHeight;
  else pane.scrollTop = target ? target.offsetTop - 20 : 0;
});

// ---------- 快捷键 ----------
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey)) { if (e.key === 'F12') api.toggleDevtools(); return; }
  const k = e.key.toLowerCase();
  const map = {
    s: () => (e.shiftKey ? saveAs() : save()),
    o: () => (e.shiftKey ? pickFolder() : pickFile()),
    n: () => newDoc(),
    w: () => closeTab(cur),
    tab: () => cycleTab(e.shiftKey ? -1 : 1),
    b: () => (e.target === editor && state.mode !== 'preview' ? wrap('**') : toggleSidebar()),
    i: () => e.target === editor && wrap('*'),
    k: () => e.target === editor && wrap('[', '](https://)'),
    e: () => setMode(state.mode === 'preview' ? 'split' : 'preview'),
    1: () => setMode('preview'),
    2: () => setMode('split'),
    3: () => setMode('edit'),
  };
  if (map[k]) { e.preventDefault(); map[k](); }
});
function toggleSidebar() { $('#sidebar').classList.toggle('hidden'); }
async function pickFile() { const ps = await api.openDialog(); if (ps) for (const p of ps) await openFile(p); }
async function pickFolder() { const d = await api.openFolderDialog(); if (d) setFolder(d, true); }

$('#btnSidebar').onclick = toggleSidebar;
$('#btnNew').onclick = newDoc;
$('#btnOpen').onclick = pickFile;
$('#btnFolder').onclick = pickFolder;
$('#btnSave').onclick = save;
$('#btnSaveAs').onclick = saveAs;

// ---------- 拖放 ----------
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging');
  (async () => {
    for (const f of e.dataTransfer.files) { const p = api.pathForFile(f); if (p && MD_RE.test(p)) await openFile(p); }
  })();
});

// ---------- 主进程事件 ----------
api.onOpenFile((p) => openFile(p));
api.onRequestClose(async () => {
  stash();
  for (const t of [...tabs]) {
    if (!isDirty(t)) continue;
    activate(t);
    const r = await api.askSave(docName(t));
    if (r === 'cancel') return;
    if (r === 'save' && !(await save())) return;
  }
  api.confirmClose();
});

// ---------- 主题 ----------
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('#hljsLight').disabled = theme !== 'light';
  $('#hljsDark').disabled = theme !== 'dark';
  $('#btnTheme').textContent = theme === 'dark' ? '☀ 浅色' : '☾ 深色';
  $('#btnTheme').title = (theme === 'dark' ? '切换到浅色模式' : '切换到深色模式') + ' (Ctrl+Shift+L)';
}
function toggleTheme() {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(t);
  api.setTheme(t);
}
$('#btnTheme').onclick = toggleTheme;
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') { e.preventDefault(); toggleTheme(); }
});

applyTheme(api.initialTheme);
setMode('preview');
newTab(null, '');
