# 07 · ADR：后端架构风格——模块化单体、限界上下文与端口和适配器

- **编号**：ADR-07（本目录按页编号，不另建 ADR 编号体系）
- **日期**：2026-11-20，America/New_York
- **状态**：已接受。用户在架构师聊天中比较各成熟架构做法后，要求将本推荐写成 ADR。**尚未实施**；本页规定方向和规则，不是完成声明。
- **维护角色**：本聊天的架构师。实施由开发工程师按交接执行，独立 QA 另行验证。
- **格式**：沿用 Michael Nygard 的 ADR 结构（背景、决定、后果）。

## 1. 背景

[04 第 7 节](04-review-and-roadmap.md#backend-design-20261119)已决定后端采用“按领域分包的模块化单体”。ENG-20261120-013 已把文件移入 `library/`、`reading/`、`notes/`、`translation/`、`analysis/`、`integrations/`、`settings/`、`storage/`。但目录只说明文件放在哪里，没有回答新增功能时业务规则应该写在哪里、谁可以依赖谁。缺少这些规则，系统会继续“加一个功能就加一处实现”。

2026-11-20 对当前源码的静态核对结果如下（只做源码统计，未运行测试）：

| 观察 | 依据 | 影响 |
|---|---|---|
| 笔记的增删改、历史和整理只在 [reader_features.py](../../app/backend/reader_features.py) 实现（783 行，59 处 SQL），文件不在 `notes/` 领域内，并用模块级字典 `C` 保存依赖 | `notes/` 只有导出功能；`library/exports.py`、`reading/routes.py`、`translation/routes.py` 都直接 import `reader_features` | 笔记领域的实际核心游离在领域之外；依赖靠全局状态，同一进程内两个应用实例无法完全隔离 |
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
- 每个领域拥有自己的表和规则。其他领域要读写它的数据，必须调用它的公开函数，不能直接查询它的表。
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
2. 领域之间只能 import 对方的公开函数模块，不能 import 对方的内部查询或路由。
3. `shared/`、`storage/` 不得依赖任何业务领域。
4. 依赖由 `app.py` 通过 `AppContext` 显式传入；不新增模块级依赖字典或可变全局状态。现有的 `install(app, {...})` 和 `C` 按迁移计划退出（与 [04 · ARCH-004](04-review-and-roadmap.md#2-当前架构问题) 一致）。

规则 1–3 由 **import-linter** 自动检查，在 QA 中运行，违反即失败。这对应 Shopify 用 Packwerk 检查模块边界的做法。契约草案如下，ENG 引入时按实际模块名调整：

```ini
[importlinter]
root_package = backend

[importlinter:contract:domains-not-depend-on-adapters]
name = 领域不依赖入口适配器和装配层
type = forbidden
source_modules =
    backend.library
    backend.reading
    backend.notes
    backend.translation
    backend.analysis
    backend.settings
forbidden_modules =
    backend.integrations
    backend.app

[importlinter:contract:infrastructure-not-depend-on-domains]
name = storage 与 shared 不依赖业务领域
type = forbidden
source_modules =
    backend.storage
forbidden_modules =
    backend.library
    backend.reading
    backend.notes
    backend.translation
    backend.analysis
    backend.settings
    backend.integrations
```

“入口不直接写 SQL”无法靠 import 检查，由代码审查把关。

### D7｜明确不采用

| 不采用 | 原因 |
|---|---|
| 微服务、消息队列、Redis/Celery | 单用户本机运行，没有独立扩容或多团队部署需求（与 04 第 5 节一致） |
| 整洁架构/洋葱架构的完整分层 | 思想与六边形相同，但层数更多；本规模用“核心 + 端口 + 适配器”即可 |
| DDD 全套战术模式 | 见 D2 |
| CQRS、事件溯源 | 没有读写负载差异或审计重放需求；笔记 60 步历史已有专门实现 |

## 3. 新功能检查清单

每个新增或修改的后端功能，在设计和代码审查时回答：

1. 它属于哪个限界上下文？说不清时先由 PM 和架构师确定，再写代码。
2. 业务规则写在哪个纯函数里？能否不连数据库直接测试？
3. 网页、MCP、扩展、导入如果都需要它，是否调用同一个领域公开函数？
4. 本次修改是否让某个路由或 `integrations` 文件新增了 SQL 或业务判断？若有，说明理由或移入领域。
5. import-linter 是否通过？

## 4. 后果

**收益**

- 同一业务规则只有一处实现；新增入口（例如新的 AI 工具协议）只增加适配器。
- 业务规则可以脱离数据库和网络快速测试。
- 边界由工具检查，不依赖个人记忆；新成员可以按经典资料理解结构。

**代价**

- 需要把路由中的 SQL 和 `reader_features.py` 迁入领域，有一次性改动成本和回归测试工作量。
- 新增开发依赖 import-linter（当前 `requirements.txt` 中没有）。
- 小功能也要先确定归属领域，比直接写在路由里多一步。

**迁移顺序（建议，未排期）**

1. **笔记领域收口（样板）**：把 `reader_features.py` 中的笔记、历史、标注规则移入 `notes/`，依赖改为 `AppContext` 显式传入并去掉 `C`；`reading`、`translation`、`library` 及 MCP 改为调用 `notes` 的公开函数。完成判据：`reader_features.py` 删除，所有笔记写入只经 `notes` 公开函数，现有笔记回归通过。已交给开发：[HOF-20261120-005 / r1](../engineering/2026-11-20-015-notes-domain-handoff.md#hof-20261120-005-r1)（未发送、待接收）。
2. **引入 import-linter**，先启用 D6 的两条契约；同批修正 `library/routes.py` 对 `integrations.readpaper` 的依赖。
3. **路由去 SQL**：按 `library` → `settings` → `translation` → `reading` 的顺序，把路由内 SQL 移入领域函数；`papers` 的阅读位置写入统一到 `reading` 领域，ReadPaper 导入改为调用它。
4. 逐个领域核对 `integrations/mcp` 的读取查询是否与网页读取规则重复，重复的改为调用领域函数。

每一步遵循 [05 · 单一当前协议](05-protocol-and-git.md)：同批更新所有调用并删除旧路径，不保留转发层；不改 HTTP 路径、状态码、数据契约或 schema。每一步另立交接（HOF）；登记不代表已通知或已接收。

## 5. 关系与维护

- 目录与文件归属：[04 第 7 节](04-review-and-roadmap.md#backend-design-20261119)。当前模块现状：[02 · 模块职责](02-module-boundaries.md)。
- 本决定变化时直接修改本页并更新日期和状态；被新决定取代时把状态改为“已被 XX 取代”，链接新页。
- 架构描述的通用规范可参考 ISO/IEC/IEEE 42010、arc42 模板和 C4 模型；本目录暂不整体改写为这些格式。
