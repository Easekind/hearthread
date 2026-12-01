# hearthread

[English](README.md) · 简体中文

Hearthread 是优先本地存储、跨端可用的个人资料库，以沉浸式阅读为起点，逐步汇聚图书、文档与图片。

默认书库包含三本可离线阅读和导出的长篇样书：《瓦尔登湖（节选）》（EPUB，8 章）、《建筑的七盏明灯（节选）》（PDF，80 页）和《论语》（Markdown，20 篇）。

![书墙上的三本样书，底部阅读栏显示当前选中的书](docs/verification/library-desktop.png)

![样书的章节阅读页，阅读工具已收起](docs/verification/reader-desktop.png)

## 主要功能

- **统一资料管理**。EPUB 书籍、PDF 和 Markdown 文档可以在同一书库里分类、查找，后续还将支持图片管理。
- **沉浸式阅读**。默认单屏。轻点正文可调出阅读工具，调整字体和行距。在平板和桌面宽屏上还可以切换双屏。下次打开，接着上次读到的地方继续。
- **跨端使用**。面向 macOS、Windows、iOS 和 Android。换设备时，可以通过书库备份一并迁移原文件和阅读位置。
- **高效渲染**。Markdown 与流式 EPUB 共用正文分页。PDF 与固定版式 EPUB 共用单页和跨页布局，PDF.js 绘制原页和可选择的文字层。

## 本地开发

安装 Bun 1.3.10 和 Node.js 22.23 或更新版本。运行原生应用还需要稳定版 Rust 和对应平台的工具链。macOS 需要 Xcode Command Line Tools，Windows 需要 MSVC C++ 构建工具和 WebView2。[Tauri 各平台环境配置](https://v2.tauri.app/start/prerequisites/)

在仓库根目录安装依赖并启动桌面应用。

```sh
bun install --frozen-lockfile
bun run tauri dev
```

安装依赖后，Git 会在每次提交前运行 `bun run check`，检查整个工作区。Oxfmt 校验格式，Oxlint 检查代码，tsrs 检查应用和 Playwright 测试的类型，随后运行 `cargo fmt --check` 和当前平台的 `cargo check --all-targets`。缺少 rustfmt 时运行 `rustup component add rustfmt`。需要修复格式时，运行 `bun run fmt` 和 `cargo fmt --manifest-path src-tauri/Cargo.toml`。

原生应用把 SQLite 数据库和原文件存放在应用数据目录。整库备份 ZIP 包含可独立打开的 `catalog.sqlite3` 快照，以及 `objects/` 下的书籍、封面和字体。在另一台设备的「设置 → 本地存储」中选择该 ZIP 即可恢复。

| 构建目标                      | 命令                                                         |
| ----------------------------- | ------------------------------------------------------------ |
| macOS 应用                    | `bun run tauri build --bundles app`                          |
| Windows 桌面应用              | `bun run tauri build`                                        |
| Apple Silicon 上的 iOS 模拟器 | `bun run tauri ios build --debug --target aarch64-sim`       |
| Android arm64 调试版 APK      | `bun run tauri android build --debug --apk --target aarch64` |
