const { app, BrowserWindow, ipcMain, dialog, shell, Menu, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');

const MD_EXT = ['.md', '.markdown', '.mdown', '.mkd', '.txt'];
let win = null;
let pendingFile = null;
let forceClose = false;

// ---------- 设置（主题） ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function loadSettings() {
  try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch (_) { return {}; }
}
function saveSettings(s) {
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2)); } catch (_) {}
}
let settings = {};
const THEME_BG = { dark: '#0d1117', light: '#ffffff' };

function fileFromArgv(argv) {
  const args = argv.slice(app.isPackaged ? 1 : 2);
  for (const a of args) {
    if (a.startsWith('-')) continue;
    try {
      const p = path.resolve(a);
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
    } catch (_) {}
  }
  return null;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const f = fileFromArgv(argv);
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      if (f) win.webContents.send('open-file', f);
    }
  });
  pendingFile = fileFromArgv(process.argv);
  app.whenReady().then(createWindow);
}

function createWindow() {
  Menu.setApplicationMenu(null);
  settings = loadSettings();
  if (!THEME_BG[settings.theme]) settings.theme = 'dark';
  nativeTheme.themeSource = settings.theme;
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 600,
    minHeight: 400,
    title: 'MarkLite',
    backgroundColor: THEME_BG[settings.theme],
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => {
    if (pendingFile) win.webContents.send('open-file', pendingFile);
    pendingFile = null;
  });
  // 外部链接用系统浏览器打开
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    e.preventDefault();
    if (/^https?:/i.test(url)) shell.openExternal(url);
    else if (url.startsWith('file:')) {
      const p = decodeURIComponent(new URL(url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
      if (MD_EXT.includes(path.extname(p).toLowerCase())) win.webContents.send('open-file', p);
      else shell.openPath(p);
    }
  });
  win.on('close', (e) => {
    if (forceClose) return;
    e.preventDefault();
    win.webContents.send('request-close');
  });
  win.on('closed', () => { win = null; });
}

ipcMain.handle('confirm-close', () => { forceClose = true; win && win.close(); });

ipcMain.handle('ask-save', async (_e, name) => {
  const r = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['保存', '不保存', '取消'],
    defaultId: 0,
    cancelId: 2,
    title: 'MarkLite',
    message: `“${name}” 有未保存的修改，是否保存？`,
  });
  return ['save', 'discard', 'cancel'][r.response];
});

ipcMain.handle('open-dialog', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd', 'txt'] }, { name: '所有文件', extensions: ['*'] }],
  });
  return r.canceled ? null : r.filePaths;
});

ipcMain.handle('open-folder-dialog', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('save-dialog', async (_e, defName) => {
  const r = await dialog.showSaveDialog(win, {
    defaultPath: defName || '未命名.md',
    filters: [{ name: 'Markdown', extensions: ['md'] }],
  });
  return r.canceled ? null : r.filePath;
});

ipcMain.handle('read-file', (_e, p) => fs.promises.readFile(p, 'utf8'));
ipcMain.handle('write-file', (_e, p, content) => fs.promises.writeFile(p, content, 'utf8'));

ipcMain.handle('list-dir', async (_e, dir) => {
  const items = await fs.promises.readdir(dir, { withFileTypes: true });
  return items
    .filter((d) => !d.name.startsWith('.') && d.name !== 'node_modules')
    .filter((d) => d.isDirectory() || MD_EXT.includes(path.extname(d.name).toLowerCase()))
    .map((d) => ({ name: d.name, path: path.join(dir, d.name), dir: d.isDirectory() }))
    .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, 'zh') : a.dir ? -1 : 1));
});

ipcMain.handle('set-title', (_e, t) => { if (win) win.setTitle(t); });
ipcMain.handle('toggle-devtools', () => win && win.webContents.toggleDevTools());

ipcMain.handle('open-external', (_e, u) => {
  if (/^(https?|mailto):/i.test(u)) return shell.openExternal(u);
  if (u.startsWith('file:')) return shell.openPath(require('url').fileURLToPath(u));
});

ipcMain.on('get-theme', (e) => { e.returnValue = settings.theme || 'dark'; });
ipcMain.handle('set-theme', (_e, t) => {
  if (!THEME_BG[t]) return;
  settings.theme = t;
  nativeTheme.themeSource = t;
  if (win) win.setBackgroundColor(THEME_BG[t]);
  saveSettings(settings);
});
