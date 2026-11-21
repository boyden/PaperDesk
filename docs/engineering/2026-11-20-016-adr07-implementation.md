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

<a id="stage-f"></a>
### 阶段 F｜自动检查（MSG-20261120-ENG-014）

- **依赖**：
  - `app/requirements.txt` 加入 `import-linter==2.5.2`。
  - 锁文件 `requirements-lock.txt` 新增 `import-linter==2.5.2`、`grimp==3.13`；锁文件只做精确版本固定，不含哈希。
  - 按锁文件安装进 `app/.venv`，`pip check` 无问题。
- **配置** [app/.importlinter](../../app/.importlinter)（根包 `backend`）：4 条契约，都不使用 `ignore_imports`。
  1. `domains-not-depend-on-adapters`：library、reading、notes、translation、analysis、settings、storage 不得 import `backend.integrations` 或 `backend.app`（直接和间接都算）。
  2. `infrastructure-not-depend-on-domains`：storage 不得 import 任何业务领域或 integrations。
  3. `routes-only-imported-by-app`：`backend.**.routes` 只允许 `backend.app` import（protected 契约，覆盖现有 7 个路由模块和以后新增的）。
  4. `adapters-independent`：mcp、extension、readpaper 三者互相独立。
- **与 07 页 D6 草案的差异**（请架构师复核后更新 07 页）：契约 1 加入了 storage；契约 3、4 是新增的。`backend.context` 负责组装依赖，同时 import 领域和适配器，因此不在任何契约中；没有领域 import 它。
- **为通过契约而改的代码**：
  - 新增 `app/backend/__init__.py`：import-linter 要求 `backend` 是普通包，不能是命名空间包；import 路径不变。
  - `storage/schema_upgrades.py` 原来 import `library.authors`，违反契约 2。现改为由 `context.py` 把作者转换函数作为参数传入 `authors_list`，转换逻辑不变；对应改了 `tests/test_paper_authors.py` 的两处调用。
- **QA**：`run_qa.py full` 新增第 6 步 `imports`（`lint-imports --config .importlinter --no-cache`），失败即 QA 失败；`.importlinter` 一并复制并计入源码指纹。
- **源码检查**：`tests/test_architecture_sql.py` 新增 `test_pure_rule_modules_import_no_io`，要求 `notes/rules.py` 和 `reading/opening_position.py` 不 import sqlite3、fastapi、starlette、time、datetime，并且它们 import 的后端模块也必须是纯规则模块。阶段 D 的三项检查保留：路由无 SQL、适配器只访问自有表、领域不引用 integrations。
- **违规演示**：每条契约和每项源码检查都用一行临时改动验证过，均如预期报错，之后已恢复，工作区差异与演示前逐字节一致。例如：
  - 在 `library/ids.py` 中 import mcp，契约 1 报错；
  - 在 `storage/schema.py` 中 import `library.ids`，契约 2 报错；
  - 在 `library/records.py` 中 import `reading.routes`，契约 3 报错；
  - 在 `mcp/reads.py` 中 import `readpaper.report`，契约 4 报错；
  - 往 `notes/routes.py` 加入 `execute`、往适配器加入 `FROM papers`、往 `notes/rules.py` 加入 `import sqlite3`，对应的测试都失败。
  - 完整日志在 `archive/eng/ENG-20261120-016/`（草稿区副本）。
- **验证**：`lint-imports` 显示 4 条全部 KEPT；全量 QA `20261120-144415-466099-full` PASS，6 个步骤都通过（Python 825 项）；路由与 MCP 工具与基线逐字节一致。

<a id="completion"></a>
## 完成判据核对（最终候选）

