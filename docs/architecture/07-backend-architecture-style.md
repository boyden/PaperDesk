# 07 · ADR：后端架构风格——模块化单体、限界上下文与端口和适配器

| 字段 | 内容 |
|---|---|
| 文档类型 | ADR |
| 说明范围 | ADR-07：后端领域边界、写入所有权、公开接口与检查 |
| 内容状态 | 决定已接受、原架构交接已关闭；独立 QA 另验 |
| 内容依据 | [实施](../engineering/2026-11-20-016-adr07-implementation.md)、[复核](../engineering/2026-11-20-015-notes-domain-handoff.md#hof-20261120-005-closure)；[本轮一致性复核](../engineering/2026-11-24-006-architecture-consistency-review.md) |
| 最后核对 | 决定 2026-11-20；归属清单核对 2026-11-23；格式核对 2026-11-24（America/New_York） |
| 维护角色 | 架构师 |
| 验证边界 | 本轮按当前源码复核并整理文档；业务／性能／独立 QA 结论沿原证据，未重新验收 |

格式遵循[目录编写规范](README.md#编写格式)。

## 1. 背景

[04 第 7 节](04-review-and-roadmap.md#backend-design-20261119)已决定后端采用“按领域分包的模块化单体”。ENG-20261120-013 已把文件移入 `library/`、`reading/`、`notes/`、`translation/`、`analysis/`、`integrations/`、`settings/`、`storage/`。但目录只说明文件放在哪里，没有回答新增功能时业务规则应该写在哪里、谁可以依赖谁。缺少这些规则，系统会继续“加一个功能就加一处实现”。

以下是 2026-11-20、交接前基线 `5c2fee1` 的静态观察（只做源码统计，未运行测试）；开发进行中，不能将历史文件和计数直接当作当前状态：

| 观察 | 依据 | 影响 |
|---|---|---|
| 笔记的增删改、历史和整理只在 `reader_features.py` 实现（783 行，59 处 SQL），文件不在 `notes/` 领域内，并用模块级字典 `C` 保存依赖 | `notes/` 只有导出功能；`library/exports.py`、`reading/routes.py`、`translation/routes.py` 都直接 import `reader_features` | 笔记领域的实际核心游离在领域之外；依赖靠全局状态，同一进程内两个应用实例无法完全隔离 |
| MCP 写笔记复用了同一组函数 | [mcp/writes.py](../../app/backend/integrations/mcp/writes.py) 调用 `features.create_note / update_note / delete_note / replay_history` | 这是正确方向，应推广为所有入口共同遵守的规则 |
| 领域反向依赖了入口适配器 | `library/routes.py` import `integrations.readpaper.report` | 违反“领域不依赖入口”的方向 |
| 路由层直接写 SQL | `library/routes.py` 15 处、`settings/routes.py` 11 处、`translation/routes.py` 6 处、`reading/routes.py` 4 处 | 业务规则和 HTTP 处理混在一起，网页之外的入口无法复用 |
| 写同一实体的入口分散 | `papers` 的阅读位置分别由 `reading/routes.py` 与 `integrations/readpaper/annotations.py` 写入；新建论文分别出现在 `library/routes.py`、`integrations/readpaper/importer.py`、`settings/routes.py`（恢复） | 导入和恢复有正当的批量写入需求，但同一条校验规则（如阅读位置的合法性）需要一个唯一实现 |
| `integrations/mcp` 自身有约 110 处 SQL，多为读取 | `readers.py`、`reads.py` 等 | 是否与网页读取规则重复，本次未逐条核对 |

更正：本聊天上一轮回答称“写笔记的逻辑在网页、MCP、扩展、ReadPaper 四处各写一份”。逐行核对后，**笔记写入只有 `reader_features.py` 一处**；当时把 `papers` 表的写入统计误当成了笔记。真正分散的是 `papers` 写入和路由内 SQL，见上表。

## 2. 决定

后端采用三种成熟做法的组合，各自负责一个层次：

| 层次 | 采用的做法 | 出处 |
|---|---|---|
| 系统部署 | **模块化单体**（Modular Monolith） | Simon Brown 推广；Shopify《Deconstructing the Monolith》（2019）为大规模实践 |
| 模块切分 | **领域驱动设计的战略部分**：限界上下文（Bounded Context）与统一语言（Ubiquitous Language） | Eric Evans《Domain-Driven Design》（2003） |
| 模块内部 | **六边形架构 / 端口与适配器**（Hexagonal Architecture / Ports and Adapters） | Alistair Cockburn（2005） |
| 业务代码写法 | **函数式核心、命令式外壳**（Functional Core, Imperative Shell） | Gary Bernhardt，演讲《Boundaries》（2012） |
| 依赖方向 | **依赖规则**，即 SOLID 中的依赖倒置原则 | Robert C. Martin《Clean Architecture》（2017） |

Python 落地参考：Harry Percival、Bob Gregory《Architecture Patterns with Python》（O'Reilly，2020，在线版名 Cosmic Python）。

### D1｜模块化单体

保持一个本机 FastAPI 进程和一个主 SQLite 数据库；PDF 分析工作进程按 [06 · D3](06-pdf-opening-performance.md#2-决定) 保留，属于同一应用内的执行方式，不是独立服务。模块之间只通过公开函数调用，不通过网络调用。

### D2｜限界上下文与统一语言

- 业务领域即限界上下文：`library`、`reading`、`notes`、`translation`、`analysis`、`settings`。现有文件的归属见 [04 第 7 节](04-review-and-roadmap.md#backend-design-20261119)，本页不重复目录清单。
- 每个领域拥有自己的表和规则。写入只能由所有者领域完成；跨领域只读查询的边界见 D10（2026-11-20 复核后细化，原文“不能直接查询它的表”过严且无法检查）。
- 代码命名使用 [PRODUCT_PROMPT.md](../PRODUCT_PROMPT.md) 中的产品用语（笔记、标注、阅读位置、文件夹等），同一概念在需求、接口和代码里只用一个名字。
- **只采用 DDD 的战略部分。** 聚合根、仓储、领域事件等战术模式在本规模下成本大于收益，不作为默认做法；某个领域确实需要时，在该领域单独说明理由。

### D3｜端口与适配器

```text
     驱动方适配器（调用业务）                     被驱动方适配器（被业务调用）
  网页路由  MCP  浏览器扩展  ReadPaper导入        SQLite  PDF文件  翻译/模型服务  Crossref
        \      |      |       /                       \      |        |        /
         →  领域公开函数（端口） → 领域核心 → 存储/外部服务接口（端口）
```

- **驱动方适配器**：`library/routes.py` 等网页路由，以及 `integrations/mcp`、`integrations/extension`、`integrations/readpaper`。它们只做四件事：解析输入、检查本入口的权限、调用领域公开函数、把结果或领域错误转换成本入口的响应格式（HTTP 状态码、MCP 响应等）。**适配器不写业务规则，也不直接写其他领域的表。**
- **领域公开函数（端口）**：每个领域在一个明确的模块中列出对外函数，例如 `notes` 领域的 `create_note`、`update_note`。同一个业务动作无论来自哪个入口，都调用同一个函数。新增入口不新增业务规则。
- **被驱动方适配器**：数据库连接、PDF 读写、翻译协议（`translation/transports.py`）、Crossref 等。领域通过 `AppContext` 显式取得它们，不在业务代码里直接构造外部客户端。
- 导入与恢复属于批量写入，可以有专门的批量函数，但必须复用领域的校验函数，不另写一套规则。

### D4｜函数式核心、命令式外壳

- **核心**：业务规则写成纯函数，输入数据、返回决定；不读写数据库、不取当前时间、不发网络请求。
- **外壳**：领域用例函数负责读取数据、取时间、调用核心、写回数据库，并管理事务的提交或回滚。
- 现成范例是 [opening_position.py](../../app/backend/reading/opening_position.py)：打开策略为纯函数，服务端时间由调用方传入，因此 30 天规则可以不借助数据库直接测试。新写或迁移业务规则时以它为样板。

### D5｜数据结构简单，类只管资源

- 数据使用 dict 或 dataclass，逻辑写成模块函数。
- 只有持有资源、具有生命周期的对象才写成类，例如 `AppContext`、`AnalysisService`、`FigureCatalog`。
- 不为每张表建仓储类，不建立继承体系，不预建空目录或空的 service 层。

### D6｜依赖规则

依赖只能单向：

```text
app.py（装配） → 驱动方适配器 → 领域公开函数 → 领域核心
                                     ↓
                               存储/外部服务适配器
```

1. 领域不得 import `backend.integrations`、`backend.app`。
2. 领域之间只能 import 对方的公开模块（D11），不能 import 对方的内部查询或路由。
3. `shared/`、`storage/` 不得依赖任何业务领域。
4. 依赖由 `app.py` 通过 `AppContext` 显式传入；不得有模块级依赖字典、可变全局状态或 `install()` 注册方式。`context.py` 是组装层，可以同时 import 领域和适配器，因此不在 import 契约中。

部分依赖规则由 **import-linter** 自动检查；跨领域公开模块另由源码检查测试验证（不是 import-linter 的第 5 条契约）。具体做法对应 Shopify 用 Packwerk 检查模块边界的做法。现行配置以 [app/.importlinter](../../app/.importlinter) 为准，由 `run_qa.py full` 的 `imports` 步骤执行，违反即 QA 失败，共 4 条契约：

| 契约 | 内容 |
|---|---|
| `domains-not-depend-on-adapters` | 业务领域和 `storage` 不 import `backend.integrations`、`backend.app` |
| `infrastructure-not-depend-on-domains` | `storage`、`shared` 不 import 任何业务领域或 `integrations` |
| `routes-only-imported-by-app` | 任何 `routes` 模块只允许 `backend.app` import |
| `adapters-independent` | `mcp`、`extension`、`readpaper` 三个适配器互相独立 |

import 检查覆盖不到的规则（路由和适配器不写业务 SQL、D8–D11、纯规则模块不 import `sqlite3`/`fastapi` 且不读取时钟）由源码检查测试 [test_architecture_sql.py](../../app/tests/backend/test_architecture_sql.py) 把关，同样在全量 QA 中执行。

### D7｜明确不采用

| 不采用 | 原因 |
|---|---|
| 微服务、消息队列、Redis/Celery | 单用户本机运行，没有独立扩容或多团队部署需求（与 04 第 5 节一致） |
| 整洁架构/洋葱架构的完整分层 | 思想与六边形相同，但层数更多；本规模用“核心 + 端口 + 适配器”即可 |
| DDD 全套战术模式 | 见 D2 |
| CQRS、事件溯源 | 没有读写负载差异或审计重放需求；笔记 60 步历史已有专门实现 |

### 补充决定（2026-11-20，首轮实施复核后）

首轮实施（[ENG-20261120-016](../engineering/2026-11-20-016-adr07-implementation.md)）通过了 D6 的 import 契约和源码检查，但架构师复核 `reading/` 及跨领域依赖时发现：D2、D3 的部分原则没有写成可检查的规则，实施结果因此偏离。下面 D8–D12 把它们补成明确、可检查的规则；每条都配有检查方式。

### D8｜领域只抛领域错误

- 领域错误定义在 [shared/errors.py](../../app/backend/shared/errors.py)：基类 `DomainError`，每个子类有固定的 `code`，并且只对应一个 HTTP 状态。现有 11 个子类：`InvalidInput`（400）、`PreconditionFailed`（403）、`NotFound`（404）、`Conflict`（409）、`TooLarge`（413）、`Unprocessable`（422）、`Busy`（429）、`OperationFailed`（500）、`UpstreamFailed`（502）、`Unavailable`（503）、`UpstreamTimeout`（504）。新增子类须对应现有代码确实需要的状态，并同批更新 HTTP 和 MCP 的映射。
- 业务领域（`library`、`reading`、`notes`、`translation`、`analysis`、`settings`、`storage`）除 `routes.py` 外，不得 import `fastapi`、`starlette`，不得抛 `HTTPException`，不得返回 `Response` 对象或带 `.response()` 方法的对象。文件下载由领域返回路径或字节，由路由包装成响应。
- 错误转换只在入口适配器各写一次：
  - HTTP：`app.py` 注册一个异常处理器，把领域错误类型映射为状态码。
  - MCP：按领域错误的 `code` 映射为 MCP 错误码，不再经过 HTTP 状态码。
- 现有错误文案和 HTTP 状态码保持不变，只改变产生的位置。
- 跨领域共享的数据类型放在 `shared/`，目前只有 [shared/export.py](../../app/backend/shared/export.py)（导出结果，由路由包装成下载响应）。`shared/` 只放跨领域使用的纯类型与错误，不放业务逻辑。
- **检查**：源码检查测试断言领域模块（`routes.py` 除外）及 `context.py` 不 import `fastapi`/`starlette`，`integrations/` 中没有 `except HTTPException`。

### D9｜路由只做转接

- `routes.py` 的每个端点只做三件事：解析和校验请求格式，调用**一个**本领域公开函数，把结果或文件包装成响应。
- 路由不得 import `pymupdf`、`httpx`、`sqlite3`、`zipfile`、`tempfile` 等资源库，也不得含业务计算（例如图片清晰度上限、搜索片段截取、时区换算、备份打包）。
- **检查**：源码检查测试为 `routes.py` 设 import 白名单（`ROUTES_ALLOWED_IMPORTS`）：`fastapi`、`starlette.background`（备份完成后清理临时目录）、`typing`、`urllib.parse`（生成 RFC 5987 下载文件名）、`backend.shared.errors`，以及本领域的模块。白名单每加一项都须在测试注释中写明理由。

### D10｜表与列的写入所有权；跨领域只读

单个 SQLite 库内的跨领域 join 对列表性能是必要的（见 [04 · ARCH-008](04-review-and-roadmap.md#2-当前架构问题)），因此**读**放宽，**写**严格：

| 所有者 | 表（及列） |
|---|---|
| `library` | `papers`（下列阅读位置列除外）、`folders`、`folder_order`、`paper_folders`、`paper_short_ids`、`paper_sources`、`sidebar_order`、`page_text`、`readpaper_sources`、`readpaper_migrations` |
| `reading` | `papers` 的阅读位置列 `page`、`read_offset`、`reading_progress`、`last_read_at`、`read_position_known`、`read_position_evidence`；`reading_activity` |
| `notes` | `notes`、`note_history`、`note_creation_receipts`、`attachments`、`translation_task_notes`、`translation_task_note_members`、`ai_answer_notes`、`ai_note_sources`、`note_origins`；当前对象来源映射由notes维护，不永久积累已删笔记的恢复名单 |
| `translation` | `translations`、`translation_batches`、`translation_jobs`、`translation_job_units`、`translation_history_upgrades`、`chats`、`ai_context_snapshots`、`ai_paper_summaries`、`ai_turns`、`remote_translation_tasks`、`remote_translation_units` |
| `analysis` | `figure_regions`；分析缓存库中的 `results`、`quarantine` |
| `storage` | `schema_upgrades`、`library_identity`、`restore_source_bindings`；`portable_database`按调用方明确白名单构建新数据库，不导入业务领域 |
| `settings` | `restore_operations`（恢复合并同事务的本机提交凭据，不参与备份资料合并） |
| 入口适配器 | 各自的台账（`mcp_*`、`extension_imports*`）；MCP翻译仅`mcp_translation_bindings`关联领域任务，旧自有任务／段表一次转换后删除，不维护第二套业务队列。见源码检查测试中的允许清单 |

- **写**（INSERT、UPDATE、DELETE）只能由所有者领域执行。唯一列出的例外：`papers.status` 归 `library`（用户手动修改阅读状态），但阅读位置首次保存时把 `unread` 自动改为 `reading` 属于阅读位置写入的一部分，由 `reading` 的位置写入函数完成。`storage` 的一次性升级可以写任何表（[05](05-protocol-and-git.md) 第 1 节）。`settings` 的备份恢复必须调用各所有者的批量写入函数。
- **读**：允许跨领域只读 SQL（join、计数、存在性检查）。但不得在读取方重新实现所有者的业务判断；需要判断时调用所有者函数。
- 备份恢复的写入方式：各所有者提供 `BACKUP_TABLES` 和 `merge_backup_rows`，`settings/restore.py` 通过 `OWNERS` 映射把每张表交给它的所有者写入，自身不写其他领域业务表；只写自己的 `restore_operations` 提交凭据，凭据与领域合并同事务提交，见 [ENG-011](../engineering/2026-11-24-011-restore-transaction-receipt.md)。
- 本表随 schema 变化由架构师维护；新增表时同批写明所有者，并同步源码检查测试中的 `TABLE_OWNERS`。两者不一致时以本表为准，修正测试。
- **检查**：源码检查测试按 `TABLE_OWNERS` 核对每条写入语句所在的领域；运行时才确定表名的写入只能写本模块 `BACKUP_TABLES` 中的表；`reading` 之外的 `UPDATE papers` 不得修改阅读位置列；恢复覆盖的每张表有且只有一个所有者。建表和改表语句（DDL）不在检查范围内（另见 ARCH-007）。

### D11｜每个领域的公开模块

- 跨领域只能 import 对方的**公开模块**：`service.py`（用例与查询）和 `rules.py`（纯规则）。确有必要的其他公开模块（例如 `reading` 的 PDF 适配模块被 `library`、`translation`、`analysis` 使用）由该领域在 `__init__.py` 的文档字符串中列出并写明理由。
- 入口适配器（`integrations/*`）同样只能 import 领域的公开模块。`app.py`、`context.py` 是装配层，不受此限。
- 每个领域在 `__init__.py` 中用常量 `PUBLIC_MODULES` 声明公开模块，文档字符串写明额外公开模块的理由。现行清单：

  | 领域 | `PUBLIC_MODULES` | 额外公开模块的理由 |
  |---|---|---|
  | `library` | `service`、`rules`、`records`、`folders`、`pdf_import`、`pending_imports`、`readpaper_sources` | `records`、`folders`：在调用方事务内批量读写，供导入、恢复和适配器使用，体量大未并入 `service`；`pdf_import`：PDF 文件导入适配；`pending_imports`：网页与扩展共享判重、暂存和确认；`readpaper_sources`：ReadPaper 适配器访问来源表的唯一入口 |
  | `reading` | `service`、`rules`、`pdf` | `pdf`：PyMuPDF 适配，供笔记导出、分析和翻译预览使用 |
  | `notes` | `service`、`rules`、`exports` | `exports`：笔记与带标注 PDF 导出，由 `library` 的导出分派调用 |
  | `translation` | `service`、`plans`、`transports`、`model_choice` | `model_choice`：输入框模型选择供设置响应复用；`plans`：审核快照与设置指纹，供 MCP 翻译复用；`transports`：提供方清单与协议，供设置页和 MCP 使用 |
  | `analysis` | `service` | — |
  | `settings` | `service` | — |
  | `storage` | 无 | 只供装配层使用 |

  `library` 的额外公开模块最多。以后如果 `records`、`folders` 的调用方减少，应优先收进 `service`，而不是继续增加公开模块。
- **检查**：源码检查测试读取各领域的 `PUBLIC_MODULES`，跨领域或适配器 import 非公开模块即失败。

### D12｜文件粒度

六边形架构要求的是**不同依赖类型分开**，不是每个函数一个文件。一个领域的默认结构：

| 文件 | 内容 | 依赖 |
|---|---|---|
| `routes.py` | HTTP 转接 | FastAPI |
| `service.py` | 用例、事务、查询 | 数据库、`ctx` |
| `rules.py` | 纯规则 | 无外部资源 |
| 资源适配模块（如 `pdf.py`） | 某类外部资源的读写与协议转换 | 该资源库（如 PyMuPDF） |

只有满足下面任意一条才另开文件：

1. 依赖类型不同（纯规则、数据库、某个外部库、HTTP 框架）；
2. 文件超过约 400 行，且有可以独立理解的子主题；
3. 有明确的独立运行方式，例如分析工作进程的入口 `analysis/worker.py`。

“这是另一个函数”或“名字听起来是另一件事”不是拆分理由。少于约 50 行的文件默认并入同依赖类型的文件，保留时须在文件文档字符串中写明理由。本条由代码审查把关，不做自动检查。

2026-11-20 落地后的现状与架构师认定：

- `reading/` 为 5 个文件：`routes.py`、`service.py`、`rules.py`、`opening_position.py`、`pdf.py`。`opening_position.py` 作为 D4 的样板单独保留。
- `library/` 中原 `authors.py`、`terms.py`、`ids.py` 按依赖类型重组：纯编解码进 `library/rules.py`，需要数据库的短号分配并入 `records.py`。`mcp/preferences.py` 并入 `mcp/reads.py`；`settings/admin.py` 并入 `settings/service.py`。
- 认可保留的小文件：`analysis/worker.py`（独立进程入口）、`shared/export.py`（`shared` 中唯一的数据类型模块，与 `errors.py` 职责不同，不合并）。
- 认可不拆的超长文件：`mcp/readers.py`、`mcp/tasks.py`、`mcp/reads.py`、`notes/service.py`、`mcp/access.py`、`mcp/translations.py`、`mcp/writes.py`、`translation/plans.py`。理由见 [ENG-016 阶段 K](../engineering/2026-11-20-016-adr07-implementation.md#stage-k)：每个都围绕同一个类、同一套生命周期或同一组共用函数。

## 3. 后果

**收益**

- 同一业务规则只有一处实现；新增入口（例如新的 AI 工具协议）只增加适配器。
- 业务规则可以脱离数据库和网络快速测试。
- 边界由工具检查，不依赖个人记忆；新成员可以按经典资料理解结构。

**代价**

- 原路由 SQL 与 reader_features 迁移已完成；后续每次新增规则仍需维护领域归属与回归。
- 边界检查依赖已安装的 import-linter 和源码测试，开发环境需具备这些工具。
- 小功能也要先确定归属领域，比直接写在路由里多一步。

## 4. 验证与证据

已接受。用户在架构师聊天中比较各成熟架构做法后，要求将本推荐写成 ADR。**已实施**：开发按 HOF-20261120-005 r2（阶段 A–F）和 r3（阶段 G–L，落地补充决定 D8–D12）完成（[ENG-016](../engineering/2026-11-20-016-adr07-implementation.md)），架构师 2026-11-20 按 18 条完成判据核对后关闭交接。下文 D6、D8–D11 中的检查都已在全量 QA 中执行。独立 QA 未做；以后的后端改动继续受本页约束。

**实施依据**：HOF-20261120-005 已于 2026-11-20 关闭，A–L 的实施、修订和完成判据统一查 [ENG-016](../engineering/2026-11-20-016-adr07-implementation.md) 与[架构复核记录](../engineering/2026-11-20-015-notes-domain-handoff.md#hof-20261120-005-closure)，本页不复制阶段计划。后续修改继续遵守 D1–D12。独立 QA 状态不能由架构关闭推断。

2026-11-23 文档核对补齐了 AI 派生上下文表及 model_choice 的公开模块归属；没有改运行代码、schema 或检查白名单。AI 预算/compact/流式生命周期的当前实现解释见 [3.6 · AI 与翻译](03-features/03.06-ai-and-translation.md#在线翻译查词与-ai)。本页背景中的旧文件和统计均是当时决策依据，不是今天的模块清单。

### 新功能检查清单

每个新增或修改的后端功能，在设计和代码审查时回答：

1. 它属于哪个限界上下文？说不清时先由 PM 和架构师确定，再写代码。
2. 业务规则写在哪个纯函数里？能否不连数据库直接测试？
3. 网页、MCP、扩展、导入如果都需要它，是否调用同一个领域公开函数？
4. 本次修改是否让某个路由或 `integrations` 文件新增了 SQL 或业务判断？若有，说明理由或移入领域。
5. 领域代码出错时抛的是领域错误，而不是 HTTP 异常吗（D8）？
6. 写入的表或列归本领域所有吗（D10）？跨领域调用的是对方的公开模块吗（D11）？
7. 新文件是否满足 D12 的拆分条件？能否并入已有的同依赖类型文件？
8. import-linter 和源码检查测试是否通过？

## 5. 维护

- 目录与文件归属：[04 第 7 节](04-review-and-roadmap.md#backend-design-20261119)。当前模块现状：[02 · 模块职责](02-module-boundaries.md)。
- 本决定变化时直接修改本页并更新日期和状态；被新决定取代时把状态改为“已被 XX 取代”，链接新页。
- 架构描述的通用规范可参考 ISO/IEC/IEEE 42010、arc42 模板和 C4 模型；本目录暂不整体改写为这些格式。
