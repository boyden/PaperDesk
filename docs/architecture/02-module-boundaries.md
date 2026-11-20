# 02 · 模块职责与依赖

现状依据：[架构快照及当前源码核对范围](README.md#版本与证据)。请求、编辑和阅读位置模块已原位更新；本次未做浏览器验收。目标拆分见 [优化路线](04-review-and-roadmap.md)。

## 1. 后端模块

下表文件均位于 [app/backend/](../../app/backend/)。

| 模块 | 当前职责 | 主要依赖／持久数据 |
|---|---|---|
| [app.py](../../app/backend/app.py) | 只做装配：创建 `ctx`、生命周期、中间件（`local_only`、MCP `no_cache`）、按顺序 `include_router`、组装 MCP（`mcp_access.build`）、最后挂静态站点；唯一允许 import 各 `routes` 模块的地方，无 `install()` | `AppContext`、各领域 `router(ctx)` |
| [context.py](../../app/backend/context.py) | `AppContext`：数据目录、`connect()`（启用外键、注册 SQLite 函数）、进程内锁、设置读写、单篇与 PDF 路径；每个实例自己的 `translation_jobs`（线程登记）、`repair_batches`、`mcp_access`、预览存储；`initialize()` 调用 storage 建表与升级 | SQLite、数据目录文件 |
| [library/](../../app/backend/library/) | 文献领域：`records`（行读取、`new_paper_row`/`insert_paper` 唯一新建写入、条件更新、搜索、批量更新）、`ids`、`authors`、`terms`、`folders`、`sidebar_order`、`pdf_import`、`metadata_repair`、`exports`（BibTeX/引用/库导出）、`page_text`、`readpaper_sources`（旧库来源与转换台账） | `papers`、`paper_folders`、`folders`、`folder_order`、`page_text`、`paper_short_ids`、`readpaper_sources`/`readpaper_migrations` |
| [reading/](../../app/backend/reading/) | 阅读领域：`service`（`store_position` 为阅读位置唯一写入、单篇详情）、`positions`（合法性与证据）、`opening_position`（纯打开策略，不取钟、不读写库）、`activity`（阅读时长与统计）、`pdf_pages`、`pdf_coordinates`、`selection_text`、`selection_anchors`（选区 `rects`/`segments`，翻译也使用） | `papers` 位置列、PDF 页面 |
| [notes/](../../app/backend/notes/) | 笔记领域：`rules`（纯规则，不 import sqlite3/fastapi、不取钟）、`service`（增删改、60 步历史、撤销/重做、排序、附件、转换笔记写入；写 `notes` 的 SQL 只在此处）、`exports`（标注与双栏导出）、`routes` | `notes`、`note_history`、`attachments` |
| [translation/](../../app/backend/translation/) | 翻译领域：`plans`（审核快照、设置指纹、一次性预览）、`runs`（按快照发送、保存结果、覆盖与对话）、`jobs`（本机逐页任务，线程按实例登记）、`history`、`transports`（引擎协议、凭据注入、响应解析） | 翻译任务/段落表、`translations`、`chats` |
| [analysis/](../../app/backend/analysis/) | PDF 分析领域（ENG-20261120-004）：`jobs` 调度 spawn 分析进程 `worker`，结果写 `cache`；`figures`、`references` | 分析缓存库 |
| [settings/](../../app/backend/settings/) | 设置与数据管理：`admin`（浏览器管理会话）、`restore`（备份合并恢复，经 library 新建写入）、`routes` | 设置文件、备份 ZIP |
| [storage/](../../app/backend/storage/) | `schema`（建表与一次性升级，`initialize()` 中调用位置不变）、`schema_upgrades`；不依赖任何业务领域（作者转换函数由 `context` 传入） | 全部表结构 |
| [integrations/](../../app/backend/integrations/) | 入口适配器，只做转接并检查本入口权限，业务表只经领域函数访问：`mcp/`（工具、读写、阅读器控制、任务、翻译任务）、`extension/`（浏览器扩展配对与导入）、`readpaper/`（ReadPaper 导入、标注转换、迁移报告）；三者互不 import | 自有表：`mcp_operations`、`mcp_tasks`、`mcp_artifacts`、`mcp_reader_commands`、`mcp_translation_tasks`、`mcp_translation_units`、`extension_imports` |

依赖规则由 [app/.importlinter](../../app/.importlinter) 的 4 条契约与 `app/tests/test_architecture_sql.py` 守住，均在 `run_qa.py full` 中执行，违反即 QA 失败：业务领域与 storage 不依赖 `integrations`/`app`；storage 不依赖业务领域；只有 `app.py` import `routes`；三个适配器互相独立；`routes.py` 不含 SQL；适配器只访问自有表；纯规则模块不做 I/O。见 [ENG-20261120-016](../engineering/2026-11-20-016-adr07-implementation.md)。

SQLite 连接由 `AppContext.connect()` 建立，启用外键；共享 `LOCK` 是进程内 `RLock`，并不是跨进程锁。部分写路径没有取得同一把锁，因而不能仅凭这个锁推断所有写入与备份严格串行。SQLite 自身仍承担数据库事务与锁定。

## 2. 前端业务模块

文件位于 [app/web/src/](../../app/web/src/) 下按功能分组（ENG-20261117-018 S3）：`app/` 应用装配与设置，`library/` 文献库，`notes/` 笔记，`translation/` 查词/翻译/历史，`reader/` 阅读页面与阅读工具，`shared/` 通用 UI/API/i18n，`viewer/` PDF.js 阅读器层；[main.jsx](../../app/web/src/main.jsx) 只挂载 `AppShell`。依赖方向：`app`→其余各组；`reader`→`library`/`notes`/`translation`/`viewer`/`shared`；`library`、`notes`、`translation`→`shared`（`translation` 另用 viewer 坐标适配）；`shared` 不依赖上层。

| 模块组 | 文件入口 | 当前职责与状态归属 |
|---|---|---|
| 应用与页面 | [app/AppShell.jsx](../../app/web/src/app/AppShell.jsx)、[app/SettingsPanel.jsx](../../app/web/src/app/SettingsPanel.jsx)、[reader/ReaderPage.jsx](../../app/web/src/reader/ReaderPage.jsx)、`library/EditPaper.jsx`、`library/Discover.jsx` | `AppShell` 编排路由、文献库数据加载、导入与弹窗；`ReaderPage` 持有阅读页业务状态；设置、文献编辑、发现各在自己的文件 |
| 文献库与文件夹 | `library/` 下 `PaperTable.jsx`、`libraryList.js`、`FolderTree.jsx`、`LibraryTools.jsx`、`LibrarySidebarResizer.jsx`、`LibraryActions.jsx`、`ReadingStatusMenu.jsx` | 排序分页、选择、归属、整理与侧栏；全库数据主要由 AppShell 保存。维护动作收入导入/更多菜单，行内状态独立修改；普通论文链接在新标签打开，不与勾选/编辑动作混用 |
| 笔记与资料 | `notes/` 下 `NotesPanel.jsx`、`NotesReview.jsx`、`NoteEditor.jsx`、`noteEditorModel.js`、`noteReviewModel.js`；`reader/ReaderTools.jsx`（资料、阅读统计、深读） | 当前论文和全库复用笔记分类语义；同一保存 ID 的共享编辑器，笔记/标注筛选不改原 kind；本篇笔记面板已从 ReaderTools 移到 `notes/NotesPanel.jsx` |
| 笔记操作头 | `notes/` 下 `NoteControls.jsx`、`noteControlsModel.js`、`note-controls.css` | 本篇/全库共用单行分类与去重数量、分组菜单、条件徽标和浮层筛选；菜单几何与键盘索引在纯模型，浮层经portal覆盖内容、不参与列表排版 |
| 资料草稿 | `shared/` 下 `paperEditModel.js`、`PaperConflictChoices.jsx` | 列表编辑和阅读器资料共用基线/dirty比较、字段冲突选择、`expected_fields` 构造；标签和文件夹按集合比较，重要度/位置不加入整表回写 |
| 路由 | `shared/paperRoutes.js`、`app/usePaperRoute.js`、`app/routeMetadata.js` | History API、UUID/短号路径、页码参数、复制链接；每次打开获取单篇服务端位置决策，不能以暖库缓存替代时钟判断 |
| 选区与翻译 | `shared/selectionActions.js`、`reader/SelectionToolbar.jsx`、`translation/` 下 `SelectionTranslation.jsx`、`selectionTranslation.js` | 跨页选区、动作、卡片生命周期、结果完整性与存为笔记 |
| 查词入口与来源 | `translation/` 下 `DictionaryLookupButton.jsx`、`DictionaryMenu.jsx`、`dictionaryMenuModel.js` | 浮条只有一个显式书本查词动作，来源切换仅在结果卡片菜单；旧split分支与独立箭头已移除，禁用原因仍由ActionHint显示 |
| 请求审核 | `translation/UserRequestPreview.jsx`、`shared/requestPreviewActions.js` | 页/全文/问答的可读预览和 Send；查词 `lookup`、选区 `translate_selection` 各有独立显式执行方法 |
| 阅读保存 | `reader/readingProgressSession.js` | 仅真实 PDF 活动产生待保存 revision，串行提交 `/reading-position`；纯页码观察不能自行产生写入 |
| 图表与引文 | `reader/` 下 `FigureCatalog.jsx`、`FigureViewer.jsx`、`figureWindowGeometry.js`、`ReferenceCards.jsx`；`shared/referenceLinks.js` | 目录、校正、浮窗、定位及引文卡片 |
| 阅读控制 | `reader/` 下 `ReaderNavigation.jsx`、`ReadingControls.jsx` | 目录/缩略图/搜索入口、布局与工具控制 |
| 通用 UI | `shared/` 下 `ui.jsx`、`i18n.js`、`locales/en.json` | fetch 封装、Modal/Markdown、界面语言及翻译字典 |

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

[run_qa.py](../../app/scripts/run_qa.py) 将源码复制到临时目录，复用已安装 Node 依赖，构建后执行所选 Python/JS 套件；Python QA 插件禁止实际 TCP 外发，并将报告写到本机归档。测试代码中也有独立临时库设置。

这些检查分别覆盖 API 行为、纯函数、控制器和适配层；不能单凭它们推断浏览器布局、真实触控板、实际模型服务或端到端性能已通过。具体执行与证据约定见 [测试计划](../TEST_PLAN.md)。
