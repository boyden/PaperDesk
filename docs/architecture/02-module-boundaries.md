# 02 · 模块职责与依赖

现状依据：[架构快照及当前源码核对范围](README.md#版本与证据)。请求、编辑和阅读位置模块已原位更新；本次未做浏览器验收。目标拆分见 [优化路线](04-review-and-roadmap.md)。

## 1. 后端模块

下表文件均位于 [app/backend/](../../app/backend/)。

| 模块 | 当前职责 | 主要依赖／持久数据 |
|---|---|---|
| [app.py](../../app/backend/app.py) | 应用装配、中间件、数据连接、基础 schema、导入、文献库、页面接口、搜索、设置、AI/翻译、备份恢复、静态站点 | SQLite、文件、PyMuPDF、httpx、所有安装模块 |
| [reader_features.py](../../app/backend/reader_features.py) | 笔记校验与增删改、60 步历史、标注导出辅助、译文、附件、批量整理、版本和阅读统计 | `notes`、`note_history`、`translations` 等，应用共享上下文 |
| [translations.py](../../app/backend/translations.py) | 引擎清单、请求构建、凭据注入、响应与词典结果解析 | 相对独立的协议转换逻辑 |
| [translation_jobs.py](../../app/backend/translation_jobs.py) | 本机逐页分段任务、状态机、暂停继续、失败和重启恢复 | 任务/段落表、后台线程、应用共享上下文 |
| [figure_catalog.py](../../app/backend/figure_catalog.py) | 图片、矢量图、表格分析；人工区域、隐藏和修正；表格导出 | PDF、进程内缓存、`figure_regions` |
| [reference_catalog.py](../../app/backend/reference_catalog.py) | 参考文献条目解析、安全链接、与本地论文匹配 | PDF 文字和链接、文献列表，无专门参考文献持久表 |
| [pdf_coordinates.py](../../app/backend/pdf_coordinates.py) | PyMuPDF 提取坐标与旋转后可视页面坐标转换 | 页面尺寸、旋转、CropBox / UserUnit 语义 |
| [reading_exports.py](../../app/backend/reading_exports.py) | Markdown/公式的导出渲染与双栏原译文 PDF | 译文、PDF、应用共享上下文 |
| [paper_ids.py](../../app/backend/paper_ids.py) | 六位短号、唯一性、迁移与恢复保留记录 | `papers.short_id`、`paper_short_ids` |
| [library_folders.py](../../app/backend/library_folders.py) | 多重文件夹归属、校验、兼容旧主文件夹字段；同时建旧库来源表 | `paper_folders`、`folder_order`、ReadPaper 来源/台账 |
| [metadata_repair.py](../../app/backend/metadata_repair.py) | 标题预览 → Crossref → 候选核对 → 仅补空缺 | 闭包中的临时批次、文献题录、httpx |
| [readpaper_import.py](../../app/backend/readpaper_import.py) | 导出包校验、哈希去重、目录与题录导入、保留源载荷 | ZIP、PDF、SQLite、原生标注转换 |
| [readpaper_annotations.py](../../app/backend/readpaper_annotations.py) | 旧 marks/words/总结转换、坐标与阅读状态映射、幂等台账 | ReadPaper 原载荷、笔记、PDF 页面 |
| [opening_position.py](../../app/backend/opening_position.py) | 纯打开策略：显式页/可靠来源优先、30×24小时边界、初始目标和续读快照 | 调用方传入同一服务端时间与位置可信性；不取钟、不读写库 |
| [reading_positions.py](../../app/backend/reading_positions.py) | 位置合法性与可信证据、源进度缺失/0/100区分、近似位置和只读影响清单 | 保存位置、`read_position_known/evidence`、保留的 ReadPaper 源载荷 |

当前模块安装方式是 `features.install(app, globals())` 等。部分模块将上下文复制进模块级 `C` 字典，`metadata_repair` 则从上下文提取连接与锁。这使依赖不容易从函数签名看出，也使多个应用实例或测试隔离更难管理。

SQLite 连接由 `app.connect()` 建立，启用外键；共享 `LOCK` 是进程内 `RLock`，并不是跨进程锁。部分写路径没有取得同一把锁，因而不能仅凭这个锁推断所有写入与备份严格串行。SQLite 自身仍承担数据库事务与锁定。

## 2. 前端业务模块

文件位于 [app/web/src/](../../app/web/src/)。

| 模块组 | 文件入口 | 当前职责与状态归属 |
|---|---|---|
| 应用与页面 | [main.jsx](../../app/web/src/main.jsx) | `App`、文献编辑、发现、设置、翻译设置和 `Reader`；同时编排路由、数据加载、导入、弹窗与 API 调用 |
| 文献库与文件夹 | `PaperTable.jsx`、`libraryList.js`、`FolderTree.jsx`、`LibraryTools.jsx`、`LibrarySidebarResizer.jsx`、`LibraryActions.jsx`、`ReadingStatusMenu.jsx` | 排序分页、选择、归属、整理与侧栏；全库数据主要由 App 保存。维护动作收入导入/更多菜单，行内状态独立修改；普通论文链接在新标签打开，不与勾选/编辑动作混用 |
| 笔记与资料 | `ReaderTools.jsx`、`NotesReview.jsx`、`NoteEditor.jsx`、`noteEditorModel.js`、`noteReviewModel.js` | 当前论文和全库复用笔记分类语义；同一保存 ID 的共享编辑器，笔记/标注筛选不改原 kind；不同工具仍集中于 ReaderTools |
| 笔记操作头 | `NoteControls.jsx`、`noteControlsModel.js`、`note-controls.css` | 本篇/全库共用单行分类与去重数量、分组菜单、条件徽标和浮层筛选；菜单几何与键盘索引在纯模型，浮层经portal覆盖内容、不参与列表排版 |
| 资料草稿 | `paperEditModel.js`、`PaperConflictChoices.jsx` | 列表编辑和阅读器资料共用基线/dirty比较、字段冲突选择、`expected_fields` 构造；标签和文件夹按集合比较，星标/位置不加入整表回写 |
| 路由 | `paperRoutes.js`、`usePaperRoute.js`、`routeMetadata.js` | History API、UUID/短号路径、页码参数、复制链接；每次打开获取单篇服务端位置决策，不能以暖库缓存替代时钟判断 |
| 选区与翻译 | `selectionActions.js`、`SelectionToolbar.jsx`、`SelectionTranslation.jsx`、`selectionTranslation.js` | 跨页选区、动作、卡片生命周期、结果完整性与存为笔记 |
| 查词入口与来源 | `DictionaryLookupButton.jsx`、`DictionaryMenu.jsx`、`dictionaryMenuModel.js` | 浮条只有一个显式书本查词动作，来源切换仅在结果卡片菜单；旧split分支与独立箭头已移除，禁用原因仍由ActionHint显示 |
| 请求审核 | `UserRequestPreview.jsx`、`requestPreviewActions.js` | 页/全文/问答的可读预览和 Send；查词 `lookup`、选区 `translate_selection` 各有独立显式执行方法 |
| 阅读保存 | `readingProgressSession.js` | 仅真实 PDF 活动产生待保存 revision，串行提交 `/reading-position`；纯页码观察不能自行产生写入 |
| 图表与引文 | `FigureCatalog.jsx`、`FigureViewer.jsx`、`figureWindowGeometry.js`、`ReferenceCards.jsx`、`referenceLinks.js` | 目录、校正、浮窗、定位及引文卡片 |
| 阅读控制 | `ReaderNavigation.jsx`、`ReadingControls.jsx` | 目录/缩略图/搜索入口、布局与工具控制 |
| 通用 UI | `ui.jsx`、`i18n.js`、`locales/en.json` | fetch 封装、Modal/Markdown、界面语言及翻译字典 |

当前不是集中式全局状态库：页面状态使用 React state/ref，界面语言使用小型外部订阅存储，部分布局/语言/外观偏好保存在浏览器 localStorage。服务端数据是持久事实，前端维护多个本地视图与编辑草稿。修改时应区分草稿、服务端副本和工具临时状态。

## 3. PDF 阅读器分层

```mermaid
flowchart TB
    Reader[Reader：业务状态、笔记、翻译、跳转] --> Document[PdfDocument：业务与阅读器适配边界]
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
- [PdfDocument.jsx](../../app/web/src/PdfDocument.jsx)：将现有业务 props 和回调接到阅读器，通过命令式 ref 暴露跳转、查询位置等操作；安装选区、搜索、浮层与引文适配。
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
| 自动图表分析结果 | `figure_catalog._CACHE`，最多 16 项 | 清空；按论文 ID 和 PDF 哈希识别缓存 |
| 人工图表修正 | `figure_regions` | 保留，与自动分析结果合并显示 |

本机翻译目前限制同时执行一个任务。图表自动扫描使用独立模块锁，冷扫描期间持锁；不同论文的冷扫描也可能互相等待。任务与缓存目前各有实现，没有通用任务平台。

## 5. 测试与发布边界

[run_qa.py](../../app/scripts/run_qa.py) 将源码复制到临时目录，复用已安装 Node 依赖，构建后执行所选 Python/JS 套件；Python QA 插件禁止实际 TCP 外发，并将报告写到本机归档。测试代码中也有独立临时库设置。

这些检查分别覆盖 API 行为、纯函数、控制器和适配层；不能单凭它们推断浏览器布局、真实触控板、实际模型服务或端到端性能已通过。具体执行与证据约定见 [测试计划](../TEST_PLAN.md)。
