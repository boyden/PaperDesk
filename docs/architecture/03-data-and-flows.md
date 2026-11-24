# 03 · 数据模型与关键流程

现状依据：[架构快照及当前源码核对范围](README.md#版本与证据)。请求、编辑和阅读位置按当前源码更新，本次未做浏览器验收；需求与验收仍引用原 PD 条目。

## 1. 数据保存在哪里

| 数据 | 保存位置 | 说明 |
|---|---|---|
| 原始 PDF | `PAPERDESK_DATA/pdfs/<paper-id>.pdf` | 导入时计算 SHA-256，数据库保存文件名与哈希 |
| 题录、笔记、译文、任务、附件等 | `library.sqlite3` | 单库、多表，连接启用外键 |
| 服务、模型、翻译配置及凭据 | `settings.json` | 后端读取；保存时写临时文件、设置权限，再替换目标 |
| 外观、语言、分页等浏览器偏好 | localStorage | 不同浏览器各自保存，应用 ZIP 不包含这些偏好 |
| 待确认请求及分析缓存 | 后端进程内存 | 不具备独立的持久恢复能力 |
| QA 报告、源码快照与历史材料 | `archive/` | 本机归档，不属于应用数据库或默认 ZIP 备份 |

附件正文是 SQLite BLOB。笔记编辑器支持把插图作为 data URL 写进 Markdown 内容；截图笔记也可保存 PDF 页码和矩形，从原 PDF 裁剪。不能把全部插图都理解为独立图片文件。

## 2. 核心数据表

作者列表的当前产品目标（PM-004/r8，未实施）：按[PD-LIB-016](../PRODUCT_PROMPT.md#pd-lib-016)统一authors有序姓名数组。现库authors仍为文本；可在原列存JSON数组，正式REST/MCP只读写数组，旧文本仅在DAT-009的一次升级/旧包暂存中处理，不能另建authors_text双写。局部作者操作与整份资料表单共用字段校验、expected_fields及写事务；表单中只改草稿，局部列表逐项提交。导入、全作者搜索、首位作者排序及各格式导出同批更新，保留全部作者和署名顺序，不把显示摘要当存储值。本段未执行升级或修改正式库。

下表以早期隔离初始化 [schema](../../archive/architecture/20261117-160232/probe-output/schema.json) 为基础；当前 `papers` 另有 `read_position_known`（可空）和 `read_position_evidence`，用于区别默认字段、迁入近似位置和实际 PDF 保存。早期 schema 不包含这次新增列；这里不是正式库内容清单。

| 领域 | 表 | 主要含义 |
|---|---|---|
| 论文 | `papers` | UUID 主键、题录、文件名/哈希、页数、全文、标签、状态、位置、时间、要点、版本组及短号 |
| 编号 | `paper_short_ids` | 六位短号与 UUID 的保留映射；不设级联删除，以免旧书签指向另一论文 |
| 文件夹 | `folders`、`folder_order`、`paper_folders` | 层级、排序及多对多归属；同时保留 `papers.folder_id` 兼容旧数据 |
| 页面 | `page_text` | 每篇每页提取文字，联合主键为论文与页码 |
| 笔记 | `notes` | 类型、个人内容、原文、页码、矩形、跨页片段、绘图几何、颜色与标签 |
| 操作历史 | `note_history` | before/after 快照、撤销标记；每篇最多保留 60 条 |
| AI 对话 | `chats` | 角色、内容和时间；部分翻译结果也写入对话展示 |
| 译文 | `translations`、`translation_batches` | 原文/译文/提供方/批次，以及批次完整性和完成数 |
| 本机任务 | `translation_jobs`、`translation_job_units` | 模型地址、范围、任务状态、逐段原文与执行状态 |
| 附件和统计 | `attachments`、`reading_activity` | 附件字节与元数据、按天记录的活跃时长 |
| 人工图表 | `figure_regions` | 区域、类型、说明、表格单元格、隐藏状态和来源 |
| 旧库来源 | `readpaper_sources`、`readpaper_migrations` | 原始 JSON 载荷与转换报告/台账 |

```mermaid
erDiagram
    PAPERS ||--o{ PAGE_TEXT : contains
    PAPERS ||--o{ NOTES : anchors
    PAPERS ||--o{ PAPER_FOLDERS : belongs
    FOLDERS ||--o{ PAPER_FOLDERS : groups
    PAPERS ||--o{ TRANSLATIONS : has
    PAPERS ||--o{ TRANSLATION_JOBS : starts
    TRANSLATION_JOBS ||--o{ TRANSLATION_JOB_UNITS : splits
    PAPERS ||--o{ FIGURE_REGIONS : corrects
    PAPERS ||--o{ READPAPER_SOURCES : preserves
```

图仅展示主要业务关系，不是完整外键声明。例如文件夹父子关系、旧 `folder_id` 和短号保留映射不能从图中推断出数据库外键约束。标签、矩形、片段、几何和部分来源信息以 JSON 文本保存在列中。

数据升级目前在模块 `migrate()` 内分散执行，使用建表、检查列、补列及数据更新；`app.initialize()` 在模块导入时调用。没有统一版本号和完整的升级编排。

## 3. 身份、页码与坐标

- 内部 ID 是 32 位十六进制 UUID；稳定可分享路径优先使用六位小写字母短号，也兼容 UUID。短号保留表使删除后的地址不会被另一篇论文复用。
- 应用业务页码从 1 开始，PDF.js 页索引从 0 开始；转换集中在阅读器适配层。
- 持久矩形是旋转后的原始可视页面（CropBox）中的归一化 `[x, y, width, height]`，左上角为原点；不是当前屏幕像素，也不是原始 PDF 点。
- `segments` 为跨页选区保存各页原文与矩形；`geometry` 为绘图保存类型和点。不能只用首个页码重建全部选区。
- 前端 `CoordinateAdapter` 和后端 `pdf_coordinates` 分别处理 PDF.js 与 PyMuPDF 的坐标边界；修改时必须保留旋转、CropBox、UserUnit、跨页和旧标注回显的回归。

依据：[CoordinateAdapter.js](../../app/web/src/viewer/CoordinateAdapter.js)、[reading/pdf.py](../../app/backend/reading/pdf.py)（坐标转换）、[notes/rules.py](../../app/backend/notes/rules.py) 与 [notes/service.py](../../app/backend/notes/service.py)（笔记坐标校验与保存）。

## 4. 导入 PDF

当前链路：选择/拖入文件 → 前端逐个上传 → `/api/import` → 计算哈希和检查目标文件夹 → 重复检查 → PyMuPDF 解析/提取文字 → 写 PDF 和数据库 → 刷新文献库。

重复 PDF 返回已有论文并可增加文件夹归属。仅题录记录可以通过 `attach_to` 添加 PDF。当前限制为单个 PDF 80 MB、最多 1,500 页，拒绝无法读取、空文档和加密文档。首次导入与重复分支都已有文件夹有效性检查。

风险边界：PDF 文件写入与数据库事务属于两种存储，当前流程缺少覆盖整个操作的崩溃恢复协议；导入路由是异步函数，但解析与后续处理仍同步执行。优化方向见 ARCH-003/005。

## 5. 打开论文与恢复阅读

```mermaid
sequenceDiagram
    participant U as 用户
    participant A as App / Reader
    participant API as FastAPI
    participant V as PDF.js 控制器
    U->>A: 新标签打开 /papers/短号，可带 page
    A->>API: GET /api/papers/identifier，可带 page
    API->>API: 位置证据 + 单一服务端 now + 30天策略
    API-->>A: paper + opening_position
    A->>A: 固定本次打开决策和 resume 快照
    A->>V: load(pid, initial_page, initial_offset)
    V->>API: 获取原始 PDF
    A->>API: 页目录、笔记、图表、参考文献等
    V->>V: 页面初始化、恢复锚点
    V-->>A: ready / 当前页与位置
    U->>V: 滚动、导航、选文、标注或主动续读
    V-->>A: 真实 PDF 阅读活动
    A->>API: POST /reading-position，仅有待保存活动时
```

`routeMetadata` 每次打开都查询单篇，不等全库 `reload()`，也不以本地缓存替代新的服务端时间决策。文件入口使用真实 `target="_blank"` 链接，保留浏览器原生修饰点击行为；各标签固定自己的打开决策、视口和续读快照。Reader 挂载仍并行请求图表和参考文献，这些请求不是 PDF 控制器显式的前置等待，但 2026-11-18 实测表明它们在后端占用 GIL，会拖慢元数据和 PDF 传输；已决定改为目标页显示后或用户点击时再请求，见 [06 · D1](06-pdf-opening-performance.md#2-决定)（未实施）。

`GET /api/papers/{identifier}?page=N` 返回 `opening_position`：`initial_page/initial_offset`、`resume:{page,offset}|null`、`reason`、`server_now`、`position_known`、`warnings` 和证据说明。`opening_position.py` 接受调用方传入的单一 Unix 秒时钟和明确可信性：有效保存位置且间隔 ≤30×86400 秒恢复，恰好30天仍恢复；超过、时间未知或未来异常从 `1/0` 打开，保留有效旧位置供同标签主动续读。未知/非法位置从头，不能由“已读”或数据库默认 `page=1/read_offset=0` 推断已知位置。显式页码优先；纯策略也支持调用方验证可靠的来源锚点。非数字目标忽略并提示，已知总页数下越界目标夹取；当前 URL 参数解析仅转发有效正整数，不能把服务端对非法参数的测试当成浏览器提示已验。

Reader 用 ref 固定本次 `opening_position`，提示的×仅收起；同标签“继续上次阅读”用原快照跳转并记 `resume` 活动。实际保存后不在当前会话重新按年龄跳页，切栏、缩放或跨过30天不重判。迟到回调和目标页稳定性仍需固定候选浏览器复测。

唯一运行期阅读位置写入口为 `POST /api/papers/{pid}/reading-position`，正文严格为 `{page,read_offset,interaction}`，交互限定 `scroll/navigate/selection/annotation/resume`。服务端在写事务中校验已有 PDF 和坐标，用同一 `time.time()` 写 `page/read_offset/reading_progress/last_read_at` 及实际交互证据；`done` 不自动推100%。普通资料 PATCH 一旦携带位置、进度、实际阅读时间或可信证据字段就返回400。

`readingProgressSession` 只在 PDF 真实活动后生成待保存 revision，页码回调只更新观察和调度。当前默认停稳500 ms提交，第一条未保存活动建立5000 ms最长等待，后续活动只重排停稳计时；提交串行，失败保留dirty且不形成自动重试风暴。初始化、纯停留、布局、侧栏/资料、关闭提示不产生待保存位置；应用内退出等待待保存请求，失败可重试或明确继续离开，`pagehide` 只为已存在的待保存活动尝试 keepalive。浏览器退出的传输不构成持久成功保证。独立 `/activity` 心跳只累计 `reading_activity.seconds`，不再修改实际阅读时间或位置；ready 将未读标为阅读中与读取位置/时间分开。

控制器恢复第 2 页及以后时仍等待 `viewer.pagesPromise`，目的是在前面页面尺寸确定后恢复位置。它涉及全篇页面对象初始化，不能等同于全篇光栅渲染。实际阅读时间独立于资料更新时间。

依据：[reading/routes.py](../../app/backend/reading/routes.py)、[opening_position.py](../../app/backend/reading/opening_position.py)、[reading/rules.py](../../app/backend/reading/rules.py) 与 [reading/service.py](../../app/backend/reading/service.py)（位置可信性与写入）、[ReaderPage.jsx](../../app/web/src/reader/ReaderPage.jsx)、[readingProgressSession.js](../../app/web/src/reader/readingProgressSession.js)。保存调度和原生输入效果以该候选源码及工程测试为准，本页源码核对不替代 `PD-RDR-007` 的调度/失败/浏览器验收。

页面显示、字可选中、位置稳定是三个不同的观察点。独立诊断见 [QA-20261117-002](../qa/2026-11-17-002-pdf-opening-performance.md)，其旧接口耗时不能直接当作本快照的性能结果。2026-11-18 的隔离浏览器实测见 [第 06 页](06-pdf-opening-performance.md#1-实测结论)：后端无分析时 120 页恢复到第 100 页约 0.26 秒可读，本次未测到 `pagesPromise` 等待的开销。

## 6. 选区、笔记与图表引用

浏览器选区 → `SelectionAdapter` 转换为页级片段 → Reader 展示工具栏/卡片 → 用户保存 → `/api/notes` → 校验坐标和类型 → 写笔记及历史 → 刷新笔记/历史列表 → OverlayManager 按页回显。

笔记类型包括总结、摘录、生词、高亮、截图、绘图和文字标注。绘图/框选等工具与原生选字存在互斥关系，但目前由多个 React 状态协调。撤销重做直接应用 `note_history` 的快照；迁移与恢复不应作为用户单次笔记操作来撤销。

当前论文和全库回看用 `noteReviewModel` 共享分类语义：笔记包含总结、摘录、生词、截图及有独立个人想法的高亮；摘录聚合截图及带想法高亮，标注仍可找回原高亮/绘图/文字对象。分类不改 ID/kind、不复制内容。资料和笔记编辑分别保留草稿；共享 `NoteEditor` 由源 ID 打开并回写同一对象。当前 `NoteControls` 已替换常驻父子标签：一行显示当前类别、匹配去重数、筛选图标及可选新建按钮，分组类别菜单直接选项，筛选浮层通过portal覆盖内容。条件即时交集、徽标计数、逐项移除/清除保留类别；外点/Esc收起不改变条件。几何和键盘逻辑由 `noteControlsModel` 管理；该实现不代表280/360px、200%等浏览器矩阵已验收。

列表编辑与 ReaderInfo 共用 `paperEditModel`：保存前 GET 最新单篇，只比较和提交真正改动的可编辑字段；同字段并发修改展示基线/最新/草稿，逐字段选择后重新取得最新值。PATCH 同时带 `expected_fields`，键集合必须恰好覆盖本次提交字段；后端在 `BEGIN IMMEDIATE` 内比较，不一致返回409且整笔零写。不同字段更新不冲突，重要度、实际位置和阅读时间不随旧表单回写。标签/文件夹按集合比较；资料的标签草稿、笔记的标签及列表筛选各有独立状态。切栏、收侧栏、关闭阅读器通过已注册的资料/笔记 guard 保护未保存编辑。

依据：[paperEditModel.js](../../app/web/src/shared/paperEditModel.js)、[PaperConflictChoices.jsx](../../app/web/src/shared/PaperConflictChoices.jsx)、[NoteEditor.jsx](../../app/web/src/notes/NoteEditor.jsx)、[noteReviewModel.js](../../app/web/src/notes/noteReviewModel.js)、[NoteControls.jsx](../../app/web/src/notes/NoteControls.jsx)、[noteControlsModel.js](../../app/web/src/notes/noteControlsModel.js)。

图表自动目录由 PyMuPDF 按页识别表格、图片和矢量图，结果放入进程缓存；人工补充、校正与隐藏状态写 `figure_regions`。识别算法的完整流程图、各步共享的状态、改动后的验证方法见 [图表识别流程](../engineering/figure-recognition-pipeline.md)。参考文献解析 PDF 文字/链接并尝试关联本地论文。前端用文字标记或内部链接目的地打开卡片；未匹配条目的普通内部链接交回 PDF.js。

## 7. 在线翻译、查词与 AI

普通请求的链路是：准备 → 后端生成 token 和可读请求快照 → 前端展示 → 执行时校验 token、有效期与设置指纹 → 注入凭据 → 请求服务 → 保存结果 → 前端判断完整性。

| 路径 | 当前执行位置 | 当前处理 |
|---|---|---|
| 普通翻译服务 | `/translation/preview`、`/translation/run` | 分段构建请求，按段保存，返回 `partial/completed/total` |
| 模型翻译与 AI | `/ai/preview`、`/ai/run` | 模型请求；选区翻译走专用纯选区构建，结果携带截断状态 |
| 选区翻译 | 普通/模型执行器中的 `translate_selection` mode/action | 仅发送当前选区及来源片段，显式单击串联准备/执行，不能混带 `approval` |
| 短选区查词 | 翻译接口中的 `dictionary` 模式和 `lookup` 动作 | 仅处理短查询，显式动作执行，不套普通翻译的第二次确认，不能混带 `approval` |
| 元数据补全 | `/metadata-repair/preview/run/apply` | Send 后查询标题，候选核对后只填空缺，并拒绝应用陈旧题录 |
| 文献发现 | `/discover/preview`、`/discover/run` | 展示完整查询词，Send 后按一次性 token 查询 Crossref；旧 GET `/discover` 返回403 |

当前协议拒绝 `direct_selection` 等旧控制标志和 `translate_selected` 别名，预览明确返回 `engine=ai/translation`。服务器按保存的 mode 校验 `action=translate_selection/lookup` 且拒绝 `approval`；页/全文/问答不能借此动作执行，远程仍要求 Send。截断状态持久保存，不能伪装为完整结果保存。契约见第 05 页；早期探针结果只作历史依据。

选区卡片自动打开、选字和打开菜单均不准备/执行提供方请求；单击翻译/查词才提交当前任务。浮条只保留书本查询，结果卡片换源显式执行新任务，旧成功结果与实际提供方不因失败被伪改。默认来源设置单独持久化。本机页/全文/AI请求可执行，远程仍需预览和 Send；代理实际外发另受聊天批准规则约束。本次架构核对没有真实外发。

按[PM-014/r6](../product/2026-11-17-014-dictionary-interactions.md#hof-20261117-008-r6)，当前查词正文不再默认显示原文/字符数/页码摘要及重复来源；`SelectionCardHeader` 的更多菜单可展开 `SelectionSourceDetails`，从任务快照展示出处。展开/收起是本地 UI 操作，不重查、不存笔记、不跳PDF；只有显式定位才使用可信片段，无可靠页禁用定位。保存与历史仍保留来源，译文原文对照继续存在。该实现的浏览器排版和查询计数尚未由本次核对验证。

## 8. 本机逐页翻译任务

创建任务时保存模型、回环端点、目标语言、来源页和分段原文；开始后后台线程逐段请求本机服务，成功段落保存到译文表。任务状态主要为：

```mermaid
stateDiagram-v2
    [*] --> ready
    ready --> running: 开始
    ready --> paused: 暂停
    running --> pausing: 请求暂停
    pausing --> paused: 当前段结束
    running --> completed: 无剩余段
    running --> error: 当前段失败
    paused --> running: 继续
    error --> running: 重试
    ready --> cancelled: 取消
    running --> cancelled: 取消
    paused --> cancelled: 取消
    error --> cancelled: 取消
```

状态图省略数据库初始化时的恢复动作：服务重启把 running/pausing 任务变为 paused，并把 running 段落变为 pending；不会自行续发。取消也不等于中断已发出的同步 HTTP 请求，worker 在请求返回后检查状态，避免继续保存/处理已取消任务。当前限制同时运行一个本机任务。

## 9. ReadPaper 导入与转换

- `scripts/maintenance/import_readpaper.py` 要求显式数据目录及 `--apply`，调用 `merge_export`：验证导出包、文件夹关系、PDF 哈希，保留来源 JSON，导入新记录/归属并转换标注。
- `scripts/maintenance/migrate_readpaper_annotations.py` 默认复制数据库到临时库预演；`--apply` 时先创建数据库恢复点，再对目标库转换。
- 稳定源 ID、原始载荷和转换台账支持重跑去重；无法验证的旧标注保留为待校对内容，不能宣称所有旧坐标都精确还原。
- 当前转换将源进度缺失、显式0及真实100分别处理；已读状态不补造100%或末页。有明确百分比时按页累计高度/页数近似位置，保留来源及近似证据，不能冒充精确锚点。
- [check_positions.py](../../app/scripts/maintenance/check_positions.py) 不导入运行应用，以 SQLite `mode=ro` 事务读取独立影响清单，报告 `read_only/applied:false`、原值、源值、证据和建议位置；拒绝覆盖已有报告。`position_evidence` 保守区分已知实际保存、迁入近似、旧非默认位置及源冲突/待核对，不仅凭旧时间戳认定实际阅读。影响报告不应用更正、不授权改正式库；默认/错误派生与后续真实阅读的保全由独立审查及备份后的授权操作处理。

当前脚本入口不代表产品要求的迁移预览 UI 已全部实现。范围与验收引用 `PD-DAT-007/008/010`，正式迁移历史属于 [ENG-20261117-001](../engineering/2026-11-17-001-migration-and-reading.md)，不是本次文档工作。

## 10. 导出、备份与合并恢复

普通导出包括原 PDF、标注 PDF、Markdown/HTML 笔记、引用和双栏原译文 PDF。完整 ZIP 的实际生成方式是：在全局锁内用 SQLite backup API 得到数据库副本，将副本和 PDF 打入磁盘上的 ZIP，再以 FileResponse 返回并清理临时目录。

当前 manifest 记录应用名、格式版本和时间；PDF 哈希由数据库列提供。`settings.json` 不在包内，因此连非敏感服务偏好也未包含；浏览器偏好不在包内。**数据库副本物理上包含 `note_history`，合并恢复代码不导入该表；产品 `PD-DAT-001` 明确排除 60 步历史，后续应让打包内容和排除声明一致。**

恢复先检查 ZIP 格式/容量、表、论文 ID、文件名和 PDF 哈希，然后合并新论文及关联数据。当前按 UUID 或哈希判断已有论文后直接跳过，关联内容只对本轮接受的新论文导入；这不是 `PD-DAT-004/005` 要求的已有论文新增内容合并。任务恢复为暂停/待处理，等待用户主动继续。

恢复仍在一个上传请求中完成，没有独立的校验预览 token、正式应用前恢复点、维护态和持久恢复报告。PDF 写入与 SQLite 提交也缺少统一的崩溃补偿。相关目标应继续落实原 `PD-DAT-001—006/009`，不要在架构文档另起一套恢复规则。