| # | 判据 | 结果与证据 |
|---|---|---|
| 1 | `reader_features.py` 不存在，全仓无引用 | 满足；`grep -rn reader_features app/` 0 处 |
| 2 | 写 `notes` 的 SQL 只在 `backend/notes/` | 满足；含 `INSERT OR IGNORE`，全部 8 处都在 `notes/service.py` |
| 3 | 所有 `routes.py` 无 `execute(`；除 `app.py` 外无模块 import `*.routes` | 满足；7 个文件均为 0；契约 3 KEPT |
| 4 | `integrations/` 只访问自有表；`library` 不 import `integrations` | 满足；`test_architecture_sql`；契约 1 KEPT |
| 5 | 无模块级可变依赖、线程注册表或 `install()`；`app.py` 无 `install(` | 满足；`grep install(` 0 处，没有 `global` |
| 6 | 两实例隔离：笔记、文献、设置、本机翻译任务、MCP 台账 | 满足；`tests/test_instance_isolation.py`，并覆盖关闭一个实例后另一个仍可用 |
| 7 | import-linter 已加入依赖与锁文件，4 条契约和源码检查都在 `run_qa.py full` 中执行并通过 | 满足；QA 第 6 步 `imports` PASS |
| 8 | 路由清单与 MCP 工具清单与基线逐条一致 | 满足；每个阶段都比对过，最终输出与 `baseline-626ec45.json` 逐字节一致（路由 105 条，MCP 工具 36 个） |
| 9 | 最终候选全量 QA PASS | 满足；`archive/qa/runs/20261120-144415-466099-full/RESULT.md` |
| 10 | 02 页后端表格按最终结构更新 | 满足；[02 · 模块职责](../architecture/02-module-boundaries.md) 第 1 节已按领域包重写，删除了 `install()` 的旧描述 |

- **请架构师逐条核对后关闭交接**，并按交接要求同步 07 页（契约实际配置与 D6 草案的差异，见阶段 F）和 04 · ARCH-004。以上均为开发自测，不代表独立 QA。
- **各阶段“发现但未修”的行为问题需另行排期**，没有混入本批：元数据新增未取锁、页码未校验、附件和阅读时长写入未取锁、批量标签与单篇标签规则不一致等。
- **交接未要求、留给架构师决定**：领域之间仍有直接读对方表的情况，例如 translation 读 `page_text`、notes 视图联表 `papers`。
- 数据：没有操作正式库，没有改 schema。每个阶段提交后都用 `run.py` 重启 8421 部署；回退方法是按阶段 `git revert`，数据无需恢复。

<a id="r3-receipt"></a>
## r3 接收（MSG-20261120-ENG-017，回复 MSG-20261120-ARC-004/005）

- 接受 HOF-20261120-005 r3 全部范围：阶段 G–L，对应 ADR-07 补充决定 D8–D12。按 G→L 顺序实施，每个阶段单独提交，全量 QA 通过后部署，结果追加在下方。
- 新基线：HEAD `f851964`，`app/` 无未提交改动。路由与 MCP 工具清单与 r2 基线逐字节相同（`archive/eng/ENG-20261120-016/baseline-f851964.json`）。
- 阶段 H 要求错误响应不变，因此动手前先抓取代表性错误（未找到、输入无效、冲突）在 HTTP 和 MCP 两条路径上的状态码、`detail` 和错误码，作为对照基线。

<a id="stage-g"></a>
### 阶段 G｜笔记接口与笔记导出归 notes（MSG-20261120-ENG-018）

- **先行基线**（动代码前采集，后续每个阶段都用来对照）：
  - `archive/eng/ENG-20261120-016/errors.py` → `errors-1cbb271.json`：HTTP 52 例、MCP 34 例，覆盖未找到、输入无效、冲突、前置条件不满足四类，记录状态码、`detail` 与 MCP 错误码。
  - `exports.py` → `exports-1cbb271.json`：用一篇包含 8 种笔记的固定样例论文，对 HTTP 和 MCP 两条路径的 md、html、带标注 PDF、bib、原文 PDF、报告与笔记列表的输出取 sha256。
  - `route_match.py`：在 51,255 个“方法 + 路径”样本上，记录每个请求最先匹配到哪个路由处理函数。
- **迁移**：
  - `/api/notes` 的 GET、POST、PATCH、DELETE 从 `reading/routes.py` 移到 `notes/routes.py`；`/export/pdf/report` 移到 `notes/routes.py`。
  - `paper_notes` 移到 `notes/service.py`。`NOTES_SQL` 与已有的 `NOTE_VIEW` 文本相同，删除后改用后者。
  - `notes/exports.py` 新增 `annotation_report`、`annotated_pdf`、`notes_document`。
  - `library/exports.py` 只保留文献相关部分：`library_bibtex`、`papers_bibtex`、`citation`，以及导出分派 `paper_export`。
