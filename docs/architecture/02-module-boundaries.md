# 02 · 模块职责与依赖

现状依据：[架构快照及当前源码核对范围](README.md#版本与证据)。请求、编辑和阅读位置模块已原位更新；本次未做浏览器验收。目标拆分见 [优化路线](04-review-and-roadmap.md)。

## 1. 后端模块

下表文件均位于 [app/backend/](../../app/backend/)。

| 模块 | 当前职责 | 主要依赖／持久数据 |
|---|---|---|
| [app.py](../../app/backend/app.py) | 只做装配：创建应用、生命周期、中间件、按领域注册路由、安装功能模块、最后挂静态站点 | `AppContext`、`api/` 路由、各安装模块 |
| [context.py](../../app/backend/context.py) | `AppContext`：数据目录、`connect()`（启用外键）、进程内锁、设置读写、单篇与PDF路径解析；由装配层显式传给路由和模块 | SQLite、数据目录文件 |
| 各领域 `routes.py` | 领域 `router(ctx)`（原 `api/`，2026-11-20 并入各领域包，见 [ENG-20261120-013](../engineering/2026-11-20-013-backend-domain-regroup.md)）：[library/routes.py](../../app/backend/library/routes.py)（导入、文献库、编辑、文件夹、搜索）、[reading/routes.py](../../app/backend/reading/routes.py)（单篇、阅读位置、页面接口）、[translation/routes.py](../../app/backend/translation/routes.py)（查词、选区/页/全文、AI 预览与执行）、[settings/routes.py](../../app/backend/settings/routes.py)（设置、备份与恢复） | `AppContext`、领域模块 |
| [paper_records.py](../../app/backend/library/records.py) | 文献行读取 `library_rows`/`unpack` 与带 `expected_fields` 的更新事务 `update_paper_transaction` | `papers`、`paper_folders`、笔记计数 |
| [reader_features.py](../../app/backend/reader_features.py) | 笔记校验与增删改、60 步历史、标注导出辅助、译文、附件、批量整理、版本和阅读统计 | `notes`、`note_history`、`translations` 等，应用共享上下文 |
| [translations.py](../../app/backend/translation/transports.py) | 引擎清单、请求构建、凭据注入、响应与词典结果解析 | 相对独立的协议转换逻辑 |
| [translation_jobs.py](../../app/backend/translation/jobs.py) | 本机逐页分段任务、状态机、暂停继续、失败和重启恢复 | 任务/段落表、后台线程、应用共享上下文 |
| [analysis/](../../app/backend/analysis/) | PDF 分析领域（ENG-20261120-004）：[jobs.py](../../app/backend/analysis/jobs.py) 调度单个 spawn 分析进程 [worker.py](../../app/backend/analysis/worker.py)，结果写 [cache.py](../../app/backend/analysis/cache.py) 持久缓存；[figures.py](../../app/backend/analysis/figures.py) 图片、矢量图、表格分析任务及每实例 `FigureCatalog`（人工区域、隐藏和修正、表格导出）；[references.py](../../app/backend/analysis/references.py) 参考文献条目解析、安全链接、与本地论文匹配；[routes.py](../../app/backend/analysis/routes.py) 以 `router(ctx)` 注册图表、参考文献和优先分析端点 | PDF、`analysis-cache.sqlite3`、`figure_regions`；`AppContext.analysis`/`AppContext.figures` 按数据目录各一份 |
| [pdf_coordinates.py](../../app/backend/reading/pdf_coordinates.py) | PyMuPDF 提取坐标与旋转后可视页面坐标转换 | 页面尺寸、旋转、CropBox / UserUnit 语义 |
| [reading_exports.py](../../app/backend/notes/exports.py) | Markdown/公式的导出渲染与双栏原译文 PDF | 译文、PDF、应用共享上下文 |
| [paper_ids.py](../../app/backend/library/ids.py) | 六位短号、唯一性、迁移与恢复保留记录 | `papers.short_id`、`paper_short_ids` |
| [library_folders.py](../../app/backend/library/folders.py) | 多重文件夹归属、校验、兼容旧主文件夹字段；同时建旧库来源表 | `paper_folders`、`folder_order`、ReadPaper 来源/台账 |
| [metadata_repair.py](../../app/backend/library/metadata_repair.py) | 标题预览 → Crossref → 候选核对 → 仅补空缺 | 闭包中的临时批次、文献题录、httpx |
| [readpaper_import.py](../../app/backend/integrations/readpaper/importer.py) | 导出包校验、哈希去重、目录与题录导入、保留源载荷 | ZIP、PDF、SQLite、原生标注转换 |
| [readpaper_annotations.py](../../app/backend/integrations/readpaper/annotations.py) | 旧 marks/words/总结转换、坐标与阅读状态映射、幂等台账 | ReadPaper 原载荷、笔记、PDF 页面 |
| [opening_position.py](../../app/backend/reading/opening_position.py) | 纯打开策略：显式页/可靠来源优先、30×24小时边界、初始目标和续读快照 | 调用方传入同一服务端时间与位置可信性；不取钟、不读写库 |
| [reading_positions.py](../../app/backend/reading/positions.py) | 位置合法性与可信证据、源进度缺失/0/100区分、近似位置和只读影响清单 | 保存位置、`read_position_known/evidence`、保留的 ReadPaper 源载荷 |

领域路由由 `domain.router(ctx)` 注册（含 `analysis/routes.py`）；`reader_features`、`translation_jobs`、`mcp_access` 等仍以 `install(app, {...})` 接收装配层显式给出的依赖字典（不再传 `globals()`），其中部分模块把字典存进模块级 `C`。因此同一进程内两个应用实例仍未完全隔离（ENG-20261117-018 S4 遗留）。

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
