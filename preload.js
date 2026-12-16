const { contextBridge, ipcRenderer, webUtils } = require('electron');
const path = require('path');
const { pathToFileURL, fileURLToPath } = require('url');
const MarkdownIt = require('markdown-it');
const taskLists = require('markdown-it-task-lists');
const hljs = require('highlight.js/lib/common');

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: false,
  highlight(code, lang) {
    try {
      if (lang && hljs.getLanguage(lang)) {
        return '<pre class="hljs"><code>' + hljs.highlight(code, { language: lang, ignoreIllegals: true }).value + '</code></pre>';
      }
      return '<pre class="hljs"><code>' + hljs.highlightAuto(code).value + '</code></pre>';
    } catch (_) {
      return '<pre class="hljs"><code>' + md.utils.escapeHtml(code) + '</code></pre>';
    }
  },
}).use(taskLists, { enabled: false });

// 给块级元素加源码行号，方便滚动同步
for (const rule of ['paragraph_open', 'heading_open', 'blockquote_open', 'bullet_list_open', 'ordered_list_open', 'table_open', 'hr']) {
  const orig = md.renderer.rules[rule];
  md.renderer.rules[rule] = (tokens, idx, opts, env, self) => {
    if (tokens[idx].map) tokens[idx].attrSet('data-line', String(tokens[idx].map[0]));
    return orig ? orig(tokens, idx, opts, env, self) : self.renderToken(tokens, idx, opts);
  };
}

contextBridge.exposeInMainWorld('api', {
  render: (src) => md.render(src),
  headings: (src) => {
    const toks = md.parse(src, {});
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.type === 'heading_open' && t.map) {
        const inline = toks[i + 1];
        const text = (inline.children || []).filter((c) => c.type === 'text' || c.type === 'code_inline' || c.type === 'html_inline' && false).map((c) => c.content).join('') || inline.content;
        out.push({ level: +t.tag.slice(1), text: text.trim(), line: t.map[0] });
      }
    }
    return out;
  },
  basename: (p) => path.basename(p),
  dirname: (p) => path.dirname(p),
  fileUrl: (p) => pathToFileURL(p).href,
  urlToPath: (u) => fileURLToPath(u),
  openExternal: (u) => ipcRenderer.invoke('open-external', u),
  pathForFile: (f) => webUtils.getPathForFile(f),
  openDialog: () => ipcRenderer.invoke('open-dialog'),
  openFolderDialog: () => ipcRenderer.invoke('open-folder-dialog'),
  saveDialog: (n) => ipcRenderer.invoke('save-dialog', n),
  readFile: (p) => ipcRenderer.invoke('read-file', p),
  writeFile: (p, c) => ipcRenderer.invoke('write-file', p, c),
  listDir: (d) => ipcRenderer.invoke('list-dir', d),
  setTitle: (t) => ipcRenderer.invoke('set-title', t),
  initialTheme: ipcRenderer.sendSync('get-theme'),
  setTheme: (t) => ipcRenderer.invoke('set-theme', t),
  askSave: (n) => ipcRenderer.invoke('ask-save', n),
  confirmClose: () => ipcRenderer.invoke('confirm-close'),
  toggleDevtools: () => ipcRenderer.invoke('toggle-devtools'),
  onOpenFile: (cb) => ipcRenderer.on('open-file', (_e, p) => cb(p)),
  onRequestClose: (cb) => ipcRenderer.on('request-close', () => cb()),
});
