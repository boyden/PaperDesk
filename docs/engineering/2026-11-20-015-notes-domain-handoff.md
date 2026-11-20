# ENG-20261120-015：后端架构风格 ADR 与笔记领域收口交接

- 日期与时区：2026-11-20，America/New_York。
- 维护人／角色：本聊天架构师。本记录只含架构决定、源码静态核对和交接，不实施业务代码；源码统计是架构师自查，不是独立 QA。
- 任务来源与目标：用户询问后端代码架构理念，要求采用有名称、成熟的做法并“写 ADR”，随后要求“写交接给开发，先做笔记领域收口”。
- 本次范围及关联：[07 · ADR：后端架构风格](../architecture/07-backend-architecture-style.md)（迁移顺序第 1 步）；目录归属见 [04 第 7 节](../architecture/04-review-and-roadmap.md#backend-design-20261119)；前序交接 [HOF-20261120-002](2026-11-17-018-file-structure-plan.md#hof-20261120-002) 及其结果 [ENG-20261120-013](2026-11-20-013-backend-domain-regroup.md)（其中注明 `reader_features.py` 待拆）；[04 · ARCH-004](../architecture/04-review-and-roadmap.md#2-当前架构问题)（模块级依赖与两实例隔离）。
- 唯一技术决定：07 页。本记录不复制决定正文。
- 通信入口：固定 `docs/COMMUNICATION.md`；本工作交接为 [HOF-20261120-005 / r1](#hof-20261120-005-r1)，通知编号 MSG-20261120-ARC-002。
- 工作状态：ADR 已提交（`560ca91`）；交接已落盘、**未发送**、待接收，未实施。
- 版本身份：核对时 HEAD `7856173`，`app/backend/` 下无未提交改动；`reader_features.py` 783 行，`notes/exports.py` 250 行。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 新建 ADR：模块化单体、DDD 限界上下文、端口与适配器、函数式核心、依赖规则及 import-linter 契约草案、迁移顺序 | [07-backend-architecture-style.md](../architecture/07-backend-architecture-style.md)；架构索引与 04 第 7 节加链接 | 仅文档，提交 `560ca91` |
| 本记录与交接正文；登记交接队列、通信记录及工程索引；ADR 迁移第 1 步链接本交接 | 本文件、[角色通信入口](../COMMUNICATION.md#当前交接队列)、[工程索引](README.md)、07 页 | 仅文档 |

未修改 `app/` 下任何源码、依赖、构建或配置。

## 验证与证据

| 日期／命令或操作 | 实际结果 |
|---|---|
| 2026-11-20 `grep -rnE "INSERT INTO notes\|UPDATE notes\|DELETE FROM notes" app/backend` | 7 处，全部在 `reader_features.py`；笔记写入目前只有一处实现 |
| 2026-11-20 统计 `features.*` 调用方 | `app.py`（install）、`context.py`（migrate、organized_note）、`reading/routes.py`（create/update/delete_note）、`integrations/mcp/writes.py`（create/update/delete_note、replay_history、update_folder）、`library/exports.py`（annotation_export、organized_note）、`translation/routes.py`（save_translation、segments），以及 8 个测试文件和 2 个脚本（`app/scripts/migrate_readpaper_annotations.py`、`upgrade_translation_history.py`） |
| 2026-11-20 `grep -n "C\[" reader_features.py` | 模块级字典 `C` 取 `connect` 18 次、`paper` 8 次；`notes/exports.py` 另有同类 `C` 与 `install` |
| 2026-11-20 07 页本地链接与锚点检查 | PASS，失效 0 |

上述均为源码静态核对，未运行测试、构建或服务。

## 数据、备份与恢复

不涉及正式数据、数据库或外发。

## 限制与下一步

- 交接未发送。发送需用户明确同意；开发可从角色通信入口队列自行接收。
- ADR 第 2–4 步（import-linter、路由去 SQL、MCP 读取核对）不在本交接内，待本步完成并复核后另立交接。

<a id="hof-20261120-005-r1"></a>
## HOF-20261120-005 / r1：笔记领域收口，删除 reader_features.py

- 发出时间及时区：2026-11-20 13:50，America/New_York。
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
