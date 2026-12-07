# 本地阅读架构与技术选型

## 从开源实现中采用的设计

| 项目与版本依据                                                                                                       | 采用的做法                                                                 | 在 hearthread 的落点                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| [Tauri 2](https://github.com/tauri-apps/tauri) 与 [Vite 配置](https://v2.tauri.app/start/frontend/vite/)             | 各平台复用 React 页面，IPC 处理原生文件操作                                | 独立的 Rust 库入口、移动端入口、按窗口配置的能力与只读资源范围                                                                    |
| [本地优化版 foliate-js 的提交号](../public/foliate/REVISION)                                                         | 复用分章加载、排版分页、长章节切分、固定版式及搜索接口                     | `public/foliate` 固定该提交的阅读视图与两种版式引擎。固定版式使用现代 WebView 自带的可构造样式表                                  |
| [Mozilla PDF.js 示例](https://mozilla.github.io/pdf.js/examples/)                                                    | 独立解析 Worker、按页取 viewport、控制 canvas 尺寸；资源地址按应用来源解析 | 挂载可见的一页或两页，高 DPI 绘制有像素预算。并行生成文字层，重绘取消旧任务，关闭时销毁 loading task                              |
| [react-markdown](https://github.com/remarkjs/react-markdown) 与 [remark-gfm](https://github.com/remarkjs/remark-gfm) | 语法树生成 React 元素，GFM 扩展表格等语法                                  | 读取独立文档，跳过原始 HTML；锚点在阅读层定位，用户点击外链后交由平台打开                                                         |
| [shadcn/ui](https://ui.shadcn.com/docs/components/radix/dialog)                                                      | 在仓库内维护组件源码，复用 Radix 的焦点管理与键盘交互                      | Button 和 Slider 在 `src/ui/` 中维护。外观通过同一组按钮选择固定主题或跟随系统，字号与行距控件使用 Radix Slider。书库使用原稿图标 |
| [rusqlite](https://github.com/rusqlite/rusqlite)                                                                     | 在 Rust 层使用随应用打包的 SQLite                                          | 参数化 SQL、WAL、FULL 同步、每批变更使用一个事务                                                                                  |

Bun 和 Cargo 分别通过 `bun.lock` 和 `Cargo.lock` 锁定依赖版本。Bun 版本在 `package.json` 的 `packageManager` 中指定，CI 按此版本执行冻结安装。项目级 `.npmrc` 指定公共注册表，保证本地和 CI 使用同一依赖来源。React 19、TypeScript 7、Tailwind CSS 4、Vite 8、PDF.js 6 和 Tauri 2 组成首版技术栈。生产资源随安装包分发，阅读引擎、CMap、字体和解码器均可离线加载。

## 阅读页面布局

页面布局使用全书库的本地偏好，初始为单屏。阅读视口宽度至少 720 CSS 像素且高度至少 500 CSS 像素时提供双屏。手机横竖屏和较窄的平板分屏窗口使用单屏，恢复宽屏后重新应用已保存的布局。EPUB 在同一个阅读视图中重排并以 CFI 续读。流式正文通过列数和栏宽控制分页，固定版式在打开前设置跨页方式，阅读中切换时由引擎按书脊顺序重新配对。[foliate-js 分页实现](https://github.com/readest/foliate-js/blob/fd05acdeb0a1dc16752d252bbb4bf6971e175450/paginator.js) · [固定版式实现](https://github.com/readest/foliate-js/blob/fd05acdeb0a1dc16752d252bbb4bf6971e175450/fixed-layout.js)

底部工具栏统一显示从 1 开始的全书页码，双页显示可见页范围。固定版式读取当前显示的原页。流式版式累计当前字号、行距和视口下的实际排版栏数；跳过未读章节时，复用同一分页器在屏幕外按需补测之前的章节或分块。排版变化后重新计数，续读仍使用原有正文定位。正文和页边空白共用滚轮翻页逻辑，目录面板独立滚动。[foliate-js 分栏计数](https://github.com/readest/foliate-js/blob/fd05acdeb0a1dc16752d252bbb4bf6971e175450/paginator.js#L1336-L1344)

EPUB 目录使用书内导航条目和目标地址，包括指向同一文件内不同小节的锚点。没有目录的书按书脊顺序导航。EPUB 与 Markdown 的阅读记录同时保存正文位置和目录序号，供同一屏含有多个标题时恢复选中项。双页跨章时，从两个可见页面中定位所选目录锚点并保存它的 CFI。

PDF 使用 PDF.js 6.5.438 的 legacy 主模块和 Worker。每个原页提供自己的页面尺寸、画布、文字层和按缩放比例重绘的回调，由固定版式 EPUB 使用的布局引擎负责摆页、缩放与翻页。PDF 始终按整页缩放。纸面使用阅读主题的底色，浅色主题将原页与纸色正片叠底，墨夜将反相后的原页与纸色滤色。主题切换保留现有画布和文字层。双屏从第 1、2 页开始配对，目录、搜索和续读保留原始页码。画布在 PDF.js 注册嵌入字体的主文档完成绘制后移入页内，文字层与画布使用相同缩放比例。相邻页可在原页可见时完成预绘。画布和文字层就绪后才开始切换，两页跨页一起提交。缩放改变、页框释放或关书会取消对应任务。固定版式重新配对跨页时同时保留页组及所选的左页或右页，内置脚本在刷新引擎时应用这项修正。[固定版式页面回调](https://github.com/readest/foliate-js/blob/fd05acdeb0a1dc16752d252bbb4bf6971e175450/fixed-layout.js#L788-L815) · [PDF.js 页面绘制](https://mozilla.github.io/pdf.js/examples/)

Markdown 用 react-markdown 10.1.0 和 remark-gfm 4.0.1 将原文转成内存中的被动 XHTML 章节，目录指向一至六级标题。显示、搜索和书内链接使用同一份内容。单屏、双屏、正文字体、行距与翻页复用流式 EPUB 分页器，长文使用引擎的章节切分。续读用首个可见字符在全文中的相对位置，并记录同屏选中的目录项。内置书和导入书均通过同一阅读器打开原件。流式分页容器按两个 CSS 像素的倍数对齐，单页和双页的列宽都落在整数像素上，跨章翻页保持相同的正文起点。交互稿复用同版本的分页器。[章节分页](https://github.com/readest/foliate-js/blob/fd05acdeb0a1dc16752d252bbb4bf6971e175450/paginator.js) · [阅读视图的版式选择](https://github.com/readest/foliate-js/blob/fd05acdeb0a1dc16752d252bbb4bf6971e175450/view.js#L265-L273)

书内搜索复用 foliate-js 的文字匹配器。EPUB 与 Markdown 由命中范围取得章节和 CFI，PDF 从每页的文字项取得起止偏移，定位时映射到 PDF.js 绘制的文字层。PDF 优先使用书签章节，缺少书签时使用原页码。面板按章节汇总当前显示的结果，最多列出 150 处。选中的范围通过所在页面的 CSS Custom Highlight 绘制，重排或重绘后重新定位。[文字匹配实现](../public/foliate/search.js) · [引擎版本](../public/foliate/REVISION)

正文和页边共用滚轮手势状态。wheel-gestures 2.3.0 读取浏览器的惯性标记，在缺少标记时按采样速度估算手势边界。轻滚即可翻一屏，持续滚动时固定主轴，惯性尾段不再翻页。触屏按单指的屏幕坐标计算位移，超过点击抖动范围即可横滑、竖滑或斜滑翻页，拖回起点可取消。独立输入保留顺序，同向连翻可提前结束前一段动画，反向输入可直接退回原页。[滚轮手势识别实现](https://github.com/xiel/wheel-gestures/blob/v2.3.0/src/wheel-gestures/wheel-gestures.ts)

PDF 和固定版式 EPUB 复用引擎的页面预绘与平移。流式 EPUB 和 Markdown 在已排好的分栏内移动可视位置，翻过书写方向边界时，用独立网格排好目标章节，旧章节的 iframe 在原网格内保持可见。横排与竖排交界处在松手或按键确认后同帧交接，从而保留两种书写方向各自的正文起点。拖动仅预览；翻页落定后更新页码、目录及续读位置。键盘和滚轮的完整平移为 160 毫秒，松手按剩余距离收尾，系统减少动态效果时直接切换。独立交互稿与应用共用翻页和触摸处理。引擎修订由 `public/foliate/REVISION` 记录。[相邻页预绘与提交](https://github.com/readest/foliate-js/blob/fd05acdeb0a1dc16752d252bbb4bf6971e175450/fixed-layout.js#L1751-L1804) · [PDF.js 页面绘制](https://mozilla.github.io/pdf.js/examples/)

## 界面语言

项目按语言维护翻译资源，使用 i18next 27.2.7 处理插值和复数。英文和简体中文词典随前端打包，首次打开固定为英文。React 已订阅书库偏好，切换时复用这条更新路径。读者偏好提交后更新翻译语言、文档语言和窗口标题。启动和恢复 ZIP 备份共用同一份偏好。[i18next](https://github.com/i18next/i18next)

新增界面文案时同步维护 `src/i18n/en.json` 和 `src/i18n/zh-CN.json`，按钮、无障碍名称、通知和错误使用相同的翻译入口。数量用 `count` 选择复数形式，带书名或文件名的消息使用命名占位符。书籍正文、目录、元数据和用户命名保留原文，首次启动显示空书库，分类筛选仅有「全部分类」。直接导入时书籍可以不指定分类。Rust 返回的已知书库操作错误在 IPC 适配器中翻译。

## 读写路径

`LibraryFiles` 通过 Tauri IPC 读写本地书库。书目和阅读位置各有独立修订号，SQLite 通过外键和事务保证书籍删除、批量编辑和续读写入的一致性。

```text
library/
  library.sqlite3        书目、阅读位置、全局配置
  objects/<sha256>       原文件与导入字体
```

`books` 保存书名、作者、分类、格式、原件摘要和封面定位，`reading_state` 以书籍 ID 为主键并引用书目，保存最近阅读时间、进度和原文位置。`library_config` 固定一行，保存全局偏好、有序分类名及其修订号。分类改名或撤销可与成员更新一起提交。自定义字体引用与书目进入同一份 SQLite 快照。新库使用 `library.sqlite3`，旧版数据库和 ZIP 不参与初始化。

书墙和列表按每页 24 本查询。SQLite 在同一读事务内计算筛选总数，并通过 `ORDER BY … LIMIT … OFFSET …` 返回请求的页。排序以书籍 ID 消除相同排序值的歧义。书墙在接近底部时追加下一页，列表在翻页时替换当前页。书名使用 ICU4X 的中文和英文排序规则。搜索匹配统一空白并转换小写的书名、作者及原名。阅读器深链按 ID 单独查询。[SQLite 分页测试](https://github.com/sqlite/sqlite/blob/master/test/limit.test) · [rusqlite 事务实现](https://github.com/rusqlite/rusqlite/blob/43326c07c018323d9c0ed0b7cd68c35f5b9a3c28/src/transaction.rs) · [ICU4X 2.4.1 排序实现](https://github.com/unicode-org/icu4x/tree/3d5634b4091910082a0ef19ac96e47a65cb10a85/components/collator)

EPUB 导入复用阅读引擎已解析的清单和 ZIP 中央目录。读取封面条目的本地头后，把数据偏移、压缩长度、原始长度、压缩方式和 MIME 类型记入书目。书架请求封面时，Rust 打开原件、定位到该范围，直接读取存储条目或使用 flate2 解压 DEFLATE 条目。解压输入和输出均限制为 32 MiB，前端释放生成的 Blob URL。支持 JPEG、PNG、WebP 和 GIF，缺少可用图片时显示排版封面。此方案以原件为唯一图片来源，省去每次导入和备份的图片副本。[EPUB 资源解析](../public/foliate/epub.js) · [zip.js 条目读取实现](https://github.com/gildas-lormeau/zip.js/blob/master/lib/core/zip-reader.js) · [封面读取实测](verification/README.md#2026-年-12-月-4-日--epub-封面读取耗时)

导入 Markdown 时用与阅读器相同的 remark-parse 11.0.0 和 remark-gfm 4.0.1 解析文档。首个顶层节点为一级标题时，mdast-util-to-string 4.0.0 提取可见文字作为书名。其他文档按去掉扩展名的文件名命名。书墙和列表共用文字封面，统一使用燕麦米底色（#DCCDB2）和墨色标题，标题按封面宽度排版，最多三行。封面直接从书目绘制，备份和续读沿用原件。[Markdown 解析器](https://github.com/remarkjs/remark/blob/de740c7d52c0278bbc36d8eac218ab74995c6420/packages/remark-parse/lib/index.js) · [标题文本提取](https://github.com/syntax-tree/mdast-util-to-string/blob/ac06283ba35bb8b6a0065343a4038e5fe91e3c87/lib/index.js)

导入 PDF 时复用 PDF.js 6.5.438 的同一个文档读取署名并绘制首页。缩略图沿用页面旋转和比例，宽度最多 320 像素，高度最多 640 像素。Rust 使用纯 Rust 的 image-webp 0.2.5 将像素编码为 WebP，写入系统应用缓存目录的 `covers/<原件 SHA-256>.webp`。临时文件在同目录原子替换，已有缓存可直接通过原生资源协议加载。缓存缺失或图片无法解码时，书库按需从原件重建，同一原件的并发请求共用一次绘制。原件彻底删除时清理对应缩略图。备份只携带原件和书目，恢复后重新生成封面。无法读取的 PDF 仍显示排版封面。[PDF.js 缩略图实现](https://github.com/mozilla/pdf.js/blob/v6.5.438/web/pdf_thumbnail_view.js) · [WebP 编码器实现](https://github.com/image-rs/image-webp/blob/a82237884975794e69cdeee16226ab0c7be20c6c/src/encoder.rs)

桌面设置从原生适配器读取当前书库路径，通过 Tauri Opener 打开该目录。主窗口的打开路径权限仅覆盖 `$APPDATA/library`。移动端显示应用私有目录。

1. 导入先识别类型。EPUB 读取元数据和封面定位。PDF 使用 PDF.js 6.5.438 的 `getMetadata()` 按原顺序读取 XMP 的 `dc:creator`，没有有效署名时读取文档属性 `Author`。作者缺失或元数据无法读取时，书目作者留空。原生适配器以 2 MiB 分块发送文件。Rust 校验偏移、累计长度和摘要，并在同一文件系统内发布临时文件。[PDF.js 元数据示例](https://github.com/mozilla/pdf.js/blob/master/examples/node/getinfo.mjs)
2. 所有原件就绪后，书目变更在单个事务中提交。相同内容共享文件。中断发生在索引提交前时，已发布的对象可能暂时没有引用，已提交的书目仍然有效。
3. `reading_state` 记录每本书的续读位置。EPUB 使用 CFI，PDF 使用页码，Markdown 使用相对正文位置。应用合并密集定位事件，退出阅读时等待最终记录提交。
4. 每次提交携带上次读取的版本。SQLite 通过条件更新检测过期写入，并回滚整批变更。删除书籍时先记录 8 秒撤销截止时间。到期后，原生存储在写事务内删除书目和阅读位置，检查其原件是否还被其他书籍或自定义字体引用，再清除无引用的文件并提交。若清理中断，待删除记录随事务回滚，应用重试时跳过已移除的文件。重新打开书库会继续处理到期记录。恢复先验证数据库及其引用对象，再把书目、进度和设置合并提交。
5. 可通过同一接口扩展远端适配器。S3 版本需要定义读者身份、索引发布、并发冲突策略、离线重试与删除回收。当前 SQLite 文件及其活动 WAL 由本地进程管理，整库备份提供一致的跨设备传输入口。

整库导出通过 SQLite 的 `VACUUM INTO` 生成独立的 `library.sqlite3`，其中包含导出时已提交到 WAL 的记录。导出时先从快照副本中移除待删除书籍及其阅读位置。ZIP 同时保存该快照引用的 `objects/<sha256>` 原件与字体。恢复时以只读方式检查 SQLite 应用标识、架构版本和完整性，再按书籍标识合并。单本导出保留原文件名，多选导出把原件放入 ZIP。[SQLite 快照语义](https://sqlite.org/lang_vacuum.html#vacuuminto) · [rusqlite 0.43.0 的在线备份说明](https://github.com/rusqlite/rusqlite/blob/43326c07c018323d9c0ed0b7cd68c35f5b9a3c28/src/backup.rs)

## 界面来源与维护

视觉依据是 `docs/design/v0.1/index.html` 的最终交互稿。重建脚本引用工作区未提供的上一版原稿。应用从完整 HTML 提取实际字体、封面艺术、印刷图形、图标与层叠样式。运行 `node scripts/design-assets.mjs` 从交互稿和 `sample-books.js` 重建资源、书目与 EPUB。Markdown 原件保存在 `public/samples/notes.md`。运行 `node scripts/sample-pdf.mjs` 将 `scripts/samples/architecture/` 中的正文和插图打印为 A5 PDF。

`src/reader/BookView.tsx` 管理阅读视图的打开和释放，将章节内交互传给应用，按文件格式恢复阅读位置。React 组件控制真实交互与持久化。原稿 CSS 作为独立静态资源加载，避免构建器重新计算颜色和子像素值。Tailwind 用于额外操作界面，保留设计稿的默认样式。PDF、Markdown 和设置使用动态导入。书内内容只进入对应渲染器。EPUB 章节带独立内容安全策略；HTML 事件属性和活动内容在创建阅读文档前移除。

设置预览、样章、Markdown 和 EPUB 共用正文字体栈。交互稿中的 `reading-fonts.json` 按衬线、无衬线列出候选系统字体，菜单按设备可用性显示。打开排版面板时，应用按需加载 Fontkitten，从书库中的字体文件读取家族名，在字体菜单和设置页的导入行显示。开发服务启动时预构建 Fontkitten，以便首次打开排版面板时即可加载。原生字体选择器按 OTF、TTF 和 WOFF2 扩展名筛选，应用在入库前校验文件头并用浏览器解码字体。导入字体通过 `FontFace` 注册到主文档和 EPUB 章节。SQLite 书库记录保存字体类别、所选字体和已导入字体的对象键。

## 配置和工具经验

- Git 通过 Husky 在提交前运行 `bun run check`。构建和提交共用 tsrs 类型检查。Oxfmt 保留按原文拼接的交互稿片段和提取资源，Oxlint 检查这些片段时允许其他片段引用顶层声明。第三方 EPUB 运行时和生成的平台工程由各自的更新流程维护。

- `src-tauri/tauri.conf.json` 管理系统目标、桌面窗口与 CSP；`capabilities/default.json` 限制原生能力。导出原件通过系统保存对话框取得目标。开发与验收书库使用不同的应用标识。
- WKWebView 18.6 缺少新版 PDF.js 默认构建用到的 Map 方法。主模块与 Worker 统一采用同版本的 legacy 构建，自带所需兼容层。解码器路径使用绝对应用 URL，由主页面代读资源。
- 浏览器验收使用独立的 `.qa-dist` 生产构建，避免开发服务器热更新或同时打包原生应用中断测试。Playwright 通过测试专用 IPC 驱动 Rust 书库，每个测试分配独立目录。截图比较等待网络和字体就绪。
- macOS、Windows 共用 Tauri 桌面入口。iOS 工程由 Tauri CLI 生成。当前主机缺少 Android SDK/NDK，Android 工程按锁定的 [Tauri CLI 模板](https://github.com/tauri-apps/tauri/tree/9319e539f34237035cb4693bed9246660bc0a926/crates/tauri-cli/templates/mobile/android) 展开，保留官方 Gradle wrapper、Kotlin 桥接和本项目图标。在完整 SDK 环境可运行 `bun run tauri android init` 重新生成。
- 本地原文件与数据库在同一书库下，整库 ZIP 的创建和展开会占用与备份大小相关的内存。字体与开源许可随应用打包，构建脚本从已安装的生产依赖中提取第三方许可清单。

更新优化版 EPUB 引擎时，可执行 `node scripts/vendor-epub.mjs ../foliate-js`。脚本读取指定仓库 HEAD 的已提交文件，保存提交号到 `public/foliate/REVISION`。打包副本中的注释只描述引擎行为。升级后应复测固定版式、长章节、选词、跳转及阅读位置恢复。

## 桌面软件更新

桌面端沿用 GitHub Releases 分发。首版按现有构建矩阵支持 Apple Silicon macOS 和 x64 Windows，使用 Tauri 2 官方 updater 检查稳定版、下载整包并验签。Handy 将固定的 `releases/latest/download/latest.json` 和公钥一起编入客户端；SpeakoFlow 等待平台任务结束后，用即将发布的文件验证签名，再提交一份完整清单。hearthread 采用这两种做法，一个公开的 Release 即可同时服务首次安装和后续升级。[Handy 配置](https://github.com/cjpais/Handy/blob/81acb85ccc0a08e920e00264edb0c32a08213066/src-tauri/tauri.conf.json) · [SpeakoFlow 发布工作流](https://github.com/AbhishekBarali/SpeakoFlow/blob/5a79218e4dce291c08ed5a07848413c63c416207/.github/workflows/updater-manifest.yml) · [Tauri Updater](https://v2.tauri.app/plugin/updater/)

### 发布

1. 推送形如 `v0.1.1` 的稳定版标签触发 `.github/workflows/release.yml`。核对标签、Tauri、Cargo 和前端包的版本一致。为同一标签创建一个草稿，使用固定提交的 `tauri-action` 构建正式安装包，桌面构建打开 `bundle.createUpdaterArtifacts`。首个带更新器的版本由用户手动安装。[tauri-action 发布参数](https://github.com/tauri-apps/tauri-action/blob/1deb371b0cd8bd54025b384f1cd735e725c4060f/README.md)
2. Apple Silicon 用户用 DMG 首装，应用保留 `bundle.macOS.signingIdentity` 的本地 ad-hoc 签名，当前版本未经 Apple 公证。Windows x64 用户用未做 Authenticode 签名的 NSIS 安装包首装。从 GitHub 下载后，macOS 首次打开可能提示无法验证开发者，Windows 可能提示发布者未知。应用内更新使用 macOS 的 `.app.tar.gz` 或 Windows 的 `-setup.exe`，两个产物分别由同一把 Tauri 私钥签名，客户端用内置公钥验签。[更新包及签名](https://v2.tauri.app/plugin/updater/)
3. 使用 `tauri-action` 自带的清单生成和上传能力。发布草稿前核对 `latest.json` 中的版本、更新说明、发布日期，以及 `darwin-aarch64` 和 `windows-x86_64` 各自固定到该标签的下载 URL 和签名内容。用客户端公钥核验草稿中对应包的实际字节及签名版本，两个平台都通过后才将草稿发布为 Latest。发布失败可在原草稿重试，预发布和移动端单独发版都不移动桌面稳定版入口。
4. 客户端的固定入口为 `https://github.com/Easekind/hearthread/releases/latest/download/latest.json`，前提是发布资产允许匿名下载。Rust updater 2.14.1 支持 `requireSignedVersion`，仓库所用的 Tauri CLI 2.12.6 可将版本写入签名。客户端启用该校验，并沿用仅接受更高版本的默认策略。已安装用户遇到有缺陷的版本时，发布更高补丁号的修正版。[updater 2.14.1 配置](https://github.com/tauri-apps/plugins-workspace/blob/128190689dbe59b59d344e01bf07b00862aa3791/plugins/updater/src/config.rs) · [CLI 2.12.6 签名实现](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.12.6/crates/tauri-cli/src/helpers/updater_signature.rs)

首次发布前使用 `bun run tauri signer generate -w <密钥路径>` 在仓库外生成并备份密钥。将生成的 `.pub` 文件内容写入仓库 Actions 变量 `TAURI_UPDATER_PUBLIC_KEY`，私钥内容和口令分别写入 secrets `TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。发布构建将公钥嵌入客户端。本地验证使用独立测试密钥，以 `tauri build --config` 覆盖 `plugins.updater.pubkey` 和测试清单地址。

发布任务使用工作流自身的 `GITHUB_TOKEN` 读写草稿资产。平台任务依次合并清单。发布前读取同一标签的 Release 草稿正文，写入清单的 `notes` 字段，并将资产地址转换成该标签下的公开下载链接。读者点击「查看更新」即可在下载前阅读这份说明。

### 客户端与验收

桌面应用每次冷启动，在主界面可交互后通过原生 updater 异步检查一次稳定版。书库加载、打开书籍和续读都可与检查同时进行。切换页面或重新打开设置复用本次检查结果。已是最新版时保持界面安静；断网、超时或清单不可用时，在「设置 → 关于与更新」记录本次检查失败并提供重试。版本号从 Tauri 的 `getVersion()` 读取。

发现新版时，书库顶栏下方显示一条可关闭的提示，例如「hearthread 0.2.0 可用」，附「查看更新」和「稍后」。如果检查完成时读者已经打开正文，返回书库时再显示提示。选择「稍后」后，本次启动仍可从「关于与更新」查看该版本。读者查看更新说明后可下载，界面显示进度，验签通过后提供「安装并重启」。阅读器返回书库前提交阅读位置，安装与重启经过同一条书库写入队列。插件权限限定到桌面主窗口。

GitHub 分发的 Android APK 可在设置中提供发布页入口，由浏览器下载并由系统确认安装；正式包固定应用 ID、沿用发布签名、递增 `versionCode`。若后续上架 Google Play，由商店管理该渠道的更新。iOS 测试版通过 TestFlight，正式版通过 App Store；公开渠道就绪后再展示对应入口。[Android 更新条件](https://developer.android.com/google/play/app-updates) · [TestFlight](https://developer.apple.com/testflight/)

交互稿可用 `docs/design/v0.1/index.html?update=available` 预览书库提示与下载、确认操作。用隔离的测试发布入口和测试密钥，在两个桌面平台分别首装 N、导入真实书籍、翻页并退出。提供 N+1 后重启应用，验证无须进入设置即可看到版本提示，完成升级后核对版本、书架、原件和续读位置。另测检查未完成即进入阅读、选择「稍后」后返回书库、同版本、断网和超时，确认均可正常阅读且一次启动只自动检查一次。覆盖下载中断、错误签名、签名版本不符，以及一个平台缺包时草稿无法发布。将实际平台和观察结果记入验收记录。

## 默认书库

新书库有三本未读书。EPUB《瓦尔登湖（节选）》选自前八章，每章取前十六个完整段落或该章全文，中文标题用于目录，正文保留英文。PDF《建筑的七盏明灯（节选）》收录导言、牺牲之灯、真实之灯与原版四幅图。Markdown《论语》收录全二十篇，保留转录数据的许可说明。所有原件随应用离线分发。[《瓦尔登湖》底本](https://www.gutenberg.org/ebooks/205) · [《建筑的七盏明灯》底本](https://www.gutenberg.org/ebooks/35898) · [《论语》转录数据](https://github.com/chinese-poetry/chinese-poetry/tree/master/论语)