- **导出分派**：`GET /api/papers/{pid}/export/{kind}` 只有一个处理函数，在 `library/routes.py`，判断顺序不变：先拒绝不支持的类型（400），再查论文。`original`、`bib` 由 library 处理，`pdf`、`md`、`html` 交给 notes。
- **MCP**：导出映射移到 `integrations/mcp/access.py` 的 `build()` 中，web 与 MCP 共用同一个分派函数。
- **验证**：
  - 路由与 MCP 工具与 `baseline-f851964` 逐字节一致。
  - 错误对照与 `errors-1cbb271` 一致；导出字节对照与 `exports-1cbb271` 一致。
  - 路由匹配结果迁移前后一致，只有 `/openapi.json` 中路径的排列顺序变了，路由集合不变。
  - `lint-imports` 4 条通过。
  - 全量 QA `20261120-152212-340915-full` PASS（Python 838 项）。
- **library 中剩下的 notes 读取**：`records.py` 中两处笔记计数和一处搜索存在性 join，都属于 D10 允许的只读计数和存在性查询，不列出笔记。
- **发现但未修**：
  - 删除不存在的文件夹返回 200。
  - `GET /api/notes?paper_id=<不存在>` 返回 `[]`，不是 404。
  - 论文 PATCH 不带 `expected_fields` 时直接保存，不像笔记那样做比较后更新；这可能是有意设计。
  - MCP 导出映射中“Unsupported export kind”分支实际执行不到。

<a id="stage-h"></a>
### 阶段 H｜领域错误（D8，MSG-20261120-ENG-019）

- **错误类**：新建 `backend/shared/errors.py`。基类 `DomainError(message)`，每个子类有固定的 `code` 与 HTTP 状态：

  | 子类 | 状态 |
  |---|---|
  | `InvalidInput` | 400 |
  | `PreconditionFailed` | 403 |
  | `NotFound` | 404 |
  | `Conflict` | 409 |
  | `TooLarge` | 413 |
  | `Unprocessable` | 422 |
  | `Busy` | 429 |
  | `OperationFailed` | 500 |
  | `UpstreamFailed` | 502 |
  | `Unavailable` | 503 |
  | `UpstreamTimeout` | 504 |

  - D8 只列了 4 个子类。另外 7 个是因为现有代码中确实有 413、422、429、500、502、503、504 的抛出点；为保证每个子类只对应一个状态，没有做实例级覆盖。
  - `NoteError` 并入 shared。
  - `app.py` 注册一个处理器，返回 `{"detail": message}` 和对应状态，与原 `HTTPException` 的响应体相同。
- **抛出点清单**：共 221 处，原样转换，明细见 `archive/eng/ENG-20261120-016/stage-H-raise-inventory.tsv`。按状态：400 有 158 处、409 有 30 处、404 有 18 处、403 有 6 处、502 有 4 处，413、422、429、500、504 各 1 处。
  - 其中 21 处在 `settings/routes.py` 的 `save_settings`：MCP `update_preferences` 会调用它，原来靠捕获 `HTTPException` 处理错误，所以一并转换。
- **为移除领域中的 fastapi 而做的改动**：
  - `translation/jobs.py`、`library/metadata_repair.py` 中的路由改为普通函数，端点改在本领域 `routes.py` 注册，函数名和路由匹配都不变。
  - 去掉 `Export.response()`，由路由的 `download()` 包装响应。因为路由之间不能互相 import，这个函数在三个路由文件中各有一份。
  - `BrowserAdmin.open` 返回 `(cookie, csrf)`，由路由设置 cookie。
