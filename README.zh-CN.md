# Hearthread

[English](README.md) · 简体中文

Hearthread 是一款本地优先的个人资料库，面向 macOS、Windows、iOS 和 Android。目前支持离线阅读图书和文档，后续将支持图片管理。

![英文界面下的书墙，展示英文书籍封面](docs/images/library.png)

![《Walden》双页并排阅读，底部工具栏显示目录、翻页和排版控件](docs/images/reader.png)

## 主要功能

- **统一资料管理**。EPUB 书籍、PDF 和 Markdown 文档可以在同一书库里分类、查找，后续还将支持图片管理。
- **沉浸式阅读**。默认单屏。轻点正文可调出阅读工具，调整字体和行距。在平板和桌面宽屏上还可以切换双屏。下次打开，接着上次读到的地方继续。
- **跨端使用**。面向 macOS、Windows、iOS 和 Android。换设备时，可以通过书库备份一并迁移原文件和阅读位置。
- **高效渲染**。Markdown 与流式 EPUB 共用正文分页。PDF 与固定版式 EPUB 共用单页和跨页布局，PDF.js 绘制原页和可选择的文字层。

## 本地开发

安装 Bun 1.3.10、Node.js 22.23 或更高版本、稳定版 Rust，并按 [Tauri 平台指南](https://v2.tauri.app/start/prerequisites/) 配置系统工具。

在仓库根目录运行以下命令启动桌面应用。

```sh
bun install --frozen-lockfile
bun run tauri dev
```

各平台的构建命令见[构建工作流](.github/workflows/platforms.yml)。
