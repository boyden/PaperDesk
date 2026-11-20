# ENG-20261120-004：后端 analysis 领域分包（第一批）

- 日期与时区：2026-11-20，America/New_York。
- 维护人／角色：Claude，开发工程师（ENG）；在隔离 git worktree 中实施，自测不等于独立 QA。
- 任务来源与目标：[HOF-20261120-002 / r1](2026-11-17-018-file-structure-plan.md#hof-20261120-002) 第一批：把 PDF 分析代码迁入领域包 `app/backend/analysis/`，分析路由由 `analysis/routes.py` 注册，消除 `figure_catalog` 模块级依赖字典 `C`；纯迁移，不改 API、数据、缓存键或行为。设计依据见 [架构 04 第 7 节](../architecture/04-review-and-roadmap.md#backend-design-20261119)（交接时该节位于共享工作区，尚未进入本分支基线）。
- 本次范围及关联编号：HOF-20261120-002 批次 1（analysis）；关联 [ENG-20261117-018](2026-11-17-018-file-structure-plan.md)、[ENG-20261119-001](2026-11-19-001-pdf-analysis-worker.md)。
- 通信入口：固定 `docs/COMMUNICATION.md`；本记录未修改该文件，接收／结果消息由集成方登记。
- 工作状态及结论适用范围：已实现、已自测；未部署 8421，未经独立 QA。
- 版本身份：基线 `442729c`；本人提交见 worktree 分支 `worktree-agent-a34c0f78d3bd6d284` 上提交信息含 “ENG-20261120-004” 的提交。QA 源码清单 `source-manifest.json` SHA-256 前缀：基线 `73a3764f7d6b39da`，改后 `b3253d253d850b20`。

## 实际实施

### 旧路径 → 新路径

| 旧路径 | 新路径 | 说明 |
|---|---|---|
| `app/backend/analysis_cache.py` | `app/backend/analysis/cache.py` | 内容未改（`git mv`） |
| `app/backend/analysis_jobs.py` | `app/backend/analysis/jobs.py` | 导入改为 `backend.analysis.worker`/`cache`；`pending_response` 移到 routes.py（HTTP 适配） |
| `app/backend/analysis_worker.py` | `app/backend/analysis/worker.py` | 内容未改；`Process(target=worker.main)` 在 spawn 下按新模块路径导入 |
| `app/backend/figure_catalog.py` | `app/backend/analysis/figures.py` | 分析任务 `scan` 等仍为模块函数（子进程可导入）；去掉模块级 `C` 与 `install()`，状态操作改为每实例 `FigureCatalog(ctx)` |
| `app/backend/reference_catalog.py` | `app/backend/analysis/references.py` | 内容未改 |
| `figure_catalog.install()` 中 6 个图表路由；`api/reading.py` 中 `GET /references`、`POST /analysis/prioritize` | `app/backend/analysis/routes.py` 的 `router(ctx)` | 方法、路径、状态码与响应体不变；其余阅读端点留在 `api/reading.py` |
| — | `app/backend/analysis/__init__.py` | 仅包说明 |

旧路径全部删除，没有转发模块或别名。

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 新包与路由；图表用例改为 `FigureCatalog`，依赖来自 `ctx.connect/lock/paper/pdf/pdf_path/analysis` | `app/backend/analysis/*` | 行为不变；`ALGORITHM`、缓存键 `(sha256, kind, algorithm, engine, options)`、`_automatic_id` 公式、`figure_regions` 读写语义均未改 |
| `AppContext` 创建 `analysis`（任务表模块字符串改为 `backend.analysis.figures`/`backend.analysis.references`）与 `figures = FigureCatalog(self)`；迁移调用 `figures.migrate` | `app/backend/context.py` | 每数据目录各一份；schema 不变 |
| 装配：`analysis` 路由加入领域路由循环；删除 `figure_catalog.install`；MCP 依赖键改为 `figures: ctx.figures`、`references: backend.analysis.references` | `app/backend/app.py`、`app/backend/integrations/mcp/access.py` | MCP 图表/参考文献读取改走本实例目录 |
| MCP `table_csv` 导出改用 `ctx.figures.table_csv_export`，删除调用时延迟导入 | `app/backend/library/exports.py` | 字节与网页 CSV 一致（新断言） |
| 删除已迁出的分析端点及其导入 | `app/backend/reading/routes.py` | — |
| 测试导入改新路径；新增两实例分析隔离测试；CSV 测试补 MCP 导出同字节断言；导入不写盘测试加入 `backend.analysis.routes` | `app/tests/test_analysis_jobs.py`、`test_reference_catalog.py`、`test_app_assembly.py`、`test_figure_catalog.py` | 815 项 Python 通过 |
| 现行架构文档的后端模块表、install 说明及后台缓存表更新为当前位置与现状 | `docs/architecture/02-module-boundaries.md` | 历史工程/QA/产品记录未改 |

核对：`git grep` 旧模块名在 `app/`（后端、测试、脚本、MCP、扩展、启动脚本）中已无引用；`scripts/run_qa.py` 只引用测试文件名 `test_figure_catalog.py`/`test_reference_catalog.py`，这两个测试文件名保持不变。`run.py` 与 `.command` 启动脚本只引用 `backend.app:app`；未发现独立打包脚本。

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| 2026-11-20 改前：导入 `backend.app` 列出 `app.routes`（method、path、status_code） | worktree，临时 `PAPERDESK_DATA`，无 dist | 103 行 | `archive/eng/2026-11-20-004/routes-before.txt` |
| 改前 `cd app && .venv/bin/python scripts/run_qa.py full` | 临时库、合成数据；`.venv`/`node_modules` 为指向主检出的未跟踪符号链接 | PASS：814 Python、647 JS、32 MCP；run `20261120-013203-671554-full` | `archive/qa/runs/20261120-013203-671554-full/` |
| 改后路由清单 | 同上 | 103 行；排序后与改前**完全相同**（同一 method+path+status 集合）。注册顺序变化：8 个分析端点现位于阅读路由之后、翻译路由之前；已核对没有其他路由模式可匹配 `/api/papers/{pid}/figures…`、`/references`、`/analysis/prioritize`，顺序变化不影响匹配 | `archive/eng/2026-11-20-004/routes-after.txt` |
| 目标测试 `pytest test_app_assembly test_analysis_jobs test_figure_catalog test_reference_catalog test_mcp_access` | 临时库 | 97 passed | 终端输出（未另存） |
| 改后 `cd app && .venv/bin/python scripts/run_qa.py full` | 同改前 | PASS：815 Python（+1 新隔离测试）、647 JS、32 MCP；run `20261120-013738-596227-full`；源码快照一致 | `archive/qa/runs/20261120-013738-596227-full/` |

spawn 动态导入由真实进程任务验证：`test_figure_catalog.py`、`test_analysis_jobs.py` 及新隔离测试都经 `AnalysisService` 启动 spawn 子进程，按 `backend.analysis.figures`/`backend.analysis.references` 字符串导入并返回结果。

两实例隔离测试 `test_two_data_directories_keep_analysis_service_cache_and_figure_corrections_apart`（`app/tests/test_app_assembly.py`）：两个临时数据目录导入同一合成 PDF（相同 SHA-256）。断言：服务、缓存文件、`FigureCatalog` 各属本实例；A 完成图表分析后 B 缓存无该键且 B 尚未启动进程；A 的论文在 B 返回 404；A 的人工区域不出现在 B，B 删除该 ID 返回 404；两实例分析进程 PID 不同；关闭 A 的分析服务后 B 进程存活，B `forget` 不影响 A 缓存，B 重新分析结果与 A 自动结果区域一致。

浏览器、真实 PDF 及 8421 服务：NOT_RUN。

## 数据、备份与恢复

不涉及正式数据：未读写 `app/data`，未操作 8421 服务；仅使用临时目录与合成 PDF。schema、缓存键、人工图表修正格式不变，已有 `analysis-cache.sqlite3` 继续命中。回退：`git revert <本提交>` 即恢复旧平铺模块与 `install()`，无数据转换需要撤销。

## 限制与下一步

- 未经独立 QA；未部署。`archive/` 证据位于本 worktree（被 Git 忽略），删除 worktree 前需复制到主检出 `archive/`。
- 基线为 `442729c`；主检出另有未提交的英文文件名工作（ENG-20261119-017）及架构第 7 节文档，集成时需按实际差异合并，本批未触碰这些文件。
- 仍使用模块级依赖字典的模块：`reader_features`、`reading_exports`（`figures.py` 只用其 `Export` 类）、`translation_jobs`、`readpaper_report`、`mcp_access` 等；全系统两实例隔离未达成，本批只证明 analysis 部分。
- 测试文件名 `test_figure_catalog.py`/`test_reference_catalog.py` 未改名，若需与新模块名一致可在后续批次同批更新 `run_qa.py`。
- 建议下一批：translation（`translations`、`translation_jobs`、`translation_history` → `translation/`，同批去除 `translation_jobs.C` 并补两实例任务隔离测试）。

## 追加记录

暂无。

## 协作与交接

- 本次接收：HOF-20261120-002 / r1 批次 1（来源正文见 ENG-20261117-018 的 HOF-20261120-002 节；由调用方在隔离 worktree 中分派）。
- 交测试工程师：影响入口为图表/参考文献/优先分析 8 个端点、MCP 图表/参考文献读取与 `table_csv` 导出、分析子进程启动；期望按上述基线核对路由并复跑 `run_qa.py full`。
- 交付状态：已实现、已自测；待集成、待 QA、未部署。
- 通知、接收与结果：未发送任何 MSG；`docs/COMMUNICATION.md` 由集成方登记。

<a id="integration"></a>
## 集成与部署（2026-11-20，集成者 Claude 开发聊天）

- 基线确认：英文改名（ENG-20261119-017）仍未提交、其他聊天仍在改前端与 `reader_features.py`；本批只改 `app/backend` 分析模块、相关测试与文档，与其未提交文件不重叠，故在隔离 worktree 自 `442729c` 实施，集成时只暂存本批文件（工程索引行单独插入）。
- 提交：`1cd9c84`（内容同 worktree 提交 `cc9bb2c`）。集成后在只含 HEAD 的干净工作树全量 `20261120-014203-298080-full` PASS；证据已复制到主 `archive/qa/runs/` 与 `archive/eng/2026-11-20-004/`（路由前后清单）。
- 部署：旧进程磁盘上已无 `backend.analysis_worker`，新分析任务需重启才可用，故重启 8421。共享工作区同时含 ENG-20261120-003 未提交的 `reader_features.py` 修复（其记录称待重启生效），重启前在共享工作区合跑该修复与本批相关测试 100 项通过。重启后 `/`、`/api/library`（1188 篇）、`/api/settings` 200；`GET /api/papers/{id}/references` 先 202 排队、数秒后 200 返回结果，确认子进程从新路径启动。无数据迁移或结构变化。
- 回执：MSG-20261120-ENG-001 → 架构师，回复 MSG-20261120-ARC-001：接受并完成批次 1；未发送，仅共享文件落盘。
- 未做：独立 QA；全量两实例隔离（其他模块全局字典待后续批次）。建议下一批 translation。