- **适配器**：`except HTTPException` 从 11 处减到 0 处。MCP 改为按 `code` 映射错误码：

  | 领域错误 | MCP 错误码 |
  |---|---|
  | `NOT_FOUND` | `NOT_FOUND` |
  | `CONFLICT` | `CONFLICT`（可重试） |
  | `TOO_LARGE` | `LIMIT_EXCEEDED` |
  | 5xx 类 | `INTERNAL_ERROR` |
  | 其他 | `VALIDATION_ERROR` |

  - tasks 中 `CONFLICT`、`UNAVAILABLE` 仍可重试，preferences 与 translations 的原有映射保留。
  - 扩展提交改为捕获 `DomainError`。
  - `.importlinter` 中把 `backend.shared` 加入基础设施契约。
- **验证**：
  - 先用 HEAD 代码在草稿区生成错误对照基线 `errors-aa6a7d4.json`，在原 85 例之外新增 413、403、502/504、503 等 9 例，共 94 例；改动后的输出与它逐字节一致，原 85 例也与 `errors-1cbb271` 一致。
  - 导出字节、路由与 MCP 工具、路由匹配均一致。
  - 新增 `tests/test_domain_errors.py`（4 项）：把未找到、输入无效、冲突三类错误在 HTTP 与 MCP 两条路径上的状态码、`detail` 和 MCP 错误码写死断言。
  - `test_architecture_sql.py` 增加 D8 检查：领域模块不 import fastapi/starlette，适配器中没有 `except HTTPException`。
  - `lint-imports` 4 条全部通过；全量 QA `20261120-155353-076542-full` PASS。
- **事故：测试误用正式库**。
  - 经过：子代理手动运行 pytest 时没有设置 `PAPERDESK_DATA`。有测试模块在 `test_workflows` 设置临时目录之前就 import 了 `backend.app`，于是一部分 `test_translation_jobs` 测试在正式库 `app/data` 上运行了导入、翻译任务、删除和备份恢复。
  - 只读核查（15:49 与 15:55）：
    - 正式库共 1189 篇，即原来的 1188 篇加 1 篇遗留测试论文 `812f3eecf02842eb9b42c8dd1a294715`（标题 “Reader interaction test”，15:48:44）。
    - 这篇论文带一个状态为 running 的测试翻译任务 `2ac3c584…`；库中没有其他翻译任务，所以没有用户任务被暂停。
    - 笔记 4029 条，最新一条在 02:33，没有变化。
    - 近 3 小时没有其他新增论文；恢复只合并、不覆盖。
  - 未处理：遗留的测试论文等用户决定是否删除，没有擅自修改正式库。
  - 防止再发生：新增 `tests/conftest.py`，未设置 `PAPERDESK_DATA` 时自动改用临时目录，指向 `app/data` 时直接拒绝运行；已验证两种情况。
- **清理（2026-11-20，用户确认“Yes, delete it”后）**：通过 `DELETE /api/papers/812f3eecf02842eb9b42c8dd1a294715` 删除遗留的测试论文，返回 200。正式库恢复为 1188 篇；翻译任务 0 个，测试任务随论文一并删除；笔记仍为 4029 条。
- **发现但未修**：`test_translation_jobs.py` 中有一行未使用的 `HTTPException` import。

<a id="stage-i"></a>
### 阶段 I｜路由只做转接（D9，MSG-20261120-ENG-020）

- **移出的逻辑**（端点函数名都没变）：
  - library：新建 `library/service.py`，包括文献列表、价值指标（时区与时间计算）、文件夹新建与修改、批量更新。发现论文的预览与运行（httpx、随机令牌）移到 `metadata_repair.py`。示例 PDF 的生成（pymupdf）移到 `pdf_import.demo`。引用格式改为 `citation(ctx, pid, style)`。
  - settings：新建 `settings/service.py`，包括读取与保存设置、健康检查、备份打包（tempfile、sqlite3、zipfile）和恢复。路由只保留 413 大小检查；`app.py` 中 MCP 改为调用 `settings_service.save_settings`。
  - reading：PDF 路径、页面版式、文字与坐标、页面 PNG 清晰度上限、篇内搜索移到 `reading/pdf_pages.py`。检查顺序不变：先查页码范围，再查 NaN 缩放；先返回论文 404，再拒绝空查询。合并成 `pdf.py` 留到阶段 K。
  - analysis：新建 `analysis/service.py`，包括参考文献匹配、优先分析和图表列表；路由只组装 202 响应。
  - translation：路由不再使用 `time`，改用 `plans.pending` 和 `runs.translations`。网页端的批准检查仍留在路由中（D3）。
  - extension：改从本适配器的 `access.py` 取会话时长，不再 import `settings.admin`。
