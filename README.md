# MarkLite

轻量的 Markdown 浏览与编辑桌面应用（Windows），基于 Electron + markdown-it。

## 功能

- 阅读 / 分屏 / 编辑三种模式（Ctrl+1 / 2 / 3），分屏滚动同步
- 多标签：同时打开多个文件，Ctrl+Tab 切换，Ctrl+W 关闭，中键关闭标签
- 左侧大纲（标题树），点击直达；滚动时高亮当前章节
- 文件夹树浏览
- 深色 / 浅色主题切换（Ctrl+Shift+L），设置会被记住
- GitHub 风格排版：代码高亮、表格、任务列表、相对路径图片
- 编辑辅助：列表自动续行、Tab 缩进、Ctrl+B 加粗 / Ctrl+I 斜体 / Ctrl+K 链接
- 安装后关联 .md / .markdown 文件，可设为默认打开方式

## 开发

需要 Node.js 20+。

```bash
npm install
npm start          # 以开发模式运行
```

按 F12 打开开发者工具。

## 打包安装程序

需要额外安装 [NSIS](https://nsis.sourceforge.io/)：`winget install NSIS.NSIS`

```bash
npm run dist       # 输出 dist/MarkLite-Setup-<版本号>.exe
```

`npm run pack` 只生成免安装目录 `dist/win-unpacked/`，可直接运行其中的 MarkLite.exe 调试。

### 自动发布

推送形如 `v1.2.0` 的标签后，GitHub Actions 会在 Windows 上自动打包，并把安装包附到 Release：

```bash
# 先把 package.json 里的 version 改成 1.2.0 并提交
git tag v1.2.0
git push origin v1.2.0
```

## 目录结构

```
main.js            主进程：窗口、文件读写、对话框、设置
preload.js         预加载：Markdown 渲染（markdown-it + highlight.js）、暴露 API
renderer/          界面：index.html / style.css / app.js
build/             应用图标
installer.nsi      NSIS 安装脚本（安装目录、文件关联、快捷方式、卸载）
scripts/build.js   打包脚本
```
