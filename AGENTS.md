# 在 hearthread 仓库中开发

本指南适用于整个仓库，从技术选型、设计、实现到验收和后续维护。hearthread 是一款本地优先的阅读应用。产品取舍以阅读体验为先：打开书、翻页、跳转和续读要流畅易用，界面保持克制，让正文占据主要空间。当前版本供单个读者离线阅读 EPUB、PDF 和 Markdown。可靠的多人数据同步是长期目标，S3 同步和图片管理属于后续规划。

提交信息（标题和正文）、PR 标题和正文、发布说明（Release notes）一律使用英文。

## 平台和技术栈

- Tauri 应用面向较新版本的 macOS、Windows、iOS 和 Android。涉及系统文件、WebView 或输入方式时，同时考虑桌面和移动端。最低系统版本以仓库的平台配置为准。
- 前端使用 React、TypeScript、Tailwind CSS、shadcn/ui、Recharts 和 Lucide React。原生书库使用 SQLite；需要系统能力或对性能敏感的模块使用 Rust。
- 选型和升级时核对上游当前维护的版本、发布说明和目标平台支持情况。升级后一起更新依赖清单、锁文件或内置资源的版本记录，保证同一提交可复现。

## 开发原则

1. 不保留向后兼容。过时的东西直接删，别加兼容层、别写迁移脚本、别留备用回退方案。
2. 选能满足当前需求的最简单实现。别搞预防性抽象，也别加那些“万一以后用得上”的配置层。
3. 系统要分层生长。先跑通一个最小的端到端版本，能跑了再往上加东西。绝对不要因为未来可能出现的复杂度，就去拆掉一个当前能正常工作的东西。
4. 组件保持模块化，关注点要分离清楚。
5. 优先用成熟的、有人维护的第三方库。没有特别硬的理由，别自己重写。
6. 动手之前，先翻翻项目里已经有的依赖能做什么，再决定要不要加新包或自己写。别想当然地觉得库里肯定没有。
7. 架构决策要往长远做。不接受“先凑合用，以后再说”这种临时方案。
8. 新增核心功能、更换依赖或处理性能瓶颈前，先查 GitHub 上持续维护、解决同类问题的开源项目，阅读对应实现。把影响决策的上游链接、版本或提交号、复用的做法及取舍记入[架构笔记](docs/architecture.md)。配置方法、依赖资源来源和可复用的工具经验随相关改动纳入版本管理。
9. 界面、文档和源码注释用 hearthread 自己的功能和行为说明设计。调研同类阅读产品时，记录技术结论，省略竞品名称、比较文案及指向竞品的链接。保留实际使用的依赖名称、许可证和格式兼容所需的标识。

## 运行项目

在仓库根目录执行 `bun install --frozen-lockfile`，Bun 版本以 `package.json` 为准。运行 `bun run tauri dev` 启动原生应用和前端开发服务。`bun run build` 会检查类型并构建前端。启动开发服务和构建时，脚本会生成运行时依赖的许可清单。各平台环境和构建命令见 [README 中文版](README.zh-CN.md)。

## 修改界面和阅读器

- 页面布局、字体、颜色、间距和交互状态须与设计稿一致。修复视觉偏差时按现有稿修改应用；产品设计确需变更时，先更新交互稿，再实现并对照桌面与手机尺寸验收。
- 视觉对照以 `docs/design/v0.1/index.html` 的交互稿为准。书墙在 `src/library/`，通用控件和设置在 `src/ui/`。从设计稿提取的 `public/design/edition.css` 作为静态文件加载。设计源稿变动后，用 `node scripts/design-assets.mjs` 重新提取资源。
- 修改阅读器先看 `src/reader/Reader.tsx` 和同目录的 `engine.ts`。内置书与导入书读取相同格式的原件，共用阅读器。调整分页、搜索或续读时，导入对应格式的文件验证。
- 阅读器功能难以实现、渲染卡顿或出现性能瓶颈时，优先查阅工作区内成熟阅读器对应功能的架构和实现。EPUB 使用同级目录的优化版 `../foliate-js`；升级内置引擎时，运行 `node scripts/vendor-epub.mjs ../foliate-js`，检查生成的改动和 `public/foliate/REVISION` 中的提交号，清理上游注释中的竞品举例和具名工单引用。
- `src/reader/pdf.ts` 中的 PDF.js 主模块和 Worker 使用同版本的 legacy 构建以兼容 WKWebView。Vite 会复制离线所需的字体、CMap 和解码器。单屏显示当前原页，双屏显示当前跨页。复用固定版式引擎的相邻页预绘，目标画布与文字层就绪后提交整屏。缩放变化或页框释放时取消对应绘制，关闭书籍时销毁 Worker。Markdown 使用 `react-markdown`，禁用原始 HTML。

## 存储和阅读位置

