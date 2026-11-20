# ENG-20261120-016：按 ADR-07 完整落地后端（HOF-20261120-005 r2）

- 日期与时区：2026-11-20，America/New_York。
- 维护人／角色：开发工程师（Claude 开发聊天）。各阶段的代码由本聊天派出的开发子代理实施，本人审阅差异、复核检查、提交和部署；均为开发自测，不是独立 QA。
- 来源：架构师交接 [HOF-20261120-005 / r2](2026-11-20-015-notes-domain-handoff.md#hof-20261120-005-r2)（ENG-20261120-015）；依据 [07 · ADR](../architecture/07-backend-architecture-style.md)。无 PD 变更，不改行为。
- 基线：HEAD `626ec45`，`app/backend/` 无未提交改动。路由（方法 + 路径）105 条、MCP 工具 36 个，导出到 `archive/eng/ENG-20261120-016/baseline-626ec45.json`。导出脚本为同目录下的 `surface.py`，在本机忽略目录，不入库。

<a id="receipt"></a>
## 接收（MSG-20261120-ENG-008，回复 MSG-20261120-ARC-003）

- 接受 r2 全部范围，按阶段 A→F 顺序实施；每个阶段单独提交，全量 QA 通过后部署，并在下方追加该阶段的结果。
- 文件名与函数签名的取舍，以及与交接建议不同之处，写在各阶段的结果里。

## 阶段结果

<a id="stage-a"></a>
### 阶段 A｜笔记领域收口（MSG-20261120-ENG-009）

- **新建**：
  - `notes/rules.py`：纯规则 `COLORS`、`KINDS`、`organized_note`、`geometry`、`note_content`、`tags`；只依赖 `math`、`unicodedata`，出错时抛 `NoteError(status, detail)`。
  - `notes/service.py`：用例 create/store/update/delete、history `record`/`snapshot`/`replay_history`、`history_note_source`、`completed_translation_chain`、`history_state`/`replay`/`reorder` 及附件。
    - 依赖通过 `ctx`（或调用方连接 `c`）显式传入。
    - `http_errors` 把 `NoteError` 还原为原来的 HTTP 状态与文案。
  - `notes/routes.py`：`router(ctx)`，含历史、撤销/重做、排序、5 个附件端点和 bilingual 导出。
  - `reading/selection_anchors.py`（`rects`、`segments`）、`reading/activity.py`（阅读时长、统计）。
  - `storage/schema.py`：`migrate`，在 `context.initialize()` 中的调用位置不变。
- **迁移**：
  - `save_translation` 与 `GET …/translations` 归 `translation`。
  - 文件夹更新、批量更新、引用格式归 `library`（`folders.update`、`records.bulk_update`、`exports.citation`）。
  - 阅读时长与统计归 `reading`。
  - 标注导出整体并入 `notes/exports.py`。
  - `notes/exports.C`、`install` 已删除。
- **调用方**：`reading/routes.py`、`library/exports.py`、`translation/routes.py`、`context.py`（SQLite 函数注册）、两个脚本和 8 个测试都已改用新模块。MCP `WriteTools` 改为持有 `ctx`（`app_context`）。`app.py` 不再调用 `features.install`、`reading_exports.install`。
- **删除**：`reader_features.py`，不留转发模块。
- **与建议不同之处**：
  - `rects`、`segments` 放在 `reading/selection_anchors.py`，不放在 notes 规则里。它们是选区坐标，翻译也要用，这样翻译不依赖 notes。
  - 纯规则不 import fastapi，所以改为抛 `NoteError`，在服务层转换。
  - `save_translation`、`save_result` 改为要求调用方传入连接；原来由模块级 `C` 自行打开。
- **验证**：
  - `reader_features` 全仓 0 处引用。
  - 写 `notes` 的 SQL 共 7 处，都在 `notes/service.py`。
  - 路由 105 条、MCP 工具 36 个，与基线逐字节一致（`archive/eng/ENG-20261120-016/stage-A.json`）。
  - `BEGIN IMMEDIATE` 的 6 个位置与原来一一对应。
  - 新增 `tests/test_notes_instances.py`：两个临时库实例，一个新建、修改、撤销笔记，另一个不受影响。
  - 全量 QA `20261120-140401-941862-full` PASS。第一次运行 `…140221…` 因 `segments` 名称被局部变量遮蔽而失败，修正后重跑通过。
- **发现但未修**（行为问题，不混入本批）：
  - `integrations/readpaper/annotations.py` 有 `INSERT OR IGNORE INTO notes`，交接的 grep 匹配不到；归阶段 D。
  - 批量加标签用笔记标签规则（去 `#`、不区分大小写、截到 30 个），单篇修改用另一套规则（区分大小写、超过 30 个拒绝），两者不一致。
  - 附件上传/删除与阅读时长写入未取 `ctx.lock`；删除不存在的附件仍返回 `{ok: true}`。

<a id="stage-b"></a>
### 阶段 B｜翻译核心移出路由（MSG-20261120-ENG-010）

- **新建模块**：
  - `translation/plans.py`：审核快照（预览将发送什么）、设置指纹，以及一次性预览存储。
  - `translation/runs.py`：按快照发送单元、保存结果、覆盖记录与对话。
  - 原 `routes.py` 中的顶层函数和常量原样迁移，AST 对比一致。
  - 端点内联主体提出为 `plans.assistant_preview`、`runs.run_model_single`、`runs.run_model_requests`、`runs.run_engine_requests`，函数内的语句与原来一致。
- **`translation/routes.py`**：604 行减到 62 行，只剩 `router(ctx)`。网页入口自己的检查留在路由中，即预览令牌与过期、设置是否最新、Send / “I approve submission” 确认、取出并作废预览（ADR D3：各入口自行检查权限）。
- **MCP**：`integrations/mcp/translations.py` 改为调用 `plans`、`runs`，不再 import `translation.routes`。`app.py` 中两个 MCP lambda 改调 `translation_plans`。
- **与建议不同之处**：
  - 拆成 `plans` / `runs` 两个模块，不合成一个 `service.py`：这对应“审核快照”和“执行”两步，MCP 的 prepare 与 execute/retry 也正好分属两边。合成一个文件约 580 行。
  - `chats`、`translations` 两个 GET 端点仍在路由中（含 1 处 `execute(`），留到阶段 C 处理。
  - `translation/jobs.py` 的模块级状态留到阶段 E。
- **验证**：
  - import `translation.routes` 的地方只剩 `app.py` 和 `tests/test_app_assembly.py`；后者正是测试路由装配。
  - 对比含 `BEGIN IMMEDIATE`、锁、`commit()`、`rollback` 的函数，前后一致。隐式提交的 `with ctx.connect()` 块 12 → 12，各自留在原函数中，顺序不变。
  - 路由与 MCP 工具与基线逐字节一致。
  - 全量 QA `20261120-141017-077900-full` PASS。
- **发现但未修**：
  - 引擎整页/全文翻译的 `page` 没有校验：非数字时返回 500，越界时返回“没有可翻译的文字”而不是“页码无效”。
  - 无分段的选区预览，其 `page` 也未校验。
  - 单次选区翻译的对话记录和结果保存分在两个事务里，不是原子的；迁移前就是这样，未改变。

<a id="stage-c"></a>
### 阶段 C｜路由去 SQL、同一实体单一写入（MSG-20261120-ENG-011）

- **结果**：7 个 `routes.py` 中的 `execute(` 全部为 0（library 15、settings 11、reading 4、analysis 1、translation 1 已移出；notes 和 extension 原本就是 0）。SQL 移到所属领域：
  - library：`records.update_paper` / `delete_paper` / `search` / `create_from_metadata` / `demo_paper` / `reference_targets`、`folders.ordered` / `arrange` / `delete`、`sidebar_order.arrange`、`exports.library_bibtex`。
  - notes：`organized_count` 和 `recent_organized_count` 两个统计函数。
  - 新建 `reading/service.py`，包含 `paper_details`、`save_position`、`store_position`。
  - 新建 `settings/restore.py`，即 `merge` 的主体；路由只保留 413 检查、打开 ZIP 和 400 映射。
  - `translation/runs.chats`。
- **阅读位置写入只有一处**：`reading.service.store_position`。阅读器保存与 ReadPaper 标注都调用它。两条路径各自原有的校验保留不变：阅读器检查文件存在并调用 `valid_position`，ReadPaper 调用 `approximate_position`。没有加共同校验，因为那会改变 ReadPaper 导入的结果。
- **新建论文共用一套写入**：手动新建、PDF 导入、ReadPaper 导入、恢复四条路径都改用 `records.new_paper_row(values, authors=…)` 与 `insert_paper(c, row, short_id)`。
  - 作者规则用参数显式区分：手动 `user`、导入 `source`、恢复 `legacy`。
  - 有意保留的差异：只有手动新建会截断标题、年份、期刊、DOI 的长度，ReadPaper 导入的标题会修剪并在缺失时补上默认值，恢复原样复制；只有 ReadPaper 会限定重要度范围；新建时都不去掉 doi.org 前缀。
  - 同一事务内 `ids.assign` 提前执行，结果不可见。
  - 新增 `tests/test_new_paper_write.py`：逐字段核对四条路径的存储值。同一测试在 HEAD 代码上也通过，所以存储值没有变化。
- **验证**：
  - 对比含 `BEGIN IMMEDIATE`、锁、`commit`、`rollback` 的代码块和 `ctx.connect()` 块：每个迁移的块形状和顺序都不变，没有增删提交或回滚。
  - 路由与 MCP 工具与基线逐字节一致。
  - 全量 QA `20261120-142101-261912-full` PASS（Python 819 项）。
- **发现但未修**：
  - `POST /api/metadata` 写入时没取锁，DOI 查重与插入不是原子的；DOI 重复时先返回已存在的论文，不再校验作者。
  - 手动新建不校验年份（PATCH 要求 1000–9999），也不去 DOI 前缀。
  - 恢复出错时只读连接没有关闭，整个合并在 `async` 路由里同步执行。
  - `delete_paper` 在锁外读取论文。
  - 脚本 `scripts/correct_reading_positions.py` 仍直接写阅读位置，不在本批范围内。

<a id="stage-d"></a>
### 阶段 D｜入口适配器只经领域函数访问业务表（MSG-20261120-ENG-012）

- **结果**：`integrations/` 下所有业务表的读写都改为调用领域函数。迁过去的 SQL 文本原样保留；新增的领域函数都接收调用方的连接 `c`，自己不开连接、不取锁、不提交，所以 MCP 台账和业务写入仍在同一事务里。
  - mcp：
    - 笔记与历史视图（原 `NOTE_SQL`/`HISTORY_SQL`）移到 `notes.note_views` / `history_rows`。
    - 页面文字移到新建的 `library/page_text.py`。
    - 文件夹、附件、论文的查询，以及 `UPDATE papers SET updated` 改用 `folders.*`、`notes.attachment_rows`、`records.find` / `summaries` / `touch` / `exists`。
    - 译文归属改用 `translation.history.result_owner`。
  - extension：查询存在性、文件夹树与归属改用 `records` / `folders`；加入文件夹整块改用 `records.add_to_folders`，409 仍由适配器返回。台账查询 `_outcome` 由一次 LEFT JOIN 改为“先查台账、再查论文”两次读取：在事务里两次读取属于同一事务；非事务读取时，若论文在两次读取之间被删除，结果是 `deleted`，与 JOIN 在删除后的结果相同。
  - readpaper：
    - 来源与迁移表的读写、`stable`、`imported_native_ids`、报告查询移到新建的 `library/readpaper_sources.py`。
    - `INSERT OR IGNORE INTO notes` 改为 `notes.insert_converted`，SQL 与 13 个值不变，不写历史。
    - 文件夹、页面文字、论文查重改用 `folders.import_folder` / `link`、`page_text.insert`、`records.with_pdf`。
- **适配器自有表**（按 schema 核对）：
  - mcp：`mcp_operations`、`mcp_tasks`、`mcp_artifacts`、`mcp_reader_commands`、`mcp_translation_tasks`、`mcp_translation_units`。
  - extension：`extension_imports`；另有一次性重建台账时使用的 `extension_imports_next`，以及读取系统目录 `sqlite_master`。
  - readpaper：无。`readpaper_sources` / `readpaper_migrations` 由 `library/folders.py` 建表、由恢复流程备份、由 `reading/positions` 读取，所以归 library。
- **反向依赖**：`library/routes.py` 不再 import `integrations.readpaper.report`；全部领域和 storage 中没有任何 `backend.integrations` 引用。
- **新增检查** `tests/test_architecture_sql.py`（4 项）：
  - 用 `ast` 扫描 `integrations/` 下所有字符串里的表名，要求只出现上面的自有表。
  - 所有 `routes.py` 不含 `execute(`；领域和 storage 不引用 integrations。
  - 在迁移前的代码上运行，会如预期地失败。
- **验证**：
  - 16 个改动文件逐个函数对比 BEGIN、锁、`commit`、`rollback`、`connect()`、`with c:` 的位置，前后完全一致；新增的领域函数里没有这些。
  - 路由与 MCP 工具与基线逐字节一致。
  - 全量 QA `20261120-143028-878659-full` PASS（Python 823 项、MCP 端到端套件通过）。
- **留待后续（不在本阶段）**：
  - 领域之间仍直接读对方的表：reading 读 `readpaper_sources`，translation 读 `page_text`，notes 视图联表 `papers`，translation 历史读 `notes`。交接没有要求处理，留给架构师判断。
  - `readpaper/report.py` 的 `install()` 与模块级 `C` 归阶段 E。

<a id="stage-e"></a>
### 阶段 E｜依赖显式化与实例隔离（MSG-20261120-ENG-013）

- **删除的模块级状态和 `install()`，以及它们现在所在的位置**：
  - `translation/jobs.py` 的 `C`、`THREADS`、`WORKER_LOCK`：新建 `Workers` 对象（线程表和锁），每个 ctx 一份，即 `ctx.translation_jobs`。`get_job`、`run_job`、`launch` 改为以 ctx 为第一个参数；`install` 改为 `router(ctx)`。
  - `integrations/readpaper/report.py` 的 `C`：删除。`inspect_source` 改为接收文件目录参数；`install` 改为 `router(ctx)`。
  - `library/metadata_repair.py` 闭包中的待确认批次：移到 `ctx.repair_batches`；`install` 改为 `router(ctx)`。
  - `integrations/mcp/access.py` 的 `install()` 拆成三部分：`build(ctx, save_settings)` 组装 MCP 对象，保存在 `ctx.mcp_access`（原 `app.state.mcp_access`）；`no_cache` 中间件；`router(access)`。
  - `integrations/mcp/readers.py` 的 `install()` 改为 `router(hub)`，仍最先注册。
  - 其他：没有 `global`；剩下的模块级 dict/set 都是常量，没有任何修改它们的代码。
- **`app.py`**：只做以下几件事，不再有任何 `install(` 调用。
  - 生命周期。
  - 中间件，顺序与原来相同：先 `local_only`，再 `no_cache`。
  - 用 `mcp_access.build` 组装 MCP。设置保存仍放在 `settings.routes`，所以只有 `app.py` import 路由模块。
  - 按原顺序 `include_router`，最后注册静态站点。
- **后台翻译任务**：
  - 线程只登记在 `ctx.translation_jobs`。启动、结束清理与恢复都按原来的取锁顺序：先 `workers.lock`，再 `ctx.lock`，最后 `connect()`。
  - 重启语义不变：`migrate()` 把运行中的任务改为已暂停、把运行中的单元改回待处理；启动时不会自动重新执行；关闭时也不停止线程（仍是守护线程）。
- **新增测试** `tests/test_instance_isolation.py`（取代阶段 A 的 `test_notes_instances.py`）：在同一进程中用两个临时数据目录各建一个实例，覆盖以下操作，每项都只在本实例可见：
  - 笔记新建、修改、撤销。
  - 论文新建与修改、设置保存。
  - MCP `create_folder` 的操作台账：A 有 1 条、B 有 0 条。
  - 本机翻译任务（用替身翻译函数，不访问外部服务）：A 的线程仍在运行时，B 能恢复并完成自己的任务。
  - 关闭 A 的生命周期后，B 仍能正常读写，A 的线程只从 A 的登记表中移除。
  - 阶段 A、C 在测试中加的“保存并恢复模块级字典”的权宜代码已删除。
- **验证**：
  - 全仓没有 `install(`、`global`，也没有被修改的模块级容器。
  - 锁与事务：`jobs.py` 中 7 处 `with ctx.lock, ctx.connect()` 与原来的 `C['LOCK']` 位置一一对应，`workers.lock` 用在原 `WORKER_LOCK` 的两处，其余文件的 `lock` / `connect` 位置不变。
  - 路由与 MCP 工具与基线逐字节一致；路由注册顺序、中间件顺序也与 HEAD 一致（只有中间件函数名由 `mcp_no_cache` 改为 `no_cache`）。
  - 全量 QA `20261120-143833-746624-full` PASS（Python 824 项）。
- **行为说明**：只有多实例时才有差别。原来进程级的线程表会让一个实例的运行中任务阻止另一个实例恢复，现在按实例隔离，这正是本阶段的目标；生产环境只有一个实例，行为不变。
- **发现但未修**：
  - 元数据修复批次在 `run` 中途遇到循环外的异常时，会一直停在 running，直到过期。
  - 关闭时不暂停也不等待翻译线程，中断的任务要到下次启动时由 `migrate` 恢复（与原来相同）。
