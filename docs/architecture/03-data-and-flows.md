# 03 · 数据模型与关键流程

源码核对：2026-11-23。本文说明数据身份、事务、生命周期与恢复，不代替[产品需求](../PRODUCT_PROMPT.md#authority)和[操作手册](../USAGE.md)。本轮只核对源码与文档；没有写正式资料或重新验收全部场景。

## 1. 数据保存在哪里

| 数据 | 位置与生命周期 |
|---|---|
| 原始 PDF | PAPERDESK_DATA/pdfs；论文 UUID 与文件哈希分别标识对象和内容 |
| 文献、笔记、译文、对话、持久任务、台账与附件 | library.sqlite3，附件正文为 BLOB；JSON 列保存结构化值 |
| 服务设置与凭据 | settings.json；服务端读取并隐藏秘密，写临时文件再替换 |
| MCP/扩展连接身份 | mcp-connections.json、extension-connections.json；独立于资料备份，秘密不进入普通工具结果 |
| 图表/引文派生分析 | analysis-cache.sqlite3；独立可重建缓存，不替代人工修正 |
| AI 派生上下文 | 主库 ai_context_snapshots、ai_paper_summaries；按来源身份和版本验证，不是原始资料 |
| 上传/恢复临时数据 | import-staging、restore-staging；有确认、取消、过期和启动恢复路径 |
| 恢复点与结果报告 | restore-points、restore-reports；与源码 QA 归档不同 |
| 浏览器偏好与草稿 | localStorage 或 React 状态；不自动进入应用 ZIP |
| 临时任务状态 | AppContext 的 previews/ai_runs/repair_batches 等；重启不能保证恢复 |
| 工程证据 | 仓库 archive；本机忽略，应用备份不包括它 |

完整备份的实际范围见 §10。截图笔记可由 PDF 页码与矩形重新裁剪，Markdown 也可能含 data URL，不能把所有插图都当成独立文件。

## 2. 核心数据表

| 数据组 | 主要表/表示 | 写入职责 |
|---|---|---|
| 文献及编号 | papers、paper_short_ids、page_text、paper_sources | library；其中 papers 阅读位置列归 reading |
| 文件夹与排序 | folders、folder_order、paper_folders、sidebar_order | library；当前归属唯一使用 folder_ids/关联表 |
| 笔记和历史 | notes、note_history、note_creation_receipts、attachments、translation_task_notes、translation_task_note_members | notes |
| 译文、对话和任务 | translations、translation_batches、chats、translation_jobs、translation_job_units、translation_history_upgrades | translation |
| AI 派生上下文 | ai_context_snapshots、ai_paper_summaries | translation；成功回答事务写入，恢复不直接合并旧摘要 |
| 阅读与人工图表 | reading_activity、figure_regions | 分别由 reading、analysis 写入 |
| 来源与导入台账 | readpaper_sources、readpaper_migrations；MCP/扩展各自任务和操作表 | 领域与适配器按 [07 D10](07-backend-architecture-style.md#d10表与列的写入所有权跨领域只读) 划分 |
| 升级与分析缓存 | schema_upgrades；缓存库 results/quarantine | 分别由 storage、analysis 写入 |

authors 当前接口是有序姓名数组，存于原列的 JSON 文本；不再维护 authors_text 双写。文件夹旧列搬迁与作者转换由 storage/schema_upgrades.py 的一次性升级处理。新库建表及可重复补列由 AppContext.initialize 调度各领域 migrate，再执行受控升级和中断恢复；这不是声称所有旧格式都已转换完成。

表级/列级所有权与公开模块以 [07 D10/D11](07-backend-architecture-style.md#d10表与列的写入所有权跨领域只读) 为约束，源码检查测试同步维护。历史隔离 [schema](../../archive/architecture/20261117-160232/probe-output/schema.json) 仅代表 2026-11-17，不能作为今天完整表结构清单。

```mermaid
erDiagram
    PAPERS ||--o{ NOTES : anchors
    PAPERS ||--o{ PAGE_TEXT : contains
    PAPERS ||--o{ PAPER_FOLDERS : belongs
    FOLDERS ||--o{ PAPER_FOLDERS : groups
    PAPERS ||--o{ TRANSLATIONS : has
    PAPERS ||--o{ CHATS : discusses
    PAPERS ||--o{ TRANSLATION_JOBS : starts
    TRANSLATION_JOBS ||--o{ TRANSLATION_JOB_UNITS : splits
    PAPERS ||--o{ FIGURE_REGIONS : corrects
```

图表示主要业务关联，不是完整外键声明；恢复映射、保留短号和派生数据失效须按领域规则处理。

## 3. 身份、页码与坐标

- 内部 UUID、页面六位短号、PDF SHA-256 分别表示业务对象、稳定链接和文件内容。短号不重用；旧书签解析不等于维护两套数据模型。
- 业务页码从 1 开始，PDF.js 页索引从 0 开始。持久矩形为旋转后 CropBox 可视页面中的归一化坐标；坐标转换见 [reading/pdf.py](../../app/backend/reading/pdf.py) 与 [CoordinateAdapter](../../app/web/src/viewer/CoordinateAdapter.js)。
- 跨页选区存 segments，绘图存 geometry；不能靠首个页码恢复所有片段。
- 替换 PDF 后保留笔记 ID 和内容，但旧文件的锚点不能直接应用到新字节；reading、notes、translation、analysis 分别处理位置、锚点、历史来源及缓存失效。

## 4. 导入 PDF

网页与扩展经 [pending_imports](../../app/backend/library/pending_imports.py) 共用判断，再调用 [pdf_import](../../app/backend/library/pdf_import.py)；MCP 导入也复用 library 的写入用例与校验。

1. 校验 PDF、哈希、页数、文件夹及来源。当前限制 80 MB/1,500 页；可信题名来自已核对页面或 PDF，不拿下载文件名充当论文标题。
2. 相同字节与相同题名分别处理。网页相同文件可返回已存在并增加归属；扩展按当前产品规则仍提供 Replace/Keep。不同字节同标题等待用户明确决定，不静默覆盖。
3. 待决上传把 PDF 和决策 JSON 写入 import-staging，绑定 owner/request_id；关闭弹窗不等于丢弃。最后判断与写入在实例锁下重查候选 revision，避免并行导入或旧确认覆盖新资料。
4. 成功导入与调用方台账共享事务；失败/取消保留或清理暂存按明确状态处理。启动 recover 清理不完整/过期项并恢复可继续的待决项。

PDF 替换先暂持旧文件，再原子替换、提交，成功后删除暂持文件；当前新替换不生成永久旧 PDF 副本。中断时 recover_replacements 根据数据库记录与哈希回滚/收尾。早期 replaced-pdfs 中已有材料仍可能进入备份，不等于当前替换继续创建它。文件与数据库无法构成单一原子事务，故必须保留补偿和故障测试。

## 5. 打开论文与恢复阅读

```mermaid
sequenceDiagram
    participant UI as Reader
    participant API as 单篇 API
    participant PDF as PDF.js
    participant A as 分析调度
    UI->>API: 单篇元数据与 opening_position
    API-->>UI: 位置决策、来源与单篇计数
    UI->>PDF: 原始 PDF、目标页
    PDF-->>UI: ready / 页面与文字层
    UI->>A: 空闲或显式请求分析
    A-->>UI: 202进度 / 完成结果 / 失败
    UI->>API: 真实活动后保存阅读位置
```

打开关键路径是单篇元数据→原 PDF→目标页画面/文字层。图表/引文经独立分析进程和缓存处理，不能再把旧 GIL 争抢结论写成当前实现；旧测量与当前待复测矩阵见 [06](06-pdf-opening-performance.md)。

opening_position 使用服务端单一时钟：有效且 ≤30 天的位置恢复，超时从头并保留主动续读快照；明确页码优先。各标签固定本次决策，侧栏和缩放不产生新的阅读时间。位置写入只接受真实 PDF 活动，当前调度为停稳 500 ms/最长 5 s 串行提交；失败保留待保存 revision。pagehide 只尽力发送，不保证断电持久化。计时统计与位置写入分开。

来源：[opening_position](../../app/backend/reading/opening_position.py)、[reading service](../../app/backend/reading/service.py)、[ReaderPage](../../app/web/src/reader/ReaderPage.jsx)、[readingProgressSession](../../app/web/src/reader/readingProgressSession.js)。浏览器尺寸、手势、位置稳定与保存失败的实际验收仍需固定候选。

## 6. 选区、笔记与图表引用

选区由适配层变为页级片段，业务层校验并保存同一 note_id；笔记历史是用户可撤销操作，不用于替代导入/恢复。分类与筛选不改变原 kind/ID。资料表单通过 expected_fields 在事务内进行字段 CAS；并发冲突整笔拒绝，避免旧草稿覆盖新数据。

人工图表区域/隐藏/修正归 figure_regions，自动目录归分析缓存，两者分开；缓存键包含 PDF 哈希和规则/引擎身份。算法细节和当前改动证据见[图表识别流程](../engineering/figure-recognition-pipeline.md)，这里不复制算法版本与阶段计划。前端图号/引文卡片是导航入口，分析完成不得以迟到回调改写另一篇论文的视图。

## 7. 在线翻译、查词与 AI

网页翻译/问答与 MCP 翻译是不同执行入口，批准与权限不能互相借用，准确边界见 [05](05-protocol-and-git.md)。

```mermaid
flowchart LR
    A[问题、论文范围、历史选择、当前模型] --> B[材料与预算规划]
    B --> C[固定请求快照 / 用户发送]
    C --> D{需要 compact?}
    D -->|是| E[按顺序生成摘要]
    D -->|否| F[回答请求]
    E --> F
    F --> G[流解析与进度轮询]
    G --> H[保存回答、种类、来源]
    H --> I[成功时更新派生上下文]
```

- assistant/budget 组合材料并估算 token，预算包含回答预留与安全余量；窗口来自可信模型配置、用户配置或本机 Ollama 探测，估算不是提供方计费结果。不再按旧字符上限悄悄裁剪问答。
- compaction 依范围和上下文规划对话/论文片段摘要，摘要调用不携带联网搜索工具；模型窗口不足时允许明确拒绝。提供方明确拒绝“过长”时至多重新规划一次；超时或断线的结果未知时不自动重发。
- asking 用 run_id 管理 compact/answer 阶段、取消和增量文本。最终请求支持流的服务通过 streaming 解析，网页短轮询进度；/ai/run 本身仍是长请求，不是新增推送服务。
- 取消不能撤回提供方已收到的请求，也不能保证免计费。已收到部分文本的失败/停止回答存为未完成；没有文本则不伪造回答。未完成回答不进入后续历史上下文或 compact。
- context_memory 只在整次成功后的保存事务更新摘要；以 covered chat IDs、版本和 PDF/文字/范围键校验，删除回答使旧摘要失效。PDF 和原始对话继续保留，摘要不作为唯一资料副本。
- 联网搜索由服务能力和本次开关决定；它改变实际外发载荷，不能把“模型名称像支持联网”当能力证明。源码能力表只描述当前配置，真实服务行为另验。

来源：[asking](../../app/backend/translation/asking.py)、[budget](../../app/backend/translation/budget.py)、[compaction](../../app/backend/translation/compaction.py)、[context_memory](../../app/backend/translation/context_memory.py)、[streaming](../../app/backend/translation/streaming.py)、[transports](../../app/backend/translation/transports.py)。提供方细节和流格式由协议模块维护，本页不再列第二份模型清单。

## 8. 本机逐页翻译任务

translation_jobs/translation_job_units 持久化逐段进度，Workers 按实例持有活线程。启动将中断运行状态转为可处理状态，不会凭线程对象自动续跑；已完成段落与未执行段落分开。普通 AI 问答、网页逐页任务和 MCP 长任务的重启语义不同，见 [02 的状态表](02-module-boundaries.md#4-后台任务和缓存)。

MCP 另以连接和 request_id 建操作台账：同请求重试重放结果，不同参数复用键拒绝；长任务有 pending/running/cancelling/终态。翻译单位可能已送达但缺少回执时标 execution_unknown，不盲目重发。导出制品在本机按连接授权读取并过期清理。工具协议与完整限制见 [MCP README](../../app/mcp/README.md)。

## 9. ReadPaper 导入与转换

integrations/readpaper 负责识别源载荷并通过公开领域接口写入，readpaper_sources/readpaper_migrations 保留来源、去重和转换台账。旧进度只在有证据时转换，不把默认页码当实际阅读。导入后可用只读 [check_positions.py](../../app/scripts/maintenance/check_positions.py) 核对可信性；未知来源和未定位批注保留供人工核对，不丢弃以换取“零兼容”。具体操作见[备份迁移手册](../manual/backup-and-migration.md)。

## 10. 导出、备份与合并恢复

[settings/service.py](../../app/backend/settings/service.py) 的 backup 在写锁内取得 SQLite 快照并压缩 PDF 与 manifest，也收录仍存在的历史 replaced-pdfs；当前并不把 settings.json、配对秘密、分析缓存、暂存、恢复点或仓库 archive 全部打包。数据库中存在一条记录不等于恢复时会直接应用它；派生 AI 摘要明确不直接合并。

[settings/restore.py](../../app/backend/settings/restore.py) 执行 preview→apply：

1. 暂存 ZIP，检查格式、路径、大小、数据库和文件哈希，在回滚事务中演算合并，生成有时效的预览；取消只清理预览。
2. apply 持实例写锁、检查空间并保存恢复点；重跑合并并与预览比较。源库已变化时先刷新预览，不沿用旧确认。
3. 各领域通过 BACKUP_TABLES/merge_backup_rows 处理自己拥有的表，文献映射、笔记冲突副本、附件去重按领域规则执行；保留本地字段与独有内容。
4. 事务提交后再放置暂存文件。提交前失败回滚；文件阶段失败以恢复点补偿；启动 recover 判断提交情况后完成或清理，并保存报告。

不能以“有恢复协议”推断所有磁盘/断电场景已验收。长写锁压缩、空间耗尽、损坏包、中断、并发库变化仍是性能和故障测试重点。Git 回退不能代替数据恢复，备份 ZIP 也不等于所有配置/秘密的备份。

下节保留用户已确定的元数据来源选择与写入流程；它是本领域的具体规则，不另复制到 ADR 或工程计划。

<a id="metadata-repair-workflow"></a>

## 11. 全库文献元数据修复固定流程

所有专用来源、通用 API 和正式目录共同构成一个按优先级尝试的来源队列：**对每个待补字段，A 查不到或仍拿不准，就换下一个适用且未尝试的来源；确认后结束该字段，其余未确认字段继续沿队列换源。**通常先查 Crossref、DBLP／正式会议录、arXiv、medRxiv／bioRxiv 等专用来源，再查 OpenAlex、Semantic Scholar、已知 DOI 对应的 DataCite，以及出版社或机构目录。已有题名、DOI、来源或编号若明确指向某个来源，可直接从该来源开始。PDF 首页只在所有适用来源都无法确认后查看，是最终证据复核。

**保留按线索直接选源：**已有题名、DOI、来源或编号能明确指向某个平台时，直接选最合适的来源作为第一站，例如会议论文选 DBLP、明确 arXiv 编号选 arXiv、medRxiv DOI 选对应 Details API。线索不足时默认从 Crossref 起步。直接选源和查不到后换源使用同一队列，前者决定从哪里开始，后者决定如何继续。

```mermaid
flowchart TD
    A[PaperDesk MCP<br/>读取记录和缺失字段] --> A2[Python 批量整理候选与字段差异<br/>按确定规则生成更新集]
    A2 --> B[按现有 DOI、题名、来源选 API<br/>优先选最合适且未尝试的来源]
    B --> C[Crossref]
    B --> D[DBLP → 正式会议录]
    B --> E[arXiv API]
    B --> F[medRxiv / bioRxiv<br/>Details API]
    B --> G[其他来源：优先级较后<br/>OpenAlex / Semantic Scholar / DataCite<br/>出版社或机构目录]
    C --> H[核对题名、作者、DOI、来源、年份和版本]
    D --> H
    E --> H
    F --> H
    G --> H
    H --> I{待补字段能可靠确认?}
    I -- 能 --> N[Python 批量编排 MCP 写入<br/>只写已确认字段并读回]
    I -- 不能：还有适用来源未试，换源 --> B
    I -- 不能：适用来源已试完 --> J[最后查看 PDF 首页文字与图像]
    J --> K{首页能否解决疑点?}
    K -- 能 --> N
    K -- 不能 --> L[该字段保留空值或原值<br/>记录未解决原因]
    L --> N
```

| 查询源 | 如何调用和换源 |
|---|---|
| [Crossref](https://api.crossref.org/swagger-ui/index.html) | 有 DOI 用 `/works/{doi}` 精确查，否则用 `/works?query.title=...` 找候选。无命中、候选不唯一或字段不完整时换下一源，不能直接认定论文信息不存在 |
| [DBLP](https://dblp.org/faq/How+to+use+the+dblp+search+API.html) | 用 `/search/publ/api?q=...&format=json` 按题名找论文，必要时核 `/db/conf/` 和正式会议录。即使尚不确定是否会议论文，也可作为 Crossref 未命中后的替代查询 |
| [arXiv](https://info.arxiv.org/help/api/user-manual.html) | 有编号用 `/api/query?id_list=...`；只有题名时用该 API 的题名搜索找候选，再核题名、作者和版本。已有来源失败后，可切换到此源检索 |
| [medRxiv/bioRxiv Details API](https://api.biorxiv.org/details/medrxiv/help) | 有可从本地来源 URL 核实的预印本 DOI 时用 `/details/{server}/{doi}/na/json`。该接口不当作题名搜索接口使用 |
| [OpenAlex](https://help.openalex.org/api/searching/)、[Semantic Scholar](https://api.semanticscholar.org/api-docs) | 属于“其他”来源，优先级较后；按题名搜索候选，用作者、年份、标识符和正式发布记录核实，不单凭搜索排名确认 |
| [DataCite](https://support.datacite.org/docs/api-get-doi)、出版社/机构目录 | 同属“其他”来源。有已知 DOI 时可查 `/dois/{doi}`；有出版社、期刊、会议或机构线索时查其正式目录 |
| PDF 首页 | 前面适用的来源都试过仍有疑点时，才提取首页文本并渲染查看；定位本篇真实题名块，排除引用 DOI、母论文/补充材料和版本错配 |

查询规则：根据现有标识符与已返回线索选择首个来源，并调整同一队列中后续适用来源的顺序；记录已尝试项，避免重复查询。队列从专用来源延伸到通用 API 和正式目录，拿到可靠答案就停止该字段的检索；仅在所有适用来源都无法确认后查看 PDF 首页，不要求每篇遍历全部来源。接口失败、未找到、候选冲突分开记录。不同字段可从不同来源确认，但必须属于同一作品及明确匹配的版本；一个 DOI 冲突不阻塞已确认的作者或年份。

**批量执行：**确定性高的工作（例如按 DOI 精确匹配题录标题）由 Python 批量读取结果、比对字段并生成更新集，不让 AI 逐篇手写 JSON 或更新参数。写入仍经 PaperDesk MCP，写前核对当前值，写后读回。当前 MCP 的 `update_paper` 一次更新一篇；Python 自动循环处理整批并逐篇使用 `expected_fields`，如以后提供批量写入工具则直接批量提交。Python 不绕过 MCP 直接改正式数据库。

**arXiv 判定：**PDF 首页或页边明确印有 `arXiv:<编号>`（通常还带 `v1`、`v2` 等版本号）时，用该编号通过 arXiv API 核对题名与作者，并将这份文件识别为对应的 arXiv 版本。IEEE 等期刊或会议的模板刊头、卷期占位符本身不证明正式发表，也不能单独据此标记来源冲突。只有 Crossref、DBLP 或出版社／会议正式目录能把同一作品与正式发表版本明确对应时，才登记该正式来源；否则保留 arXiv 来源，并把正式 DOI 或发表版本记为未确认。

**字段分别核对：**Library 顶部的文献显示名可以是用户设置的简称（例如 `UNI`），它与右侧题录 `Title` 是两个字段，允许不一致；不能用显示名覆盖正式题名。题录 `Title` 应按 PDF 或权威记录核对。模型、系统或数据集简称也不等于论文正式题名；作者姓名、正式题名、DOI、来源和年份分别核验。简称或单个作者相同只能帮助检索，不能单独确认作品身份或 DOI。

**作者缺失的 repair 规则：**已有 DOI 时按 DOI 精确查 Crossref，只有 DOI 与题名都对应且返回作者列表时才提供可写候选；无 DOI 时仅使用本地题名、期刊或已存来源 URL 中明确指向的 arXiv、DBLP、medRxiv/bioRxiv 等来源 API。当前来源没有唯一匹配时，继续尝试下一个由已有线索支持的来源；无适用线索或适用 API 仍无法确认时作者保留空值。作者补全过程不读取 PDF 页面或正文。

```mermaid
flowchart TD
    A[作者字段为空] --> B{本地记录有 DOI?}
    B -- 有 --> C[按 DOI 精确查 Crossref]
    C --> D{DOI 与题名对应且有作者?}
    D -- 是 --> E[展示作者候选，用户核对后只补空字段]
    D -- 否 --> H[作者保持空值并说明原因]
    B -- 没有 --> F[按题名、期刊或已存来源 URL 选适用 API]
    F --> G[逐个查询 arXiv / DBLP / medRxiv / bioRxiv]
    G --> I{题名、版本与作者能唯一确认?}
    I -- 是 --> E
    I -- 否，还有适用来源 --> G
    I -- 否，已无适用来源 --> H
```

写回规则：作者保留匹配版本署名顺序；年份、来源与所确认版本一致；DOI 必须标识本文，排除引用或母论文 DOI。沿用本批 arXiv 自分配 DOI 不作为正式出版 DOI、medRxiv/bioRxiv DOI 可标识其预印本的字段口径。未解决字段保留原值/空值并给出具体原因。

执行规则：外部查询遵守当前授权的服务与发送内容；查询预览展示标题、来源和实际查询词。作者补全按上段规则，不使用 PDF。应用内 `/api/metadata-repair/preview` → `/run` → `/apply` 负责 Crossref 题录字段和按 DOI/已存来源线索补作者；未接入或无有效线索的来源不会假称已查询。正式数据更新前备份，使用 `paperdesk_get_paper` 读取当前值，以 `paperdesk_update_paper` 的 `expected_fields` 做 CAS 写入，再逐条读回；批次核对范围、完整性和临时连接撤销情况，证据保存在原 ENG 档案与 `archive/`。
