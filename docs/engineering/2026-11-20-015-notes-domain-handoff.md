# ENG-20261120-015：后端架构风格 ADR 与完整落地交接

- 日期与时区：2026-11-20，America/New_York。
- 维护人／角色：本聊天架构师。本记录只含架构决定、源码静态核对和交接，不实施业务代码；源码统计是架构师自查，不是独立 QA。
- 任务来源与目标：用户询问后端代码架构理念，要求采用有名称、成熟的做法并“写 ADR”，随后要求“写交接给开发，先做笔记领域收口”，又要求“给一个完整的，而不是说一直下一步”。
- 本次范围及关联：[07 · ADR：后端架构风格](../architecture/07-backend-architecture-style.md)（全部决定与迁移步骤）；目录归属见 [04 第 7 节](../architecture/04-review-and-roadmap.md#backend-design-20261119)；前序交接 [HOF-20261120-002](2026-11-17-018-file-structure-plan.md#hof-20261120-002) 及其结果 [ENG-20261120-013](2026-11-20-013-backend-domain-regroup.md)（其中注明 `reader_features.py` 待拆）；[04 · ARCH-004](../architecture/04-review-and-roadmap.md#2-当前架构问题)（模块级依赖与两实例隔离）。
- 唯一技术决定：07 页。本记录不复制决定正文。
- 通信入口：固定 `docs/COMMUNICATION.md`；本工作交接当前修订为 [HOF-20261120-005 / r2](#hof-20261120-005-r2)，通知编号 MSG-20261120-ARC-003；[r1](#hof-20261120-005-r1)（MSG-20261120-ARC-002）未发送即被取代。
- 工作状态：ADR 已提交（`560ca91`）；交接已落盘、**未发送**、待接收，未实施。
- 版本身份：r1 核对时 HEAD `7856173`，r2 核对时 HEAD `5c2fee1`；两次 `app/backend/` 下无未提交改动；`reader_features.py` 783 行，`notes/exports.py` 250 行。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 新建 ADR：模块化单体、DDD 限界上下文、端口与适配器、函数式核心、依赖规则及 import-linter 契约草案、迁移顺序 | [07-backend-architecture-style.md](../architecture/07-backend-architecture-style.md)；架构索引与 04 第 7 节加链接 | 仅文档，提交 `560ca91` |
| 本记录与交接正文（r1 提交 `5c2fee1`；r2 扩为完整范围）；登记交接队列、通信记录及工程索引；ADR 迁移顺序链接本交接 | 本文件、[角色通信入口](../COMMUNICATION.md#当前交接队列)、[工程索引](README.md)、07 页 | 仅文档 |

未修改 `app/` 下任何源码、依赖、构建或配置。

## 验证与证据

| 日期／命令或操作 | 实际结果 |
|---|---|
| 2026-11-20 `grep -rnE "INSERT INTO notes\|UPDATE notes\|DELETE FROM notes" app/backend` | 7 处，全部在 `reader_features.py`；笔记写入目前只有一处实现 |
| 2026-11-20 统计 `features.*` 调用方 | `app.py`（install）、`context.py`（migrate、organized_note）、`reading/routes.py`（create/update/delete_note）、`integrations/mcp/writes.py`（create/update/delete_note、replay_history、update_folder）、`library/exports.py`（annotation_export、organized_note）、`translation/routes.py`（save_translation、segments），以及 8 个测试文件和 2 个脚本（`app/scripts/migrate_readpaper_annotations.py`、`upgrade_translation_history.py`） |
| 2026-11-20 `grep -n "C\[" reader_features.py` | 模块级字典 `C` 取 `connect` 18 次、`paper` 8 次；`notes/exports.py` 另有同类 `C` 与 `install` |
| 2026-11-20 r2 补充统计（HEAD `5c2fee1`）：模块级状态与 `install()`、各文件 `execute(` 数、跨层 import | 模块级状态：`reader_features.C`、`translation/jobs.C`/`THREADS`、`integrations/readpaper/report.C`、`notes/exports.C`；`install()`：上述四个及 `library/metadata_repair`、`integrations/mcp/access`、`integrations/mcp/readers`。路由 SQL：library 15、settings 11、translation 6、reading 4、analysis 1。`integrations/mcp/translations.py` import `translation.routes`；`library/routes.py` import `integrations.readpaper.report`；适配器写业务表：`mcp/writes.py`、`extension/access.py` 的 `UPDATE papers SET updated` |
| 2026-11-20 07 页本地链接与锚点检查 | PASS，失效 0 |

上述均为源码静态核对，未运行测试、构建或服务。

## 数据、备份与恢复

不涉及正式数据、数据库或外发。

## 限制与下一步

- 交接未发送。发送需用户明确同意；开发可从角色通信入口队列自行接收。
- r2 已覆盖 ADR 全部迁移步骤；明确排除项见 r2“本次明确排除”。

<a id="hof-20261120-005-r2"></a>
## HOF-20261120-005 / r2：后端按 ADR-07 完整落地（当前修订）

- 发出时间及时区：2026-11-20 13:55，America/New_York。
- 发出角色／工作记录：架构师 / ENG-20261120-015（本文件）。
- 接收角色／目标聊天：开发工程师；目标聊天未指定。
- 交接类型：其他明确动作（按架构决定重构，不改行为）。
- 关联：[07 · ADR](../architecture/07-backend-architecture-style.md) 全部决定；[04 第 7 节](../architecture/04-review-and-roadmap.md#backend-design-20261119)；[04 · ARCH-004](../architecture/04-review-and-roadmap.md#2-当前架构问题)；[ENG-20261120-013](2026-11-20-013-backend-domain-regroup.md)。无 PD 变更。
- 本次授权：用户在架构师聊天中要求“给一个完整的，而不是说一直下一步”。不含外发、正式数据修改或 schema 变更授权；部署按开发既有本机维护授权执行。
- 当前修订／变更摘要：**r2 取代 r1 的范围。** r1 只含笔记领域收口；r2 一次给出 ADR-07 的完整目标状态和全部完成判据，r1 的内容原样成为下面的阶段 A。r1 未发送、无回执，没有需要作废的接收结论。

### 目标状态（交付完成时后端应是什么样）

1. 每个业务领域（`library`、`reading`、`notes`、`translation`、`analysis`、`settings`）独占自己的业务规则和业务表；其他代码只通过它的公开函数读写。
2. 路由文件（各领域 `routes.py`）和入口适配器（`integrations/mcp`、`integrations/extension`、`integrations/readpaper`）只做转接：解析输入、检查本入口权限、调用领域函数、转换响应。它们不写业务 SQL，也不互相 import。
3. 适配器可以读写**自己的**状态表（如 `mcp_operations`、`mcp_tasks`、`mcp_translation_*`、`mcp_reader_commands`、`mcp_artifacts`、`extension_imports`），这类表是入口的幂等台账和任务记录，不属于业务领域。
4. 没有模块级可变依赖或状态；所有依赖经 `AppContext` 显式传入；`app.py` 只负责创建 `ctx`、生命周期、中间件、`include_router` 和静态站点。同一进程内两个不同数据目录的应用实例完全隔离。
5. 上述边界由自动检查守住，违反时全量 QA 失败。

### 请接收方做什么（按阶段顺序实施，可分阶段提交和部署）

**阶段 A｜笔记领域收口**：内容与下方 [r1](#hof-20261120-005-r1)“请接收方做什么”第 1–5 项相同，不再重复。结果：`reader_features.py` 删除，笔记规则全部在 `notes/`。

**阶段 B｜翻译领域核心移出路由**
- `translation/routes.py` 中约 360 行业务函数（`translation_plan`、`model_document_plan`、`model_selection_plan`、`effective_settings`、`settings_fingerprint`、`plan_units`、`provider_client`、`send_unit`、`save_result`、`record_coverage`、`record_chat` 等）移入 `translation` 的用例模块。`routes.py` 只保留 `router(ctx)` 及端点转接。
- `integrations/mcp/translations.py` 改为调用 `translation` 的公开函数，不再 `from backend.translation import routes as web`。

**阶段 C｜路由去 SQL**
- 以下路由文件中的 `execute(` 全部移入所属领域函数：`library/routes.py` 15 处、`settings/routes.py` 11 处、`translation/routes.py` 6 处、`reading/routes.py` 4 处、`analysis/routes.py` 1 处（2026-11-20 HEAD `5c2fee1` 统计）。
- 同一实体的写入规则只保留一个实现：
  - `papers` 的阅读位置写入（现 `reading/routes.py` 与 `integrations/readpaper/annotations.py`）统一由 `reading` 领域函数完成，合法性校验沿用 `reading/positions.py`。
  - 新建论文（现 `library/routes.py` 手动新建、`integrations/readpaper/importer.py`、`settings/routes.py` 恢复）共用 `library` 的字段校验和规范化函数；批量写入可以保留各自的批量函数。

**阶段 D｜入口适配器只经领域函数访问业务表**
- `integrations/mcp`、`integrations/extension`、`integrations/readpaper` 中对业务表的读写改为调用领域函数。已知的写入有 `mcp/writes.py` 与 `extension/access.py` 的 `UPDATE papers SET updated`；读取以 `mcp/readers.py`、`mcp/reads.py`、`extension/access.py` 为主。若领域还没有对应的查询函数，就在领域中新增，不在适配器内保留 SQL。
- 修正领域对适配器的反向依赖：`library/routes.py` 不再 import `integrations.readpaper.report`；它用到的 `imported_native_ids` 查询的是旧库来源表（由 `library/folders.py` 建立），移入 `library` 领域。
- 不改变 MCP 与扩展的权限检查位置和语义：权限仍在入口适配器检查，领域函数不感知入口身份。

**阶段 E｜依赖显式化与实例隔离（关闭 ARCH-004）**
- 删除全部模块级可变依赖和状态，以及 `install()` 注册方式：`translation/jobs.py` 的 `C`、`THREADS`（线程注册表改为每个 `ctx` 一份）、`integrations/readpaper/report.py` 的 `C`、`library/metadata_repair.py` 闭包中的待确认批次（改为挂在 `ctx` 上）、`integrations/mcp/access.py` 与 `mcp/readers.py` 的 `install()`。全部改为 `router(ctx)` 或 `ctx` 上的显式对象。
- `app.py` 不再有任何 `install(...)` 调用。

**阶段 F｜自动检查**
- 在 `app/requirements.txt` 及锁文件中加入 import-linter，配置放仓库内，由 `app/scripts/run_qa.py full` 执行，失败即 QA 失败。至少包含以下契约：
  1. 业务领域不 import `backend.integrations`、`backend.app`。
  2. `backend.storage`（以及将来的 `backend.shared`）不 import 任何业务领域或 `backend.integrations`。
  3. 除 `backend.app` 外，任何模块都不 import 任何 `*.routes` 模块。
  4. `backend.integrations` 的子包之间互不 import（mcp、extension、readpaper 相互独立）。
- 新增一个源码检查测试，补上 import 检查覆盖不到的规则：
  - 所有 `routes.py` 不含 `execute(`；
  - `integrations/` 下 SQL 只涉及适配器自有表（允许表清单由 ENG 从当前 schema 生成并写进测试）；
  - `notes` 等领域的纯规则模块不 import `sqlite3`、`fastapi`。
- 07 页 D6 的契约草案按实际配置更新的事实由 ENG 在工程记录中写明；07 页正文由架构师复核后更新。

### 必须保持不变（所有阶段）

- 全部 HTTP 方法、路径、状态码、请求与响应字段；MCP 工具名、参数、权限检查、`request_id` 幂等与 `expected_fields` 条件更新语义；浏览器扩展接口。
- 数据库 schema（表、列、索引）、笔记 ID、60 步历史、附件存储路径、导出内容、阅读位置 30 天规则。
- 事务边界、`ctx.lock` 的使用位置与提交/回滚时机；后台翻译任务的暂停、恢复和重启语义。
- 本次是重构，不改行为。发现行为缺陷另行记录，不混入本批。

### 输入、依据与候选

- 需求依据：无 PD 变更；行为以当前代码和现有测试为准。
- 源码身份：HEAD `5c2fee1`；`app/backend/` 无未提交改动。开始时以实际 HEAD 为基线并记录路由清单和 MCP 工具清单。
- 复现与数据：不适用（重构）；使用现有测试和临时数据目录，不用正式库。
- 已完成与证据：见本记录“验证与证据”及下方 r2 统计（静态核对，未运行测试）。
- 未完成与限制：阶段 D 中适配器读取业务表的位置只做了粗略统计（单行 `FROM papers|notes|…` 约 13 处），多行 SQL 需 ENG 逐文件核对。
- 本次明确排除：
  - schema 创建与升级的统一编排（ARCH-007），各模块中现有 `CREATE TABLE` 的位置不在本次要求内；
  - 备份/恢复契约与暂存补偿（ARCH-002/003）；
  - 性能改造、前端、任何 PD 行为变化。

### 期望回执与结果

- 请回复：接受 / 退回并列缺项 / 受阻并列所需输入。文件名、函数签名和阶段内拆分由开发决定，与本文建议不同时在工程记录说明。
- 交付方式：用一个工程记录覆盖全部阶段；每完成一个阶段提交一次、全量 QA 通过后可部署，并在记录中追加该阶段结果（各自通信编号）。阶段 F 的检查可以提前引入，随阶段推进逐步收紧，但交付完成时必须全部启用。
- 完成判据（全部满足才算本交接完成）：
  1. `app/backend/reader_features.py` 不存在，`grep -rn reader_features app/` 无结果。
  2. 写 `notes` 表的 SQL 只出现在 `backend/notes/`。
  3. 所有 `routes.py` 不含 `execute(`；除 `app.py` 外无模块 import `*.routes`。
  4. `integrations/` 只访问适配器自有表；`library` 不再 import `integrations`。
  5. 全仓无模块级可变依赖字典、模块级线程注册表或 `install()`；`app.py` 无 `install(...)` 调用。
  6. 两实例隔离测试：两个不同临时数据目录的应用实例，分别覆盖笔记增改撤销、文献新建与编辑、设置保存、本机翻译任务、MCP 写入台账，互不影响。
  7. import-linter 已加入依赖与锁文件，阶段 F 的 4 条契约和源码检查测试都在 `run_qa.py full` 中执行并通过。
  8. 最终候选的路由清单（方法 + 路径）和 MCP 工具清单与基线逐条一致，保留对照证据。
  9. 最终候选 `app/.venv/bin/python app/scripts/run_qa.py full` PASS，保留报告路径。
  10. [02 · 模块职责](../architecture/02-module-boundaries.md)的后端表格按最终结构更新。
- 通知状态及证据：MSG-20261120-ARC-003，未发送，仅共享文件落盘。
- 回执链接与时间：待接收方填写。
- 结果链接与剩余项：待接收方填写。
- 关闭依据与时间：架构师按完成判据逐条核对后补，并同步更新 07 页状态与 04 · ARCH-004；关闭交接不代表独立 QA 通过。

<a id="hof-20261120-005-r1"></a>
## HOF-20261120-005 / r1：笔记领域收口，删除 reader_features.py（已被 r2 取代，内容即 r2 阶段 A）

- 发出时间及时区：2026-11-20 13:45，America/New_York。
- 发出角色／工作记录：架构师 / ENG-20261120-015（本文件）。
- 接收角色／目标聊天：开发工程师；目标聊天未指定。
- 交接类型：其他明确动作（按架构决定重构，不改行为）。
- 关联：[07 · ADR](../architecture/07-backend-architecture-style.md) D2–D6 及迁移顺序第 1 步；[04 第 7 节](../architecture/04-review-and-roadmap.md#backend-design-20261119)；[ENG-20261120-013](2026-11-20-013-backend-domain-regroup.md)；ARCH-004。无 PD 变更。
- 本次授权：用户在架构师聊天中要求“写交接给开发，先做笔记领域收口”。不含外发、正式数据修改或 schema 变更授权；部署按开发既有本机维护授权执行。
- 当前修订／变更摘要：r1。

### 请接收方做什么

目标：笔记成为一个完整的限界上下文。所有笔记规则只在 `backend/notes/` 实现；所有入口调用 `notes` 的公开函数；`reader_features.py` 删除；`notes` 不再使用模块级依赖字典。

1. **建立 `notes` 领域的三部分**（文件名由开发决定，以下为建议）：
   - 纯规则（如 `notes/rules.py`）：`KINDS`、`COLORS`、`organized_note`、`rects`、`geometry`、`note_content`、`tags` 等校验和整理函数。不得 import `sqlite3`、`fastapi`，不取当前时间。
   - 用例（如 `notes/service.py`）：`create_note`、`store_note`、`update_note`、`delete_note`、`replay_history`、历史记录 `record`/`snapshot`、`history_note_source`、`completed_translation_chain`、笔记排序（现 `reorder` 路由内的逻辑）。依赖通过参数显式传入（`AppContext` 或调用方的连接），事务边界与现状一致。
   - 路由（如 `notes/routes.py`）：以 `router(ctx)` 注册现 `install()` 中属于笔记的端点——历史、撤销/重做、排序、附件，与其他领域相同的注册方式。
   - 标注导出 `EXPORT_REASONS`、`annotate`、`write_annotations`、`annotation_export` 并入 `notes/exports.py`。

2. **非笔记部分同批迁到所属领域**（依据 04 第 7 节）：
   | 现位置 | 迁往 |
   |---|---|
   | `save_translation`、`GET /api/papers/{pid}/translations` | `translation` |
   | `update_folder`、`PATCH /api/folders/{fid}`、`POST /api/papers/bulk-update`、`GET /api/papers/{pid}/citation` | `library` |
   | `POST /api/papers/{pid}/activity`、`GET /api/statistics` | `reading` |
   | `migrate(c)` 中的建表与一次性升级 | `storage`，`context.initialize()` 中的调用顺序不变 |
   | `segments`（`translation/routes.py` 也在用） | 按职责放 `reading`（选区/坐标）或 `notes` 公开规则；`translation` 不得依赖 `notes` 内部模块 |

3. **去掉模块级依赖**：删除 `reader_features.C`、`install()`，以及 `notes/exports.py` 的 `C` 与 `install()`；改为 `router(ctx)` 和显式参数。`app.py` 不再调用 `features.install` 与 `reading_exports.install`。

4. **所有调用方改用 `notes` 公开函数**：`reading/routes.py`、`integrations/mcp/writes.py`（现以 `self.features` 持有整个模块，改为持有 `notes` 公开函数或 `ctx`）、`library/exports.py`、`translation/routes.py`、`context.py`（`connect()` 注册的 SQLite 函数 `organized_note`、初始化建表），引用 `reader_features` 的 8 个测试文件，以及脚本 `app/scripts/migrate_readpaper_annotations.py`、`app/scripts/upgrade_translation_history.py`。

5. **删除 `reader_features.py`**，不留转发模块或别名（[05 · 单一当前协议](../architecture/05-protocol-and-git.md)）。同步更新 [02 · 模块职责](../architecture/02-module-boundaries.md) 中 `reader_features.py`、`reading_exports.py` 两行的现状描述，以及 `notes/__init__.py` 的说明。

### 必须保持不变

- 全部 HTTP 方法、路径、状态码、请求与响应字段；MCP 工具名、参数、`request_id` 幂等与 `expected_fields` 条件更新语义。
- 数据库 schema、笔记 ID、60 步历史、附件存储路径、标注导出内容。
- 事务边界、`ctx.lock` 的使用位置与提交/回滚时机。
- 本次是重构，不改行为。发现行为缺陷另行记录，不混入本批。

### 输入、依据与候选

- 需求依据：无 PD 变更；行为以当前代码和现有测试为准。
- 源码身份：HEAD `7856173`；`app/backend/` 无未提交改动。开始时以实际 HEAD 为基线并记录。
- 复现与数据：不适用（重构）；使用现有测试和临时数据目录，不用正式库。
- 已完成与证据：见本记录“验证与证据”（静态核对）。
- 未完成与限制：`translation/jobs.py`、`integrations/readpaper/report.py` 等其他模块的模块级字典不在本批。
- 本次明确排除：import-linter 引入、路由去 SQL、`library/routes.py` 对 `integrations.readpaper` 的依赖、MCP 读取查询核对（ADR 第 2–4 步）；任何 schema、前端或 PD 行为改动。

### 期望回执与结果

- 请回复：接受 / 退回并列缺项 / 受阻并列所需输入；可调整文件名和函数签名，但需在工程记录中说明与上面建议的差异。
- 接收方工作记录：接收后补链接。
- 完成判据（全部满足）：
  1. `grep -rn reader_features app/` 无结果；`app/backend/reader_features.py` 不存在。
  2. `grep -rnE "INSERT INTO notes|UPDATE notes|DELETE FROM notes" app/backend` 的结果只在 `backend/notes/` 内。
  3. `backend/notes/` 中没有模块级可变依赖字典或 `install()`；纯规则模块不 import `sqlite3`/`fastapi`。
  4. 路由清单（方法 + 路径）与基线逐条一致，保留对照证据。
  5. 新增一项测试：两个不同临时数据目录的应用实例，一个实例创建、修改、撤销笔记，另一个实例不受影响。
  6. `app/.venv/bin/python app/scripts/run_qa.py full` PASS，保留报告路径。
- 通知状态及证据：MSG-20261120-ARC-002，未发送，仅共享文件落盘。
- 回执链接与时间：待接收方填写。
- 结果链接与剩余项：待接收方填写。
- 关闭依据与时间：架构师按完成判据核对后补；关闭交接不代表独立 QA 通过。
