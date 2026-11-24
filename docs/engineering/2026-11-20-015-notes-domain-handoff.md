# ENG-20261120-015：后端架构风格 ADR 与完整落地交接

- 日期与时区：2026-11-20，America/New_York。
- 维护人／角色：本聊天架构师。本记录只含架构决定、源码静态核对和交接，不实施业务代码；源码统计是架构师自查，不是独立 QA。
- 任务来源与目标：用户询问后端代码架构理念，要求采用有名称、成熟的做法并“写 ADR”，随后要求“写交接给开发，先做笔记领域收口”，又要求“给一个完整的，而不是说一直下一步”；r2 交付后，用户要求复核 `reading/` 并补 ADR、写修订交接。
- 本次范围及关联：[07 · ADR：后端架构风格](../architecture/07-backend-architecture-style.md)（全部决定与迁移步骤）；目录归属见 [04 第 7 节](../architecture/04-review-and-roadmap.md#backend-design-20261119)；前序交接 [HOF-20261120-002](2026-11-17-018-file-structure-plan.md#hof-20261120-002) 及其结果 [ENG-20261120-013](2026-11-20-013-backend-domain-regroup.md)（其中注明 `reader_features.py` 待拆）；[04 · ARCH-004](../architecture/04-review-and-roadmap.md#2-当前架构问题)（模块级依赖与两实例隔离）。
- 唯一技术决定：07 页。本记录不复制决定正文。
- 通信入口：固定 `docs/COMMUNICATION.md`；本工作交接当前修订为 [HOF-20261120-005 / r3](#hof-20261120-005-r3)（复核结论 MSG-20261120-ARC-004、修订通知 MSG-20261120-ARC-005）；[r2](#hof-20261120-005-r2)（MSG-20261120-ARC-003）已由开发完成阶段 A–F；[r1](#hof-20261120-005-r1)（MSG-20261120-ARC-002）未发送即被取代。
- 工作状态：**已关闭（2026-11-20）**。ADR-07 及补充 D8–D12 已由开发按 r2（A–F）和 r3（G–L）实施（ENG-20261120-016），架构师按 18 条判据复核后关闭，见 [关闭记录](#hof-20261120-005-closure)；独立 QA 未做。
- 版本身份：r1 核对时 HEAD `7856173`，r2 核对时 HEAD `5c2fee1`，r3 复核时 HEAD `9803d9d`（契约与源码检查复跑）及 `6d39e86`（静态统计）；r1、r2 两次 `app/backend/` 下无未提交改动；`reader_features.py` 783 行，`notes/exports.py` 250 行。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 新建 ADR：模块化单体、DDD 限界上下文、端口与适配器、函数式核心、依赖规则及 import-linter 契约草案、迁移顺序 | [07-backend-architecture-style.md](../architecture/07-backend-architecture-style.md)；架构索引与 04 第 7 节加链接 | 仅文档，提交 `560ca91` |
| 关闭交接：07 页按实施结果更新（状态、D6 现行契约、D8 错误子类、D9 白名单、D10 补 `paper_sources` 与恢复方式、D11 公开模块清单、D12 现状认定、迁移表）；04 · ARCH-004 标为已完成 | [07](../architecture/07-backend-architecture-style.md)、[04](../architecture/04-review-and-roadmap.md) | 仅文档 |
| r2 复核后在 07 页补充 D8–D12，修订 D2、检查清单与迁移表 | [07-backend-architecture-style.md](../architecture/07-backend-architecture-style.md) | 仅文档 |
| 本记录与交接正文（r1 提交 `5c2fee1`；r2 扩为完整范围）；登记交接队列、通信记录及工程索引；ADR 迁移顺序链接本交接 | 本文件、[角色通信入口](../COMMUNICATION.md#当前交接队列)、[工程索引](README.md)、07 页 | 仅文档 |

未修改 `app/` 下任何源码、依赖、构建或配置。

## 验证与证据

| 日期／命令或操作 | 实际结果 |
|---|---|
| 2026-11-20 `grep -rnE "INSERT INTO notes\|UPDATE notes\|DELETE FROM notes" app/backend` | 7 处，全部在 `reader_features.py`；笔记写入目前只有一处实现 |
| 2026-11-20 统计 `features.*` 调用方 | `app.py`（install）、`context.py`（migrate、organized_note）、`reading/routes.py`（create/update/delete_note）、`integrations/mcp/writes.py`（create/update/delete_note、replay_history、update_folder）、`library/exports.py`（annotation_export、organized_note）、`translation/routes.py`（save_translation、segments），以及 8 个测试文件和 2 个脚本（`app/scripts/migrate_readpaper_annotations.py`、`upgrade_translation_history.py`） |
| 2026-11-20 `grep -n "C\[" reader_features.py` | 模块级字典 `C` 取 `connect` 18 次、`paper` 8 次；`notes/exports.py` 另有同类 `C` 与 `install` |
| 2026-11-20 r2 补充统计（HEAD `5c2fee1`）：模块级状态与 `install()`、各文件 `execute(` 数、跨层 import | 模块级状态：`reader_features.C`、`translation/jobs.C`/`THREADS`、`integrations/readpaper/report.C`、`notes/exports.C`；`install()`：上述四个及 `library/metadata_repair`、`integrations/mcp/access`、`integrations/mcp/readers`。路由 SQL：library 15、settings 11、translation 6、reading 4、analysis 1。`integrations/mcp/translations.py` import `translation.routes`；`library/routes.py` import `integrations.readpaper.report`；适配器写业务表：`mcp/writes.py`、`extension/access.py` 的 `UPDATE papers SET updated` |
| 2026-11-20 r3 复核（HEAD `9803d9d`）：`app/.venv/bin/lint-imports --config app/.importlinter`；`app/.venv/bin/python -m pytest -q tests/test_architecture_sql.py` | 4 条契约 KEPT；5 passed |
| 2026-11-20 关闭复核（HEAD `ab99404`）：全量 QA、import 契约、边界测试、路由与 MCP 工具比对、grep 判据 | 全部通过，明细见[关闭记录](#hof-20261120-005-closure) |
| 2026-11-20 r3 统计（HEAD `6d39e86`）：各表写入方、跨领域 import、`HTTPException` 分布、各领域文件行数 | 结果见 r3“复核发现的问题”；写入基本已按所有者，唯一越界为 `settings/restore.py` 写 `paper_folders` |
| 2026-11-20 07 页本地链接与锚点检查 | PASS，失效 0 |

上述均为源码静态核对，未运行测试、构建或服务。

## 数据、备份与恢复

不涉及正式数据、数据库或外发。

## 限制与下一步

- 交接已关闭，关闭通知 MSG-20261120-ARC-006 已送达开发会话。遗留行为问题与 ARCH-007 另行排期，见关闭记录。
- r3 覆盖复核发现的全部问题和 D8–D12；明确排除项见 r3“本次明确排除”。r2 的阶段 A–F 已完成，交接待 r3 完成后统一关闭。

<a id="hof-20261120-005-closure"></a>
## HOF-20261120-005 关闭记录（MSG-20261120-ARC-006）

- 时间：2026-11-20 18:55，America/New_York。架构师核对；回复开发的完成报告 MSG-20261120-ENG-028（[ENG-016 r3 完成判据](2026-11-20-016-adr07-implementation.md#r3-completion)）。
- 结论：**r2 的 10 条和 r3 的 8 条完成判据全部满足，交接关闭。** 以下为架构师在 HEAD `ab99404`（`app/` 无未提交改动，与开发最终候选 `8226c6a` 的 `app/` 内容相同）上亲自复核的结果，不是只采信开发报告：

| 核对项 | 方法 | 结果 |
|---|---|---|
| 全量 QA | `app/.venv/bin/python app/scripts/run_qa.py full` | PASS，`archive/qa/runs/20261120-184848-816174-full`，Python 871 项，0 失败 0 错误；6 个步骤均 PASS |
| import 契约 | `lint-imports --config .importlinter` | 4 条全部 KEPT |
| 边界测试 | `pytest tests/test_architecture_sql.py tests/test_domain_errors.py tests/test_instance_isolation.py` | 16 passed |
| 路由与 MCP 工具 | 开发的 `surface.py` 输出，与 `baseline-d16542e.json` 比对 | 路由 106 条、MCP 工具 36 个，逐条一致；与最初基线 `626ec45` 相比只多 `POST /api/papers/{pid}/pdf`，来自 PM 的替换 PDF 功能（HOF-20261120-006），不是本交接引入 |
| r2 判据 1–5 | grep | `reader_features` 0 处；写 `notes` 的 SQL 只在 `notes/service.py`；所有 `routes.py` 无 `execute(`；无 `install(`、`global`、模块级可变容器 |
| r3 判据 1、2、4 | grep | `reading/` 无笔记与导出处理；领域模块及 `context.py` 不 import fastapi/starlette；`integrations/` 中 `except HTTPException` 0 处；路由无 pymupdf/httpx/sqlite3/zipfile/tempfile |
| r3 判据 6、7 | 读源码 | 7 个领域都有 `PUBLIC_MODULES`；`reading/` 为 5 个文件；保留的小文件与超长文件理由已写入文档字符串，架构师认可（见 07 页 D12） |

- 架构师对开发提出事项的决定：
  - 07 页 D10 补入 `paper_sources`。`results`、`quarantine` 原已列在 analysis 一行（分析缓存库）。
  - `shared/export.py` 保留，不与 `errors.py` 合并。
  - D6 的契约草案已替换为现行 4 条契约的说明，以 `app/.importlinter` 为准。
  - 07 页中被合并的旧模块名（`library` 的 `authors`/`terms`/`ids`、`reading/activity.py`、`mcp/preferences.py`、`settings/admin.py`）已改为现行结构说明。
  - 04 · ARCH-004 标为已完成。
- 遗留事项（不属于本交接，另行排期）：开发在 ENG-016 各阶段记录的行为问题，例如元数据新增未取锁、页码未校验、删除不存在的文件夹返回 200、`GET /api/notes?paper_id=<不存在>` 返回 `[]`、MCP 导出不可达分支、`test_translation_jobs.py` 中未使用的 import。另有 schema 创建与升级的统一编排（ARCH-007），以及 `library` 额外公开模块较多的问题（见 07 页 D11）。
- 未做：独立 QA；浏览器与真实外部服务。关闭交接不代表独立 QA 通过。
- 通知：MSG-20261120-ARC-006（关闭通知）2026-11-20 18:55 用户回复 Send 后经 SendMessage 送入“开发工程师角色”会话收件箱（msg_id `491cdba3-2d95-4e6c-9c58-17863b095793`）；送达不等于已读。

<a id="hof-20261120-005-r3"></a>
## HOF-20261120-005 / r3：r2 复核结论与 ADR-07 补充决定 D8–D12 的落地（当前修订）

- 发出时间及时区：2026-11-20 14:55，America/New_York。
- 发出角色／工作记录：架构师 / ENG-20261120-015（本文件）。
- 接收角色／目标聊天：开发工程师（实施 r2 的 Claude 开发聊天，记录 [ENG-20261120-016](2026-11-20-016-adr07-implementation.md)）。
- 交接类型：验收反馈 + 其他明确动作（按补充决定重构，不改行为）。
- 关联：[07 · ADR](../architecture/07-backend-architecture-style.md) D8–D12 及补充后的 D2；r2 结果 [ENG-016 完成判据](2026-11-20-016-adr07-implementation.md#completion)（MSG-20261120-ENG-014）。无 PD 变更。
- 本次授权：用户在架构师聊天中看到 `reading/` 目录后要求复核，并决定“补 ADR 并写交接”“一起写”（含文件粒度）。不含外发、正式数据修改或 schema 变更授权；部署按开发既有本机维护授权执行。
- 当前修订／变更摘要：r3 在 r2 已交付的基础上**追加** G–L 六个阶段，r2 的阶段 A–F 和 10 条判据继续有效、不需重做。新增内容来自架构师复核：其中两项是 r2 交接本身没写成可检查判据（领域错误、路由只做转接），其余来自 ADR 补充决定。

### r2 复核结论

- **r2 的 10 条完成判据：认可开发自核结果，交接暂不关闭。** 架构师在 HEAD `9803d9d` 上亲自复跑：`lint-imports --config .importlinter` 4 条契约 KEPT；`pytest tests/test_architecture_sql.py` 5 passed。未复跑全量 QA，采信开发报告 `20261120-144415-466099-full`。
- **复核发现的问题**（逐项对应下方阶段）：

| # | 问题 | 依据（HEAD `6d39e86`） | 阶段 |
|---|---|---|---|
| 1 | 笔记的增删改查和导出接口放在阅读路由里；“列出笔记”由 `library/exports.paper_notes` 直接查 `notes` 表。笔记仍分散在 reading、library、notes 三个领域 | [reading/routes.py:91-114](../../app/backend/reading/routes.py#L91)；`library/exports.py` 的 `NOTES_SQL` | G |
| 2 | 领域代码抛 `HTTPException`：约 20 个领域模块及 `context.py`；MCP 和扩展适配器共有 11 处 `except HTTPException`，把 HTTP 状态码翻译成自己的错误码，入口依赖了 HTTP 语义 | 例：[mcp/writes.py:189](../../app/backend/integrations/mcp/writes.py#L189) | H |
| 3 | 路由里有资源访问和业务计算：`library/routes.py` import `httpx`、`pymupdf`、`zoneinfo`；`settings/routes.py` import `sqlite3`、`zipfile`、`tempfile`；`reading/routes.py` 在路由内提取页面文字、计算清晰度、截取搜索片段 | 各 `routes.py` 的 import 区 | I |
| 4 | 写入所有权未定义；`settings/restore.py` 直接写 `paper_folders` | D10 表 | J |
| 5 | “公开函数”未定义，跨领域 import 了约 25 个内部模块，例如 `library.records` 被 6 处 import、`library.folders` 被 5 处 import | D11 | J |
| 6 | 文件过碎：`reading/` 有 10 个文件，5 个不到 30 行 | D12 | K |

- ENG-016 中“留给架构师决定”的问题（translation 读 `page_text`、notes 视图联表 `papers`）：按 D10 属于跨领域只读，**允许**，不需改。
- ENG-016 记录的“发现但未修”行为问题（元数据新增未取锁等）仍另行排期，不并入 r3。

### 请接收方做什么

**阶段 G｜笔记归 notes**
- `reading/routes.py` 中 `/api/notes` 的 GET、POST、PATCH、DELETE 移到 `notes/routes.py`。
- `library/exports.py` 的 `paper_notes`、`NOTES_SQL`、`annotation_report` 等笔记相关读取和导出移入 `notes`。
- 导出端点 `GET /api/papers/{pid}/export/{kind}` 路径只能有一个处理函数：放在 `library/routes.py`，按 `kind` 分派——`pdf`（带标注 PDF）、`md`、`html` 调用 `notes` 的导出函数；`bib`、`original` 由 `library` 自己处理。`/export/pdf/report` 移到 `notes/routes.py`。MCP 的导出映射同步调用新的位置。

**阶段 H｜领域错误（D8）**
- 新建 `backend/shared/errors.py`：领域错误基类及“未找到、输入无效、冲突、前置条件不满足”子类，每个带稳定 `code` 和 `message`。
- 所有业务领域模块（`routes.py` 除外）及 `context.py` 的 `HTTPException` 改为领域错误；去掉领域对象上的 `.response()`，由路由包装 `Response`/`FileResponse`。
- `app.py` 注册一个异常处理器，把领域错误映射为**与现状相同**的 HTTP 状态码和 `detail` 文案。
- MCP 与扩展适配器改为按领域错误的 `code` 映射自己的错误码，删除全部 `except HTTPException`（共 11 处）；适配器为自身 HTTP 端点抛出的 `HTTPException` 不受影响。

**阶段 I｜路由只做转接（D9）**
- `library/routes.py`：外部请求（httpx）、PDF 处理（pymupdf）、时区与时间计算、随机令牌生成移入 `library` 的用例或适配模块。
- `settings/routes.py`：备份打包、临时文件、数据库操作移入 `settings` 的用例。
- `reading/routes.py`：页面文字与坐标提取、渲染清晰度上限、全文搜索片段移入 `reading` 的 PDF 适配模块。
- `analysis/routes.py`、`translation/routes.py`：去掉对其他领域内部模块和 `time` 的直接使用，改为调用本领域公开函数。
- 每个端点只解析请求、调用一个本领域公开函数、包装响应。

**阶段 J｜写入所有权与公开模块（D10、D11）**
- `settings/restore.py` 对 `paper_folders` 等 `library` 表的写入，改为调用 `library` 提供的批量写入函数；按 D10 表逐条核对其余写入语句。
- 每个领域确定公开模块：`service.py`、`rules.py`，以及在 `__init__.py` 文档字符串中列出并写明理由的少数其他模块（例如 `reading` 的 PDF 适配模块）。
- 所有跨领域 import 和适配器 import 改为只引用公开模块。当前被跨领域引用的内部模块包括：`library` 的 `records`、`folders`、`page_text`、`pdf_import`、`readpaper_sources`、`ids`、`authors`、`terms`、`exports`；`reading` 的 `pdf_coordinates`、`pdf_pages`、`positions`、`selection_anchors`、`selection_text`、`service`（已公开）；`translation` 的 `history`、`plans`、`runs`、`transports`；`analysis.references`；`notes.exports`；`settings.admin`。需要外部调用的函数移入或经由公开模块对外提供。

**阶段 K｜文件粒度（D12）**
- `reading/` 按下表合并（文件名可调整，需在工程记录说明）：

| 合并后 | 来自 |
|---|---|
| `routes.py` | 原 `routes.py`，去掉笔记和导出接口，PDF 处理移出 |
| `service.py` | 原 `service.py` + `activity.py`，以及 `positions.py` 中读数据库的部分（如 `paper_sources`） |
| `rules.py` | `positions.py` 的纯判断部分 + `selection_text.py` + `selection_anchors.py` |
| `opening_position.py` | 保持不变（D12 允许：独立主题，超过 100 行，ADR 样板）；也可并入 `rules.py` |
| `pdf.py` | `pdf_pages.py` + `pdf_coordinates.py` + 从路由移出的页面文字、搜索、渲染逻辑 |

- 注意：`positions.py` 用 `datetime.fromisoformat` 解析字符串，不取当前时间。源码检查目前把 `datetime` 整个列为不纯，合并进 `rules.py` 时请把检查改为禁止取时钟（`time.time`、`datetime.now` 等），而不是禁止解析。
- 其他领域和适配器按 D12 核对：
  - 少于约 50 行的文件（`library/page_text.py`、`settings/admin.py`、`integrations/mcp/preferences.py` 等）默认并入同依赖类型文件；保留时在文档字符串写明理由。`analysis/worker.py` 是独立进程入口，保留。
  - 超过约 400 行的文件（`mcp/readers.py` 766、`mcp/tasks.py` 635、`mcp/reads.py` 555、`notes/service.py` 521、`mcp/access.py` 506、`mcp/translations.py` 506）逐个判断是否有可以独立理解的子主题；拆或不拆都在工程记录写一句理由，不要求必拆。

**阶段 L｜检查与文档**
- 在源码检查测试中加入：
  - D8：领域模块（`routes.py` 除外）不 import `fastapi`/`starlette`；`integrations/` 中没有 `except HTTPException`。
  - D9：`routes.py` 的 import 白名单。
  - D10：按所有权表核对写入语句；`papers` 阅读位置列的 UPDATE 只在 `reading`。
  - D11：跨领域只 import 公开模块（`app.py`、`context.py` 除外）。
  - 纯规则模块清单加入 `reading/rules.py`。
- 更新 [02 · 模块职责](../architecture/02-module-boundaries.md) 的后端表格。

### 必须保持不变（所有阶段）

与 r2 相同：全部 HTTP 方法、路径、状态码、`detail` 文案、请求与响应字段；MCP 工具名、参数、错误码与语义；扩展接口；schema、笔记 ID、60 步历史、导出内容；事务与锁的位置。本次是重构，不改行为。

### 输入、依据与候选

- 需求依据：无 PD 变更。
- 源码身份：HEAD `6d39e86`（r2 最终候选 `9803d9d` 之后只有前端阅读器宽度和 COMMUNICATION 恢复两个提交）。开始时重新记录路由清单与 MCP 工具清单基线。
- 已完成与证据：见上方“r2 复核结论”；问题统计为架构师源码静态核对。
- 未完成与限制：被跨领域引用的内部模块清单按 `from backend.<领域>.<模块>` 形式统计，动态 import 不在其中。
- 本次明确排除：schema 创建与升级统一编排（ARCH-007）；ENG-016 记录的行为问题；前端；性能。

### 期望回执与结果

- 请回复：接受 / 退回并列缺项 / 受阻并列所需输入。可以继续在 ENG-016 中追加阶段记录。
- 交付方式：同 r2，按 G→L 顺序分阶段提交，每阶段全量 QA 通过后可部署；阶段 L 的检查可以提前加入。
- 完成判据（r2 的 10 条继续有效，另加以下 8 条，全部满足才算本交接完成）：
  1. `reading/` 中没有 `/api/notes` 和导出处理逻辑；`library` 中没有读取 `notes` 表来列出笔记的代码（列表计数类只读 join 除外，见 D10）。
  2. 领域模块（`routes.py` 除外）及 `context.py` 不 import `fastapi`/`starlette`；`integrations/` 中 `except HTTPException` 为 0。
  3. 对代表性的未找到、输入无效、冲突错误，各有测试经 HTTP 和 MCP 两条路径断言状态码、`detail` 文案、MCP 错误码与改动前一致。
  4. 所有 `routes.py` 满足 import 白名单；不含 `pymupdf`、`httpx`、`sqlite3`、`zipfile`、`tempfile`。
  5. 写入所有权检查通过；`settings/restore.py` 不直接写其他领域的表。
  6. 公开模块检查通过；每个领域 `__init__.py` 列出额外公开模块及理由。
  7. `reading/` 按建议结构合并（或在工程记录说明差异）；其他领域少于约 50 行的文件已合并或写明理由；超过约 400 行的文件各有一句处理理由。
  8. 最终候选的路由清单和 MCP 工具清单与新基线逐条一致；两实例隔离测试和 `run_qa.py full` PASS；02 页已更新。
- 通知状态及证据：复核结论 MSG-20261120-ARC-004、修订通知 MSG-20261120-ARC-005，2026-11-20 15:15 用户回复 Send 后经 SendMessage 送入“开发工程师角色”会话收件箱（msg_id `cb000e3a-1618-433e-b2a4-0edf6ce79f82`、`859902b7-caac-435b-a2f9-3fe6aa442bff`）；送达不等于已读或接收。
- 回执链接与时间：待接收方填写。
- 结果链接与剩余项：待接收方填写。
- 关闭依据与时间：2026-11-20 已关闭，见 [关闭记录](#hof-20261120-005-closure)。关闭交接不代表独立 QA 通过。

<a id="hof-20261120-005-r2"></a>
## HOF-20261120-005 / r2：后端按 ADR-07 完整落地（阶段 A–F 已由开发完成，见 r3 复核结论）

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
- 关闭依据与时间：与 r3 一并于 2026-11-20 关闭，见 [关闭记录](#hof-20261120-005-closure)。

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

## 2026-11-20：架构文档收敛

用户要求按架构更新清理文档。架构师在 02、04、07 页区分迁移前基线、已完成的机械分包和进行中的 ADR-07；删除 04 第 7 节与交接正文重复的阶段方案，改指向唯一交接和开发阶段记录。开发仍在并行修改，未把未提交候选记成已完成或部署。`git diff --check` 与文档网络 11 项单元测试通过；未改代码、资料或发送消息。
