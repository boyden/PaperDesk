# 02 · 模块职责与依赖

现状依据：[架构快照及当前源码核对范围](README.md#版本与证据)。请求、编辑和阅读位置模块已原位更新；本次未做浏览器验收。目标拆分见 [优化路线](04-review-and-roadmap.md)。

## 1. 后端模块

下表文件均位于 [app/backend/](../../app/backend/)。

| 模块 | 当前职责 | 主要依赖／持久数据 |
|---|---|---|
| [app.py](../../app/backend/app.py) | 只做装配：创建 `ctx`、生命周期、中间件（`local_only`、MCP `no_cache`）、注册领域错误处理器（D8，把 `DomainError` 映射为原状态码与 `detail`）、按顺序 `include_router`、组装 MCP、挂静态站点；唯一允许 import `routes` 的模块 | `AppContext`、各领域 `router(ctx)` |
| [context.py](../../app/backend/context.py) | `AppContext`：数据目录、`connect()`、进程内锁、设置读写、单篇与 PDF 路径；每实例的 `translation_jobs`、`repair_batches`、`mcp_access`、预览存储；`initialize()` 调 storage 建表与升级 | SQLite、数据目录文件 |
| [shared/](../../app/backend/shared/) | 跨领域纯类型：`errors.py`（`DomainError` 及 11 个子类，每类固定 `code` 与状态）、`export.py`（下载值对象）；不依赖任何领域 | — |
| [library/](../../app/backend/library/) | 文献领域。公开：`service`（文献列表、价值指标、文件夹、批量更新、页面文字、来源、导出分派与 BibTeX）、`rules`（作者/术语编解码、短号校验，纯）、`records`（论文行、唯一新建写入、短号分配，调用方事务内）、`folders`、`pdf_import`（PDF 导入与替换、文件适配）、`readpaper_sources`；另有 `metadata_repair`（Crossref 发现与补全）、`sidebar_order`、`routes` | 写入：`papers`（位置列除外）、`folders`、`folder_order`、`paper_folders`、`paper_short_ids`、`sidebar_order`、`page_text`、`paper_sources`、`readpaper_sources`/`readpaper_migrations` |
| [reading/](../../app/backend/reading/) | 阅读领域，5 个文件：`routes`、`service`（`store_position` 为阅读位置唯一写入、详情、阅读时长与统计、来源记录）、`rules`（位置合法性、选区文字与锚点，纯）、`opening_position`（纯打开策略，ADR 样板）、`pdf`（页面、坐标、渲染清晰度、篇内搜索） | 写入：`reading_activity`、`papers` 阅读位置列 |
| [notes/](../../app/backend/notes/) | 笔记领域：`rules`（纯）、`service`（增删改查、60 步历史、排序、附件、旧文件锚点标记、转换笔记）、`exports`（Markdown/HTML/带标注 PDF/双栏导出）、`routes`（`/api/notes` 与笔记导出报告） | 写入：`notes`、`note_history`、`note_creation_receipts`、`attachments`、`translation_task_notes`* |
| [translation/](../../app/backend/translation/) | 翻译领域：`plans`（审核快照、设置指纹、一次性预览）、`service`（按快照发送、结果、覆盖、对话、历史）、`jobs`（本机逐页任务，线程按实例登记）、`transports`（服务目录含 DeepSeek、协议与凭据注入）、`routes` | 写入：`translations`、`translation_batches`、`translation_jobs`、`translation_job_units`、`chats` 等 |
| [analysis/](../../app/backend/analysis/) | PDF 分析领域：`service`（参考文献匹配、优先分析、图表列表、图表区域）、`jobs` 调度 spawn 进程 `worker`、`cache`、`figures`、`references`、`routes` | 写入：`figure_regions`、分析缓存 `results`/`quarantine` |
| [settings/](../../app/backend/settings/) | 设置与数据管理：`service`（读写设置与按服务密钥、浏览器管理会话、健康检查、备份打包、恢复入口）、`restore`（按 `OWNERS` 交给各领域 `merge_backup_rows` 写入，自身无写 SQL）、`routes` | 设置文件、备份 ZIP |
| [storage/](../../app/backend/storage/) | `schema`（建表与一次性升级，含 `notes.anchor_sha` 等可重复执行的加列）、`schema_upgrades`；不依赖业务领域（所需函数由 `context` 注入） | 一次性升级可写任何表 |
| [integrations/](../../app/backend/integrations/) | 入口适配器，只做转接、检查本入口权限、按领域错误 `code` 映射自己的错误码；业务表只经领域公开模块访问：`mcp/`（读写工具与偏好、阅读器控制、任务、翻译任务）、`extension/`、`readpaper/`；三者互不 import | 自有表：`mcp_operations`、`mcp_tasks`、`mcp_artifacts`、`mcp_reader_commands`、`mcp_translation_tasks`、`mcp_translation_units`、`extension_imports` |

\* 写入所有权以 [07 · D10](07-backend-architecture-style.md) 为准；本表依据 ENG-20261120-016 阶段 J 的所有权检查（另含 `paper_sources` 与分析缓存两表，待 07 页补入）。

依赖规则由 [app/.importlinter](../../app/.importlinter) 的 4 条契约与 `app/tests/backend/test_architecture_sql.py` 守住，均在 `run_qa.py full` 中执行，违反即 QA 失败：业务领域与 storage/shared 不依赖 `integrations`/`app`；storage/shared 不依赖业务领域；只有 `app.py` import `routes`；三个适配器互相独立；领域模块不 import fastapi/starlette、适配器无 `except HTTPException`（D8）；`routes.py` 只用白名单 import 且不含 SQL（D9）；写入只在表的所有者中、阅读位置列只由 reading 更新（D10）；跨领域只 import 各领域 `PUBLIC_MODULES`（D11）；纯规则模块不做 I/O、不读时钟。见 [ENG-20261120-016](../engineering/2026-11-20-016-adr07-implementation.md)。

SQLite 连接由 `AppContext.connect()` 建立，启用外键；共享 `LOCK` 是进程内 `RLock`，并不是跨进程锁。部分写路径没有取得同一把锁，因而不能仅凭这个锁推断所有写入与备份严格串行。SQLite 自身仍承担数据库事务与锁定。

## 2. 前端业务模块

文件位于 [app/web/src/](../../app/web/src/) 下按功能分组（ENG-20261117-018 S3）：`app/` 应用外壳、路由与全局样式，`settings/` 设置页，`library/` 文献库，`notes/` 笔记，`translation/` 查词/翻译/历史，`reader/` 阅读页面与阅读工具，`shared/` 通用 UI/API/i18n，`viewer/` PDF.js 阅读器层；[main.jsx](../../app/web/src/main.jsx) 只挂载 `AppShell`。依赖方向：`app`→其余各组；`reader`→`library`/`notes`/`translation`/`viewer`/`shared`；`library`、`notes`、`translation`→`shared`（`translation` 另用 viewer 坐标适配）；`shared` 不依赖上层。

| 模块组 | 文件入口 | 当前职责与状态归属 |
|---|---|---|
| 应用与页面 | [app/AppShell.jsx](../../app/web/src/app/AppShell.jsx)、[settings/SettingsPanel.jsx](../../app/web/src/settings/SettingsPanel.jsx)、[reader/ReaderPage.jsx](../../app/web/src/reader/ReaderPage.jsx)、`library/EditPaper.jsx`、`library/Discover.jsx` | `AppShell` 编排路由、文献库数据加载、导入与弹窗；`ReaderPage` 持有阅读页业务状态；设置、文献编辑、发现各在自己的文件 |
| 设置 | `settings/` 下 `SettingsPanel.jsx`、`ModelSettings.jsx`（含 DeepSeek 等服务选择）、`TranslationSettings.jsx`、`McpSettings.jsx`、`ExtensionSettings.jsx`、`DataSettings.jsx`、`LanguageSettings.jsx`、`SettingsAdvanced.jsx`、`settingsPagesModel.js` | 七个子页与稳定地址、草稿保护；设置页只依赖 `shared/`，迁移报告由 `AppShell` 注入（ADR-08 E1/E2） |
| 附件与迁移报告 | `notes/AttachmentManager.jsx`、`attachmentModel.js`；`library/ReadPaperMigrationReport.jsx`、`migrationReportModel.js` | 附件归笔记，迁移报告归文献库；`AppShell` 把它们注入到不能直接引用的页面（文献库菜单、设置的数据管理页） |
| 文献库与文件夹 | `library/` 下 `PaperTable.jsx`、`libraryList.js`、`FolderTree.jsx`、`LibraryTools.jsx`、`LibrarySidebarResizer.jsx`、`LibraryActions.jsx`、`ReadingStatusMenu.jsx` | 排序分页、选择、归属、整理与侧栏；全库数据主要由 AppShell 保存。维护动作收入导入/更多菜单，行内状态独立修改；普通论文链接在新标签打开，不与勾选/编辑动作混用 |
| 笔记与资料 | `notes/` 下 `NotesPanel.jsx`、`NotesReview.jsx`、`NoteEditor.jsx`、`noteEditorModel.js`、`noteReviewModel.js`；`reader/ReaderTools.jsx`（资料、阅读统计、深读） | 当前论文和全库复用笔记分类语义；同一保存 ID 的共享编辑器，笔记/标注筛选不改原 kind；本篇笔记面板已从 ReaderTools 移到 `notes/NotesPanel.jsx` |
| 笔记操作头 | `notes/` 下 `NoteControls.jsx`、`noteControlsModel.js`、`note-controls.css` | 本篇/全库共用单行分类与去重数量、分组菜单、条件徽标和浮层筛选；菜单几何与键盘索引在纯模型，浮层经portal覆盖内容、不参与列表排版 |
| 资料草稿 | `shared/` 下 `paperEditModel.js`、`PaperConflictChoices.jsx` | 列表编辑和阅读器资料共用基线/dirty比较、字段冲突选择、`expected_fields` 构造；标签和文件夹按集合比较，重要度/位置不加入整表回写 |
| 路由 | `shared/paperRoutes.js`、`app/usePaperRoute.js`、`app/routeMetadata.js` | History API、UUID/短号路径、页码参数、复制链接；每次打开获取单篇服务端位置决策，不能以暖库缓存替代时钟判断 |
| 选区与翻译 | `shared/selectionActions.js`、`reader/SelectionToolbar.jsx`、`translation/` 下 `SelectionTranslation.jsx`、`selectionTranslation.js` | 跨页选区、动作、卡片生命周期、结果完整性与存为笔记 |
| 查词与翻译入口与来源 | `translation/` 下 `SelectionLookupButton.jsx`、`DictionaryMenu.jsx`、`dictionaryMenuModel.js`；判定在 `shared/selectionActions.js` 的 `selectionIntent` | 浮条只有一个“查词与翻译”入口，本地判定单词/短语查词、句子/长段翻译，每次点击一次调用；结果卡片可切换模式，来源切换仅在结果卡片菜单；禁用原因仍由ActionHint显示 |
| 请求审核 | `translation/UserRequestPreview.jsx`、`shared/requestPreviewActions.js` | 页/全文/问答的可读预览和 Send；查词 `lookup`、选区 `translate_selection` 各有独立显式执行方法 |
| 阅读保存 | `reader/readingProgressSession.js` | 仅真实 PDF 活动产生待保存 revision，串行提交 `/reading-position`；纯页码观察不能自行产生写入 |
| 图表与引文 | `reader/` 下 `FigureCatalog.jsx`、`FigureViewer.jsx`、`figureWindowGeometry.js`、`ReferenceCards.jsx`；`shared/referenceLinks.js` | 目录、校正、浮窗、定位及引文卡片 |
| 阅读控制 | `reader/` 下 `ReaderNavigation.jsx`、`ReadingControls.jsx` | 目录/缩略图/搜索入口、布局与工具控制 |
| 通用 UI | `shared/` 下 `ui.jsx`、`i18n.js`、`locales/en.json` | fetch 封装、Modal/Markdown、界面语言及翻译字典 |

依赖方向按 [08 · ADR](08-app-layout.md) E2：`main` → `app` → 各功能（`reader` 可用 `library`、`notes`、`translation`、`viewer`）→ `shared`；`library`、`notes`、`settings`、`translation` 互不引用（`translation` 只可用 `viewer/CoordinateAdapter.js`），`shared` 不引用任何功能目录。由 `app/tests/web/architecture.test.mjs` 检查全部相对 import 并纳入全量 QA（ENG-20261120-020）。

当前不是集中式全局状态库：页面状态使用 React state/ref，界面语言使用小型外部订阅存储，部分布局/语言/外观偏好保存在浏览器 localStorage。服务端数据是持久事实，前端维护多个本地视图与编辑草稿。修改时应区分草稿、服务端副本和工具临时状态。

## 3. PDF 阅读器分层

```mermaid
flowchart TB
    Reader[ReaderPage：业务状态、笔记、翻译、跳转] --> Document[PdfDocument：业务与阅读器适配边界]
    Document --> Host[PdfViewerHost：React 容器与生命周期]
    Host --> Controller[PdfViewerController：官方 PDF.js Viewer]
    Document --> Selection[SelectionAdapter：浏览器选区与来源片段]
    Document --> Bridge[ReaderBridge：搜索结果与进度]
    Document --> Overlay[OverlayManager：高亮、绘图、框选]
    Document --> Links[InternalLinks：引文内部链接拦截]
    Controller --> Text[TextLayerAdapter：文字层适配]
    Selection --> Coordinates[CoordinateAdapter：持久坐标与显示坐标]
    Overlay --> Coordinates
```

核心边界：

- [PdfViewerHost.jsx](../../app/web/src/viewer/PdfViewerHost.jsx)：React 管理外层容器；PDF.js 管理页面后代 DOM。加载、重试、销毁在这一层连接控制器。
- [ReadingActivity.js](../../app/web/src/viewer/ReadingActivity.js)：Host 安装/卸载的原生意图监听；过滤非可信事件、缩放手势和输入控件，识别滚轮/单指触摸/键盘导航/抓手及滚动条拖动；滚动条须有可信手势和实际视口变化，纯布局scroll不计活动。
- [PdfViewerController.js](../../app/web/src/viewer/PdfViewerController.js)：持有 PDF 文档、Viewer、EventBus、查找与链接服务；管理加载代次、缩放、位置恢复、取消与资源释放。
- [PdfDocument.jsx](../../app/web/src/reader/PdfDocument.jsx)：将现有业务 props 和回调接到阅读器，通过命令式 ref 暴露跳转、查询位置等操作；安装选区、搜索、浮层与引文适配。
- [CoordinateAdapter.js](../../app/web/src/viewer/CoordinateAdapter.js)：保留坐标含义，转换可视页面、PDF 点和浏览器屏幕坐标。
- [InternalLinks.js](../../app/web/src/viewer/InternalLinks.js)：解析 PDF.js 内部目的地，匹配参考文献时开卡片，其他目的地交回 PDF.js 跳转。

阅读观察与阅读活动分开：Controller 的页面/滚动观察负责视口信息，就绪后明确的 `readingActivity` 才上报 `scroll/navigate/selection/annotation/resume`；`PdfDocument` 连接选文和标注意图，Reader 将活动交给 `readingProgressSession`。初始化恢复、缩放、布局和侧栏操作不因为触发页码回调就获得新的实际阅读时间。默认停稳500 ms、最长5000 ms调度由会话模块负责；其单元测试不能证明原生浏览器手势矩阵已经验收。

这一分层值得保留。调整产品交互应优先发生在 Reader/适配层；坐标、PDF 加载资源和 DOM 所有权分别留在现有边界内。

## 4. 后台任务和缓存

| 对象 | 存放位置 | 重启后的行为 |
|---|---|---|
| AI/翻译待确认请求 | `app.PREVIEWS` 内存字典，带过期时间和设置指纹 | 丢失，需要新预览 |
| 元数据补全批次 | `metadata_repair.install` 闭包字典 | 丢失，需要重新准备 |
| 本机翻译任务与段落 | SQLite | 保留；初始化把运行中任务变为暂停、运行中段落变待处理 |
| 本机翻译线程注册表 | `translation_jobs.THREADS` | 丢失；不会靠线程对象自动续跑 |
| 自动图表/参考文献分析结果 | 数据目录下 `analysis-cache.sqlite3`（`backend/analysis/cache.py`），按 PDF 哈希、类型、算法版本和引擎识别 | 保留；可随时删除重建，不进备份 |
| 分析排队与进程 | `AppContext.analysis`（`backend/analysis/jobs.py`）内存队列和单个分析进程 | 丢失；下次请求重新排队 |
| 人工图表修正 | `figure_regions` | 保留，与自动分析结果合并显示 |

本机翻译目前限制同时执行一个任务。图表与参考文献分析由每个应用实例的单个分析进程逐项执行（显式请求优先），接口在完成前返回 202，结果写入该数据目录的 `analysis-cache.sqlite3`，人工修正仍在 `figure_regions`，见 [06 · D3–D5](06-pdf-opening-performance.md#2-决定)。任务与缓存目前各有实现，没有通用任务平台。

## 5. 测试与发布边界

[run_qa.py](../../app/scripts/qa/run_qa.py) 将源码复制到临时目录，复用已安装 Node 依赖，构建后执行所选 Python/JS 套件；Python QA 插件禁止实际 TCP 外发，并将报告写到本机归档。测试代码中也有独立临时库设置。

这些检查分别覆盖 API 行为、纯函数、控制器和适配层；不能单凭它们推断浏览器布局、真实触控板、实际模型服务或端到端性能已通过。具体执行与证据约定见 [测试计划](../TEST_PLAN.md)。