- **D9 检查**：`test_architecture_sql.py` 新增路由 import 白名单 `ROUTES_ALLOWED_IMPORTS`，只允许以下几项，每项都在测试注释中写明理由：
  - fastapi；
  - `starlette.background`：备份完成后清理临时目录；
  - `typing`；
  - `urllib.parse`：生成符合 RFC 5987 的下载文件名；
  - `backend.shared.errors`；
  - 本领域的模块。

  测试同时断言至少有 7 个路由文件，用改动前的 `library/routes.py` 验证过会报错。pydantic 没有任何地方使用，所以没有放进白名单。
- **锁与事务**：路由中原有 15 处 `ctx.lock`、`ctx.connect`、`ctx.pdf`、`sqlite3.connect`，改动后为 0；每一处都一对一移到新函数，作用范围不变。前后清单在 `archive/eng/ENG-20261120-016/stage-I-locks-{before,after}.txt`。
- **验证**：
  - 路由与 MCP 工具、94 例错误响应、导出字节、路由匹配都与基线逐字节一致。
  - 另外对迁移的端点发出约 45 个请求，在 HEAD 与改动后各跑一次，比对状态码、响应头、`detail` 与字节哈希，结果一致（自动生成的 id 和时间戳除外）。
  - `lint-imports` 4 条全部通过，架构检查 7 项通过。
  - 全量 QA `20261120-172254-945560-full` PASS（Python 844 项）。
- **未做（属阶段 J）**：MCP `access.py` 中仍有一份重复的参考文献匹配逻辑。

<a id="stage-j"></a>
### 阶段 J｜写入所有权与公开模块（D10、D11，MSG-20261120-ENG-026）

- **公开模块**：每个领域的 `__init__.py` 新增 `PUBLIC_MODULES` 常量，供检查读取，并在文档字符串中写明每个额外公开模块的理由。

  | 领域 | 公开模块 |
  |---|---|
  | library | `service`、`records`、`folders`、`pdf_import`、`readpaper_sources`、`authors`（阶段 K 中 `authors` 并入新的 `rules`） |
  | reading | `service`、`rules`、`pdf` |
  | notes | `service`、`rules`、`exports` |
  | translation | `service`、`plans`、`transports` |
  | analysis | `service` |
  | settings | `service` |
  | storage | 无，只供装配层使用 |

  - library 额外公开的模块：
    - `records`、`folders`：在调用方事务内读写的批量接口，供导入、恢复和适配器使用；因体量大，没有并入 `service`（D12）。
    - `pdf_import`：PDF 文件适配。
    - `readpaper_sources`：ReadPaper 适配器访问相关表的唯一入口。
    - `authors`：纯作者编解码，笔记导出用它打印作者行。
- **迁移与合并**：
  - reading：新建 `rules.py`，由 `selection_text`、`selection_anchors` 与 `positions` 中的纯判断部分合并而成；新建 `pdf.py`，由 `pdf_pages`、`pdf_coordinates` 合并；`positions` 中读数据库的部分并入 `service`。这已完成阶段 K 中 reading 合并的大部分。
  - library：`page_text`、`sources`、`exports` 并入 `service`，函数相应改名；`bibtex` 从 `notes/exports` 移到 library。
  - `Export` 数据类移到 `shared/export.py`。
  - translation：`history` 与 `runs` 合并为 `service`；`LABELS` 移到 `transports`，消除两者之间的循环 import。
  - settings：`admin` 并入 `service`。
  - analysis：新建 `service.matched_references`，web 与 MCP 共用，删掉 MCP 中重复的参考文献匹配。
  - 脚本和 9 个测试文件随之更新。
