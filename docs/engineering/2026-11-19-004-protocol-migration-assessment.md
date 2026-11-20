# ENG-20261119-004：统一协议剩余数据迁移、Git 集成主责与 ENG-009 差异核对

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（ENG），Claude 开发子聊天，在独立 worktree `worktree-agent-a63143609e9a078f3` 内工作；评估与开发自测，不是独立 QA。
- 任务来源与目标：用户要求完成所有待接收的 ENG 工作；接收 [HOF-20261117-003 / r1](2026-11-17-009-protocol-and-git.md#hof-20261117-003-r1)（架构师 → ENG）：核对 ENG-009 本轮差异、明确当前 Git 集成人、给出剩余数据一次升级的实施拆分（文件夹唯一模型优先，再设置与备份边界）。
- 本次范围及关联编号：[架构 05 §3](../architecture/05-protocol-and-git.md#3-数据兼容的剩余清单与退出方式) 五项遗留；PM-20261117-006 T05/T06/T08/T09；PD-DAT-009、PD-FLD-001/002/005、PD-LIB-016（只记录关联，不在本交接内）。
- 通信入口：固定 `docs/COMMUNICATION.md`；交接正文 `docs/engineering/2026-11-17-009-protocol-and-git.md#hof-20261117-003-r1`；本记录 `docs/engineering/2026-11-19-004-protocol-migration-assessment.md`。
- 工作状态及结论适用范围：评估完成，未改应用代码，未迁移任何数据。结论适用于源码 HEAD `61f1c1d`、2026-11-19 只读查看的正式库 schema 及计数。
- 版本身份：评估基于提交 `61f1c1d`（干净 worktree）；本记录提交号见本 worktree 分支上的提交。

<a id="receipt"></a>
## 接收回执

- 回执编号：MSG-20261119-ENG-005（集成时登记；原建议 -004 让位），回复 HOF-20261117-003 / r1。
- 接收结论：**接受**评估、差异核对和拆分部分。实施（schema 升级、正式库迁移、删除旧路径）**未接受为本次工作**，需用户或架构师按下列批次另行授权；本次不产生候选。
- 送达状态：仅共享文件落盘，未发送到架构师聊天；登记到角色通信入口由集成人完成。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 新建本评估记录 | `docs/engineering/2026-11-19-004-protocol-migration-assessment.md` | 仅文档 |
| 只读查看正式库 schema、`schema_upgrades`／`translation_history_upgrades` 及双表示计数 | `sqlite3 'file:…/app/data/library.sqlite3?mode=ro'` | 只读连接，正式库未写 |
| 只读查看 `app/data/settings.json` 的键名与凭据档案结构（不输出值） | Python 读 JSON，只打印键名 | 未写；未把任何凭据值写入记录或证据 |
| 在临时库运行一个归属探针和 5 个相关测试文件 | 会话临时目录作 `PAPERDESK_DATA` | 只影响临时目录 |

## 1. ENG-009 本轮差异核对

| 检查 | 结果 |
|---|---|
| ENG-009 是否单独提交 | 否。ENG-009 记录自述未做 Git 操作；其改动随基线提交 `c382500`（2026-11-17 21:55，“Record verified PaperDesk baseline …”）进入历史。`pdfCanvasEngine.js` 在 `b0d52fd` 加入、`c382500` 删除；`validate_preview_protocol` 首次出现于 `c382500`。 |
| 当前 HEAD 是否保留 ENG-009 结果 | 是。`app.py` `validate_preview_protocol` 拒绝 `automatic_selection/direct_selection/require_approval`（400）；`translate_selected` 及未知执行动作仅在测试中作为被拒绝输入出现；三份旧渲染模块在 `web/src` 中不存在，源码/测试无残留调用。 |
| ENG-009 候选指纹能否标识 HEAD | 不能。`archive/engineering/ENG-20261117-009/candidate/` 与 `c382500` 比较：`request-preview-actions.test.mjs`、`pdfjs-documents.test.mjs` 字节相同；`app.py`、`main.jsx`、`requestPreviewActions.js` 等因后续并行工作（选区单击执行、阅读位置专用接口等）均有差异，属预期的后续迭代。该候选只用于 ENG-009 当时的证据，不再代表当前源码。 |
| 相关回归 | `test_selection_actions.py` 等 5 个文件在临时库、网络守卫下 58 passed（见验证表）。 |

## 2. 当前 Git 集成人

- 共享 checkout `/Users/boyden/Documents/PaperDesk` 当前集成人：**Claude 开发聊天（ENG）**。依据：Codex 开发聊天最后提交 `e9c4540`（2026-11-18 17:27）后停止，用户随后让 Claude 继续 ENG 工作；`9fb6771` 至 `61f1c1d` 共 10 个提交均带 Claude 署名，并按文件／hunk 只提交本人范围。独立 worktree 中的子聊天（如本记录）只在自己的分支提交，不 push、不合并，由主聊天集成人串行合并。
- 文档差异：[角色通信入口 Git 维护分工](../COMMUNICATION.md#git-维护分工)第 4 条“分支默认使用 `codex/` 前缀”与当前实际（`main` 及 `worktree-agent-*` 分支）不一致。建议架构师在该规则中改为不绑定具体工具名的前缀约定；本记录不修改该文件。

## 3. 正式库只读事实（2026-11-19）

- `schema_upgrades`：仅 `remove-starred`（恢复点 `before-remove-starred-20261118-192748.sqlite3`）。另有独立台账 `translation_history_upgrades`：仅 `pm012-r2`。`PRAGMA user_version` = 0，库内没有 schema 版本身份。
- `papers` 1184 篇：`folder_id` 非空 1133；`paper_folders` 1445 行覆盖 1134 篇；旧列值不在关联表中 0；旧列指向不存在文件夹 0；关联表有归属而旧列为空 1（无害漂移）。
- `papers.short_id` 与 `paper_short_ids` 各 1184，不一致 0。
- `notes`：highlight 3890（rects 3890、segments 3889，即 1 条仅 rects）；screenshot 4（1 条无 segments，截图 rects 本身是裁剪区域）；vocabulary 87（两者齐全）；excerpt 29、summary 16 无坐标；绘图（geometry）0。
- `translation_batches`：dictionary 17（2 条无 `source_segments`）；translate_selection 5；unknown 40（pm012-r2 升级保留的“未确认”合法状态，不是兼容残留）。
- `settings.json`：无旧单引擎 `translation_key` 键；`translation_keys` 为 3 个提供方的 `{url,key}` 档案。设置不随备份 ZIP 导出。
- 作者：969/1184 篇 `authors` 含分号（与 PD-LIB-016 有关，见第 6 节）。

## 4. 架构 05 §3 五项遗留：现状与迁移需求

| 遗留 | 当前代码中的旧路径 | 正式库一次迁移需求 | 状态与估算 |
|---|---|---|---|
| **文件夹双重归属** | 双读：`library_folders.memberships` 把 `papers.folder_id` 并入 `folder_ids`。双写：`replace` 同时写关联表与旧列；`delete_folder` 回填旧列；`readpaper_import` 写旧列。标量协议：资料 PATCH 仍接受 `folder_id`（无 `expected_fields` 时）；`/api/papers/bulk-update` 只接受 `folder_id`；前端 `FolderMoveConfirm` 用它移动文件夹；`paperEditModel.js`、`libraryEmptyState.js`、`libraryFolderActions.js` 有 `paper.folder_id` 回退。**实际缺陷前提**：新论文带文件夹导入（`ingest` 新建分支）只写 `papers.folder_id`，不写 `paper_folders`，导入响应也不含 `folder_ids`；归属只靠双读可见（临时库探针已复现，见证据）。若先删双读，新导入论文会丢文件夹。 | 需要：恢复点 → 事务内把旧列并入关联表（当前应为 0 行，仍须核对并报告）→ 核对每篇归属集合与目录计数 → `ALTER TABLE papers DROP COLUMN folder_id` → 记 `schema_upgrades`。旧备份包中的 `folder_id` 由导入升级步骤转换（见 M4）。 | 剩余；**M**（后端约 10 处调用、前端 4 处、测试约 6 个文件，合计约 150–250 行）。 |
| **读设置时吸收旧单引擎密钥** | `app.py` `get_settings` 第 159–162 行把 `translation_key` 并入 `translation_keys`。 | **不需要**：正式 `settings.json` 无该键；设置不在备份包中，没有旧包路径。 | 剩余代码删除；**XS**（删 4 行，加一条“持久文件中的旧键不被读取”的测试）。注意同函数后面派生的内存字段 `translation_key`（当前提供方的密钥）是当前协议，须保留。 |
| **恢复按列交集推测** | `restore` 对 `papers` 及 18 张表按“当前列 ∩ 包内列”插入；manifest 只有 `{'app','version':1}`，无 schema 身份、实体登记或资源哈希清单；未知高版本库无法识别。 | 正式库不需要；需要的是**导入升级器**：v1 包（含旧 `folder_id`、无 `segments` 的笔记、`starred`）在独立步骤转换到当前模型并出报告，然后运行恢复只消费当前模型。 | 剩余；最小可交付（manifest 带 schema 身份＋v1 转换器＋拒绝未知/高版本）**M**；完整 T08/T09（实体登记、一致快照、预检/应用分离）**L**。 |
| **笔记单页矩形与多页片段** | 同时写 `rects`（首段）与 `segments`；读取回退 `n.get('segments') or [{'page','rects'}]`（`reader_features.annotate`）、`noteReviewModel`、`selectionTranslation`、`main.jsx` 定位用 `n.rects?.[0]`。翻译批次重试回退 `source_segments or [{page,quote}]`。 | 需要但量小：1 条 highlight 仅 rects 需补 `segments`；截图 1 条无 segments（是否需要由类型规格决定）；2 条 dictionary 批次无 `source_segments` 可由 `source_quote/source_page` 补齐。 | 剩余；**先需架构师按笔记类型定义唯一来源结构**（文字选区用 segments，截图/区域用矩形，绘图用 geometry），之后 **M–L**（前端多个定位/展示入口）。 |
| **UUID 与六位短号地址** | 服务端 `/papers/{pid}` 同时接受 32 位 UUID 与短号；前端解析后用 `canonicalPaperPath` `replaceState` 统一为短号地址 — 单一身份解析已成立，这是 PD-DAT-009 要求保留的书签入口，不是需删的别名。另发现：`papers.short_id` 与保留表 `paper_short_ids` 双存储；`paper_ids.migrate` 每次启动对全部 1184 篇调用 `assign` 并 UPDATE，属于每次启动的重复写入。 | 不需要强制迁移（两处一致）。如决定单一存储：`DROP COLUMN papers.short_id`（及唯一索引），读取改为 join 保留表。 | URL 层无需改动。启动重复写入 **XS**（只给缺号的论文分配）；单一存储 **M**，需架构师决定。 |

## 5. 交接未列出、本次核对发现的旧路径

| 发现 | 证据 | 建议 |
|---|---|---|
| 两套升级台账 | `schema_upgrades` 与 `translation_history_upgrades`（后者由 `reader_features.migrate` 建表，`translation_history.upgrade_copy`/`scripts/upgrade_translation_history.py` 使用） | 一次性把 `pm012-r2` 报告移入 `schema_upgrades` 并删除旧表及其建表语句；与 M5 同批。 |
| 启动时按旧形状建表再升级 | `initialize()` 先建旧列集合的 `papers/notes`，再由各模块 `ALTER TABLE ADD COLUMN`；`reader_features.migrate` 先以旧主键建 `translation_task_notes(_members)`，再用 `result_id` 重建分支转换。对新库而言重建分支**不是死代码**（新库就是靠它得到当前形状），因此不能单独删除。 | 改为单一当前 DDL＋schema 身份（`user_version` 或台账）后，再删除 ALTER 链和重建分支；M5。 |
| 无 schema 身份，无法“阻止降级写入” | `PRAGMA user_version` = 0；PD-DAT-009 要求读取更高版本库时阻止降级写入 | M4/M5 中引入。 |
| 旧字段拒绝靠具名清单 | `validate_preview_protocol` 列出三个旧字段 | 当前是“明确拒绝旧请求”的有效实现，不是死代码；可在后续协议批次改为预览字段白名单，届时清单自然消失。 |
| 作者字符串 | PD-LIB-016 要求有序数组；969 篇含分号 | 属 HOF-20261118-007 / r8（另一交接），但应复用同一升级框架（恢复点、事务、报告、台账），建议排在 M4/M5 之后或至少复用 `schema_upgrades` 模式。 |

## 6. 可立即做的小型删除（只列出，未执行）

1. `app/backend/app.py` `get_settings` 第 159–162 行旧 `translation_key` 吸收：正式设置无该键、设置不入备份，可单独删除（XS）。
2. `app/backend/library/ids.py` `migrate` 中对全部论文的 `assign` 循环：改为只处理 `paper_short_ids` 中缺号的论文，避免每次启动 1184 次 UPDATE（XS；行为不变）。
3. 前端三处 `paper.folder_id` 回退（`paperEditModel.js:12`、`libraryEmptyState.js:11`、`libraryFolderActions.js:1`）：列表与详情接口都已返回 `folder_ids`，但导入响应目前不含 `folder_ids`，因此**应与 M1 同批删除**，不单独做。

## 7. 建议实施批次

| 批次 | 内容 | 估算 | 依赖、风险与验收要点 |
|---|---|---|---|
| M0 | 第 6 节 1、2 两项 | XS | 无数据迁移；回归设置读取/保存与短号打开 |
| M1（P0，T05+T06） | 文件夹唯一模型：`ingest` 新建论文同事务写关联表并返回 `folder_ids`；资料 PATCH/批量只收 `folder_ids`（标量 400）；ReadPaper 导入、删文件夹去掉旧列写；`memberships` 单读；前端移动改 `folder_ids` 并删回退；`folder-single-source` 升级（恢复点→并入→逐篇集合核对→删列→台账）；更新约 6 个测试文件 | M | 先修 `ingest` 再删双读；验收按 T05：只有旧 A、只有关系 B、A+B、空集合、失效旧值、重复升级、中断回滚；正式库迁移须用户授权并核对恢复点 |
| M2 | 设置边界：若 M0 已删旧键吸收，本批只需确认设置不进入备份及敏感值白名单（T08 一部分） | XS–S | 无正式数据迁移 |
| M3 | 笔记来源唯一结构：架构师规格→1 条 highlight／截图／2 条词典批次一次补齐→写入只写当前结构→删除读取回退 | M–L | 需架构决定；逐片段页码/坐标/正文核对；带标注 PDF 导出回归 |
| M4（T08/T09 子集） | 备份 manifest 带 schema 身份；v1 包导入升级器（`folder_id`→关联、补 `segments`、丢 `starred`）出报告；拒绝未知/高版本包；运行恢复只消费当前模型 | M（最小）／L（完整 T08/T09） | 依赖 M1、M3 的最终模型；验收：v1 样例包逐项核对、幂等、失败零写入 |
| M5 | 单一当前 DDL＋schema 身份；合并升级台账；删除 ALTER 链与 `result_id` 重建分支 | M | 依赖 M4 的身份方案；新库与正式库启动均须得到相同 schema |
| M6（可选） | 短号单一存储（删 `papers.short_id`） | M | 架构师决定是否需要；书签（UUID 与短号）回归 |

建议顺序：M0 → M1 → M3（规格就绪后）→ M4 → M5；M6 视架构决定。每批作为单独候选，前后端同批交付；正式库迁移只在用户授权后进行，并先生成恢复点。

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| 2026-11-19 `sqlite3 'file:…/library.sqlite3?mode=ro' .schema` 与计数查询 | 正式库，只读连接 | 完成；见第 3 节 | `archive/engineering/ENG-20261119-004/formal-schema-readonly.sql`、`formal-db-readonly-counts.txt`、`counts.sql` |
| 2026-11-19 `pytest -q -p qa_network_guard`：`test_selection_actions.py`、`test_paper_conditional_updates.py`、`test_schema_upgrades.py`、`test_readpaper_folders.py`、`test_independent_note_tags.py` | 临时库（会话临时目录）、主 checkout `app/.venv` 解释器、源码 `61f1c1d` | PASS：58 passed | `archive/engineering/ENG-20261119-004/targeted-pytest.log` |
| 2026-11-19 归属探针：在临时库建文件夹并带 `folder` 导入新 PDF | 临时库、`python -I` | 复现：`papers.folder_id` 已写，`paper_folders` 0 行，导入响应无 `folder_ids`，文献库接口经双读返回该文件夹 | `archive/engineering/ENG-20261119-004/probe_folder.py`、`probe-folder-output.txt` |
| ENG-009 候选与 `c382500` 逐文件比较 | `git archive c382500` 导出到会话临时目录 | 2 个测试文件字节相同，其余因后续迭代不同 | 本记录第 1 节 |
| 浏览器、完整 `run_qa.py full`、真实服务 | — | NOT_RUN | — |

证据目录位于本 worktree 的 `archive/`（Git 忽略）；worktree 清理前请集成人复制到主 checkout 的 `archive/engineering/ENG-20261119-004/`。本记录没有包含凭据值、论文正文或数据库副本。

## 数据、备份与恢复

正式库仅以 `mode=ro` 只读查看；`settings.json` 仅读取键名与结构。未写正式数据、未生成恢复点、未访问 8421 服务、未外发。没有需要回退的数据操作。

## 限制与下一步

- 所有迁移批次均未实施；正式库迁移需用户授权，并在授权时重新做本节计数（数据可能已变化）。
- M3 等待架构师的按类型来源规格；M6 等待架构决定。
- 已发现的导入归属缺口（新导入论文只写旧列）目前靠双读掩盖，未造成可见错误；在 M1 中先修复，不能单独先删双读。
- 证据在 worktree 的 Git 忽略目录中，需集成人复制保存。

## 协作与交接

- 本次接收：HOF-20261117-003 / r1，接受评估、差异核对与拆分；不接受实施。
- 交架构师：请确认 M1 的输入边界（标量 `folder_id` 一律 400）、M3 的按类型来源结构、M5 的 schema 身份方案（`user_version` 或台账）、M6 是否需要；并修订 Git 维护分工第 4 条的 `codex/` 前缀措辞。
- 交产品经理：M1/M4 会改变旧备份恢复的报告内容，属 PD-DAT-009 既定行为，无新的行为取舍。
- 交测试工程师：无新候选；HOF-20261117-004 仍待 QA 接收。
- 交付状态：评估完成，待架构师复核；无候选、无实施。
- 建议队列结果文本：“ENG-20261119-004 已评估：ENG-009 改动随 `c382500` 入库且 HEAD 保留；当前 Git 集成人为 Claude 开发聊天；五项遗留中文件夹双模型（含导入只写旧列缺口）M、恢复列交集推测 M/L、笔记来源 M–L（待架构规格）仍需实施，旧设置密钥无需迁移仅删 4 行，UUID/短号地址解析已统一；建议 M0→M1→M3→M4→M5；待架构师复核”。

## 2026-11-19 M0/M1 实施与部署（集成开发；用户“继续做 都做完”“搞完之后自动build 部署”）

- 提交 `56dd9ad`。M0：`get_settings` 只丢弃设置文件中残留的单引擎 `translation_key`，不再并入 `translation_keys`；`paper_ids.migrate` 启动时只给缺短号或与保留表不一致的论文分配，健康库不再每次重写 1184 行。
- M1（按本记录建议的输入边界实施，待架构师复核确认）：`paper_folders` 为唯一归属存储。导入到文件夹在同事务写关联表并在响应返回 `folder_ids`（修复本记录复现的缺口）；资料 PATCH 与 `/api/papers/bulk-update` 只收 `folder_ids` 数组，标量 `folder_id` 返回 400；`memberships` 单读、`replace`/删文件夹/ReadPaper 导入不再写旧列；前端三处回退及移动确认改为 `folder_ids`。一次升级 `schema_upgrades.folder_single_source`：恢复点→旧列值未在关联表的插为首个归属→逐篇集合核对→`DROP COLUMN folder_id`→台账；指向已删文件夹的旧值记入报告。旧备份包恢复时把包内 `papers.folder_id` 一次性转为归属（文件夹存在时）。
- 测试：新增 `tests/test_folder_single_source.py`（升级合并/删列/一次性、导入写归属、标量拒绝、旧包恢复同时转换文件夹与作者），更新两条旧用例；全量回归 `archive/qa/runs/20261119-024613-855354-full` PASS（Python 692、JS 461、MCP 21）。
- 部署 8421：部署前在线备份与“每篇显示的文件夹集合”指纹 `archive/engineering/ENG-20261119-004/deploy-m0-m1-20261119/`；启动升级恢复点 `app/data/before-folder-single-source-20261119-024705.sqlite3`。结果：`added_memberships` 0、`dangling_old_values` 0；1184 篇显示文件夹集合 0 变化，接口不再含 `folder_id`；papers 其余列摘要不变；页面资源 `index-D6_cGxfO.js` 与磁盘一致。
- 恢复：停服务，用部署目录的 `library-before.sqlite3` 覆盖正式库并回退到 `56dd9ad` 之前（旧代码依赖该列，须同时回退）。
- 未做：M2–M6；浏览器内真实拖放移动的正式库操作（只做了自动测试）。
