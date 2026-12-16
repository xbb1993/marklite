// 打包 Windows 安装程序：electron-builder 生成免安装目录 -> NSIS 生成安装包
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const { version } = require('../package.json');
const run = (cmd) => execSync(cmd, { stdio: 'inherit', cwd: root });

function findMakensis() {
  const candidates = ['makensis'];
  if (process.platform === 'win32') {
    for (const base of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]) {
      if (base) candidates.push(path.join(base, 'NSIS', 'makensis.exe'));
    }
  }
  for (const c of candidates) {
    try {
      if (c.includes(path.sep) ? fs.existsSync(c) : (execSync(`${process.platform === 'win32' ? 'where' : 'which'} ${c}`, { stdio: 'ignore' }), true)) return c;
    } catch (_) {}
  }
  console.error('未找到 makensis，请先安装 NSIS：winget install NSIS.NSIS（或 choco install nsis）');
  process.exit(1);
}

const makensis = findMakensis();
run('npx electron-builder --win dir --x64');
run(`"${makensis}" -DVER=${version} installer.nsi`);
console.log(`\n完成：dist/MarkLite-Setup-${version}.exe`);