- **恢复写入**：`settings/restore.py` 不再含任何写入 SQL。
  - library、notes、translation、reading、analysis 各自提供 `BACKUP_TABLES` 和 `merge_backup_rows`，restore 通过 `OWNERS` 映射把每张表交给它的所有者写入。
  - 运行中的任务改为暂停、运行中的单元改回待处理，这条规则移到 `translation.service`。
  - 仍在同一个 `with ctx.lock, ctx.connect()` 中执行，语句、顺序、行过滤都与原来一致。
- **所有权表**（检查所用，与 D10 相同，另加 3 张）：
  - 需架构师补进 D10 的 3 张表：`paper_sources`（library）、分析缓存的 `results` 和 `quarantine`（analysis）。
  - 共审计 152 条写入语句，越权写入只有恢复中的那两处，已改；替换 PDF 功能新加的写入原本就在各自所有者中。
- **新增检查**（`test_architecture_sql.py` 共 10 项）：
  - D10：每条写入归属其所有者；运行时才确定表名的写入，只能写本模块 `BACKUP_TABLES` 中的表；reading 之外的 `UPDATE papers` 不得修改阅读位置列；restore 覆盖的每张表都有且只有一个所有者。
  - D11：跨领域和适配器的 import 只能引用 `PUBLIC_MODULES` 中的模块，共检查 99 处。
  - 用 5 个故意违规逐一验证，检查均报错，验证后已恢复；在 HEAD 代码上运行时，恰好报出 restore 中的两处写入。
- **验证**：
  - 从 HEAD `d16542e` 重新生成基线 `*-d16542e.json`（因为 `paper_sources` 改变了论文详情的输出）。路由、错误、导出、路由匹配与它们逐字节一致，错误输出也与 `errors-aa6a7d4` 一致。
  - 锁与事务清单在 `stage-J-locks-{before,after}.txt`：唯一变化是 web 与 MCP 两处参考文献匹配的 `connect` 合并为共用函数中的一处，每个请求仍在同一位置打开一个连接。
  - `lint-imports` 4 条全部通过；全量 QA `20261120-181424-794039-full` PASS（Python 871 项）。
- **未覆盖**：
  - `records.bulk_update` 本身不限制可写的列，由唯一调用方 `library.service.bulk` 限制。
  - 建表与改表语句（DDL）不在 D10 检查范围内。

<a id="stage-k"></a>
### 阶段 K｜文件粒度（D12，MSG-20261120-ENG-027）

- **reading 的最终结构**：
  - `routes.py`（61 行）、`service.py`（136 行，并入了 `activity.py`）、`rules.py`（136 行）、`opening_position.py`（120 行）、`pdf.py`（109 行）。
  - `opening_position.py` 单独保留：07 页把它链接为纯规则的样板，合并会让链接失效；而且它是一个独立主题，超过 100 行。理由已写进它的文档字符串。
- **合并**：
  - `library/authors.py`（73 行）、`terms.py`（52 行）、`ids.py`（49 行）按依赖类型拆分重组：
    - 作者与术语的编解码、`valid_short_id` 放入新的纯规则模块 `library/rules.py`（131 行）。
    - 短号分配与迁移等需要数据库的函数并入 `records.py`。
    - library 的 `PUBLIC_MODULES` 改为 `service`、`rules`、`records`、`folders`、`pdf_import`、`readpaper_sources`。
  - `integrations/mcp/preferences.py`（51 行）并到 `reads.py` 末尾，因为它本来就依赖 `reads.py` 中的 `ReadError` 与 `revision`。
- **保留的小文件**（理由写在各自的文档字符串中）：
  - `analysis/worker.py`：独立进程的入口。
  - `settings/routes.py`：settings 领域中唯一使用 web 框架的文件。
  - `shared/export.py`（22 行）：shared 中没有 service 或 rules 可以并入，而 `errors.py` 专门放领域错误。这一条理由最弱，若架构师希望合并，可以合并。