文件和书目操作统一走 `src/storage/files.ts` 中的 `LibraryFiles`。原生应用把原件、资源和 SQLite 数据库保存在本地书库目录，原生适配器调用 `src-tauri/src/store.rs`。业务层只持有逻辑记录键和文件的 SHA-256 键，由适配器解析存储位置。读取结束后，调用读取句柄的 `release()` 释放资源。后续接入 S3 时沿用同一接口及其批量提交和冲突语义；当前版本只实现本地读写。

先写入不可变对象，再提交书目。把相关变更连同预期修订号放进同一批次，冲突时整批回滚。书目写入 `books`，阅读位置写入 `reading_state`，偏好和分类写入单行 `library_config`。EPUB 封面按书目中的字节范围从原件读取。PDF 首页缩略图按原件摘要保存在系统应用缓存目录，缺失时从原件重建。书墙和列表通过原生接口分页查询。重新打开文件时，EPUB 按 CFI 恢复，PDF 按从 1 开始的页码恢复，Markdown 按正文中的相对位置恢复。

书库迁移使用 ZIP 携带独立的 SQLite 快照和其引用的原文件。Rust 使用 `VACUUM INTO` 导出已提交记录；`src/storage/backup.ts` 按快照收集对象。恢复时校验数据库身份、版本、记录和对象摘要，再提交书目。

## 验证改动

| 改动                                      | 在仓库根目录运行                                                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 书墙、设置或阅读页布局                    | `bun run test:e2e tests/design.spec.ts` 在桌面和手机尺寸下与 HTML 原稿对照。应用截图、原稿截图和差异图保存在 `test-results/`。 |
| 导入、阅读、书库管理或备份                | `bun run test:e2e` 使用独立的 `.qa-dist` 生产构建和临时原生 SQLite 书库。                                                      |
| 原生存储或修订冲突处理                    | `bun run test:native` 验证分块写入、去重、回滚和重新打开书库。                                                                 |
| 原生资源地址、PDF Worker 或阅读位置持久化 | 在 macOS 桌面会话中运行 `bun run test:webview`，它使用独立的测试书库。                                                         |

Playwright 默认使用已安装的 Chrome。使用自带 Chromium 时，先运行 `bunx playwright install chromium`，再设置 `PLAYWRIGHT_CHANNEL=chromium`。可选的个人书库用例通过环境变量读取本地路径。`HEARTHREAD_TEST_EPUB` 对应的书至少需要六个目录项，`HEARTHREAD_TEST_PDF` 对应的文件至少需要十页。个人书籍放在仓库之外。

交付前从用户入口走完受影响的真实任务。阅读器验收要导入对应格式的实际文件，打开正文、改变阅读位置、退出并重新打开，确认恢复到原处。备份验收要在空书库中恢复并读到原文。界面验收要对照设计稿检查改动涉及的页面和状态，确认无可见偏差。

调整架构、依赖或平台支持范围时，同步更新[架构笔记](docs/architecture.md)。在[验收记录](docs/verification/README.md)中写明实际运行的平台和环境、操作、观察结果，以及尚未验证的平台或任务。手机尺寸浏览器截图只用于布局对照，原生文件选择、触摸和持久化体验需在对应平台验证。

## 发布桌面稳定版

收到“发布桌面版 vX.Y.Z”后，统一使用 GitHub CLI（`gh`）管理 Release 和跟进 Actions。先用 `gh auth status --hostname github.com` 确认登录。仅要求准备发布时，止于草稿。首次签名配置见[架构笔记](docs/architecture.md#发布)。

1. **整理发布说明。** 核对远端 `main` 目标提交的前端、Tauri 和 Cargo 版本，运行 `bun run check` 和 `bun run test:e2e tests/updates.spec.ts`。将读者可感知的变化写入 Markdown 文件，首版写主要功能、支持平台和安装方式。用 `gh release create "$tag" --draft --target "$sha" --title "hearthread $tag" --notes-file "$notes_file"` 创建草稿；已有同标签草稿时用 `gh release edit "$tag" --notes-file "$notes_file"` 更新正文。
2. **推送标签。** 将 `vX.Y.Z` 指向已验证的提交，用 `git push origin "refs/tags/$tag"` 推送该标签。用 `gh run list` 找到对应标签和提交的[发布工作流](.github/workflows/release.yml)，再用 `gh run watch "$run_id" --exit-status` 等待结果。中断后复用已有运行，可恢复的失败用 `gh run rerun "$run_id" --failed` 重试。若同名标签指向其他提交，停止并报告冲突。
3. **验收发布。** 用 `gh release view --json tagName,url,assets` 确认 Latest 指向本版，再匿名核对安装包下载和 `latest.json` 的版本、说明、双平台下载地址及签名。首版验证首装，后续版本从上一稳定版升级，核对重启后的版本、书架和续读位置。将标签、提交 SHA、Release 和 Actions 链接、实测结果及待验平台写入[验收记录](docs/verification/README.md)。