- **超过 400 行的文件**，都没有拆分，理由如下：

  | 文件 | 行数 | 不拆的理由 |
  |---|---|---|
  | `mcp/readers.py` | 767 | 一个阅读器登记表加命令状态机（`ReaderHub`），拆开会切断同一个类 |
  | `mcp/tasks.py` | 633 | 导入、导出、产物与取消共用同一套 `mcp_tasks` 生命周期函数 |
  | `mcp/reads.py` | 626 | 读取类工具共用参数校验、游标和版本函数；preferences 也用这些函数 |
  | `notes/service.py` | 579 | 所有笔记用例共用笔记行、60 步历史和调用方事务的约定 |
  | `mcp/access.py` | 519 | 都围绕同一个连接对象：配对与连接状态、`build()` 组装、路由 |
  | `mcp/translations.py` | 507 | 一种任务类型及其单元状态机 |
  | `mcp/writes.py` | 488 | 写入工具共用操作台账和校验函数 |
  | `translation/plans.py` | 405 | 只略超 400 行，单一主题：审核快照与设置指纹 |
- **纯规则检查**：
  - `reading/rules.py` 和新的 `library/rules.py` 加入纯规则模块清单。
  - 规则由“不能 import `datetime`”改为“不能读取时钟”：禁止 `time.time`、`monotonic`、`perf_counter`、`localtime`、`datetime.now`/`utcnow`/`today`、`date.today` 等，允许 `fromisoformat` 之类的解析。仍禁止 import sqlite3、fastapi、starlette。
  - 演示：加入 `datetime.now()` 后检查失败，改成 `fromisoformat` 后通过；演示后已恢复。
- **验证**：
  - 路由、错误、导出、路由匹配与 `*-d16542e` 基线逐字节一致。
  - 锁与事务方面，唯一的变化是两个函数改名（`add_reading_seconds`、`reading_statistics`），各自仍打开一个连接。
  - `lint-imports` 4 条全部通过，架构检查 10 项通过。
  - 全量 QA `20261120-182134-499103-full` PASS（Python 871 项）。

<a id="stage-l"></a>
### 阶段 L｜检查与文档（MSG-20261120-ENG-028）

- **源码检查**：各项已在前面的阶段加入 `tests/test_architecture_sql.py`，共 10 项，都在 `run_qa.py full` 中执行。
  - D8：领域模块不 import fastapi/starlette，适配器中没有 `except HTTPException`（阶段 H）。
  - D9：`routes.py` 的 import 白名单（阶段 I）。
  - D10：写入只在表的所有者中，阅读位置列只由 reading 更新（阶段 J）。
  - D11：跨领域只 import `PUBLIC_MODULES`（阶段 J）。
  - 纯规则模块：已加入 `reading/rules.py` 与 `library/rules.py`，规则改为“不读取时钟”（阶段 K）。
- **文档**：[02 · 模块职责](../architecture/02-module-boundaries.md) 第 1 节后端表按最终结构重写。包括 shared、每个领域的公开模块与写入的表、适配器自有表，以及 D8–D11 检查的概要。只提交了本表；该文件中架构师尚未提交的改动没有并入本次提交。

<a id="r3-completion"></a>
## r3 完成判据核对（最终候选 HEAD `8226c6a` + 02 页）

| # | 判据 | 结果与证据 |
|---|---|---|
| 1 | reading 中没有 `/api/notes` 和导出处理；library 不再查询 notes 表来列出笔记 | 满足。reading 中 0 处；library 中剩下 3 处 notes 读取（两处计数 join、一处搜索存在性 join），属于 D10 允许的只读查询 |
| 2 | 领域模块与 `context.py` 不 import fastapi/starlette；`integrations/` 中 `except HTTPException` 为 0 | 满足。grep 结果为 0，D8 检查通过 |
| 3 | 未找到、输入无效、冲突三类代表性错误，HTTP 与 MCP 两条路径都有断言 | 满足。`tests/test_domain_errors.py`；94 例错误对照与基线逐字节一致 |
| 4 | 所有 `routes.py` 符合 import 白名单，不含 pymupdf、httpx、sqlite3、zipfile、tempfile | 满足。D9 检查通过 |
| 5 | 写入所有权检查通过；`settings/restore.py` 不直接写其他领域的表 | 满足。D10 检查通过；restore 通过 `OWNERS` 交给各领域写入 |
| 6 | 公开模块检查通过；每个领域的 `__init__.py` 列出额外公开模块及理由 | 满足。7 个领域都有 `PUBLIC_MODULES`，D11 检查通过 |
| 7 | reading 按建议结构合并；少于约 50 行的文件已合并或写明理由；超过约 400 行的文件各有一句理由 | 满足。reading 为 5 个文件；保留的小文件和超长文件的理由见阶段 K |
| 8 | 路由与 MCP 工具清单和新基线逐条一致；两实例隔离测试与全量 QA 通过；02 页已更新 | 满足。与 `baseline-d16542e` 逐字节一致（`f851964` 之后加入的功能只新增响应字段，没有新增路由）；`test_instance_isolation.py` 在全量 QA 中通过；全量 QA `20261120-182134-499103-full` PASS（之后只有文档改动）；02 页已更新 |

- **r2 的 10 条判据仍然满足**：
  - `reader_features` 0 处、`install(` 0 处、所有路由中 `execute(` 均为 0。
  - 写 notes 的 SQL 只在 `notes/service.py`。
  - import-linter 4 条契约全部通过。
- **请架构师核对后关闭交接**，并更新以下内容：
  - 07 页 D10 补入 `paper_sources`、`results`、`quarantine`。
  - 07 页中旧模块名的引用：`library.authors`/`ids`/`terms` 已并入 `rules` 与 `records`，`reading/activity.py` 已并入 `service.py`，`mcp/preferences.py` 已并入 `reads.py`。
  - 04 · ARCH-004 的状态。
- 以上均为开发自测，不代表独立 QA。

<a id="followup-fixes"></a>
## 交接关闭后：修复遗留的正确性问题（2026-11-20，用户要求“继续做吧”）

- 架构师已关闭本交接（MSG-20261120-ARC-006，提交 `8ec2aca`）。以下修复的是关闭时列为“另行排期”的问题中可以直接确定的部分，由子代理实施，本人复核并部署。
- **修复**：
  1. 手动新建论文（`POST /api/metadata`）：DOI 查重和插入改在同一个加锁的 `BEGIN IMMEDIATE` 事务中完成。校验顺序和文案不变：先查空标题，再查 DOI 重复，最后校验作者。
  2. 引擎翻译整页或全文时校验页码：页码不是 1 到总页数之间的整数，返回 400“翻译页码无效”（与模型路径相同）；全文翻译的上限取 `max(页数, 1)`。无分段的选区预览遇到无效页码，返回 400“选区来源页码无效”。
  3. 附件上传、删除和阅读时长写入，都改为在锁内的 `BEGIN IMMEDIATE` 事务中执行。删除不存在的附件仍然返回 `{ok: true}`。
  4. 删除 MCP 导出映射中执行不到的分支，以及两处未使用的 import。extension 中 `SESSION_SECONDS` 的间接引用，直接改会违反路由 import 白名单，因此保留。
- **只对无效输入改变了响应**：
  - 引擎翻译整页时，非数字页码原来返回 500，越界页码原来返回 400“没有可翻译的文字”，现在都返回 400“翻译页码无效”。
  - 字符串 `"2"` 和浮点数 `2.0` 也不再接受，与模型路径一致。前端始终传整数（当前页），正常使用不受影响。
- **未改动，等 PM 决定**：
  - 删除不存在的文件夹返回 200。
  - 查询不存在论文的笔记返回 `[]`。
  - 批量加标签与单篇标签规则不一致。
- **留给架构师**：ARCH-007（建表与升级的统一编排）。
- **验证**：
  - 新增 `tests/test_locked_writes_and_page_checks.py`（5 项）。其中两个线程同时用同一个 DOI 新建论文的测试，在旧代码上会失败（两边都创建了论文），修复后只创建一篇。
  - 94 例错误对照与 `errors-d16542e` 逐字节一致（这些例子都不涉及上述输入）。
  - `lint-imports` 4 条全部通过，架构检查 10 项通过；全量 QA `20261120-190020-748641-full` PASS。
  - 部署时重启了 8421，前端没有改动。
