# ENG-20261119-001：PDF 分析工作进程、异步接口与持久缓存（PDF 打开性能 P2）

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（Claude 子聊天，在独立 Git worktree 中实施）。自测不代替独立 QA，也不代替架构师对 D4/D5 的审查。
- 任务来源与目标：[HOF-20261118-006/r1](2026-11-18-003-pdf-opening-performance.md#hof-20261118-006-r1) 的 P2；用户要求完成全部待办 ENG 交接。按 [06 · PDF 打开性能](../architecture/06-pdf-opening-performance.md) D3–D5 实施，建立在 P1（[ENG-20261118-004](2026-11-18-004-pdf-opening-implementation.md)，提交 `64f5883`）之上。
- 本次范围及关联：PD-QLT-001、PD-FIG-001/002、PD-REF-001/002；[QA-20261117-002](../qa/2026-11-17-002-pdf-opening-performance.md) A02；[PM-20261117-005](../product/2026-11-17-005-pdf-opening-plan.md) 第 6 节缓存预算。06 第 3 节 P2 门槛的浏览器计时矩阵不在本次范围（见“限制”）。
- 通信入口：固定 `docs/COMMUNICATION.md`。本记录不改共享协调文档，队列与功能状态行由集成方补登。
- 工作状态：已实现、已自测、已在 worktree 分支本地提交；未合并、未部署 8421、未经 QA 与架构师审查。
- 版本身份：基线 `61f1c1d`；本人提交见“追加记录”。

## 实际实施

### 协议（D4，单一当前协议，旧同步返回已删除）

| 接口 | 响应 |
|---|---|
| `GET /api/papers/{id}/figures` | 完成：`200 {status:"complete", items}`，读取时叠加 `figure_regions` 的人工修正、隐藏与手动区域；未完成：`202 {status:"queued"\|"running", done, total}`（页进度）并确保已入队；失败：`200 {status:"failed", retryable, error}` |
| `GET /api/papers/{id}/references` | 同上；完成体为 `{status:"complete", items, method, style, offline}`，`local_matches` 在 API 进程按当前文献库计算 |
| `POST /api/papers/{id}/analysis/prioritize` body `{kind:"figures"\|"references"}` | 升为“显式”优先级；对失败任务重新入队。完成时 `200 {status:"complete"}`，否则同上 202/failed；`kind` 非法 400，论文或 PDF 不存在 404 |
| `GET /api/papers/{id}/figures/hidden` | 改为只读 `figure_regions`（隐藏条目本就是完整副本），**不触发分析** |
| `POST /figures`（新建手动区域）、手动区域的 `table.csv`/删除 | 不再依赖自动结果；涉及自动图表的修正/隐藏/CSV 在自动结果缺失时返回 409“图表识别尚未完成” |

前后端同批切换：`app.py` 原同步 `/figures`、`/references` 路由删除；`reference_catalog.catalog()` 拆为 `parse(doc, progress)`（工作进程）与 `with_local_matches(result, papers, pid)`（API 进程），旧函数删除。

### 后端

| 本人改动与原因 | 文件 | 行为结果 |
|---|---|---|
| D3：新增分析工作进程入口。只接收 (模块, 函数, PDF 路径)，自行读文件、计算 SHA-256、报告每页进度，返回可序列化结果；不连接主库；`nice(10)`、忽略 SIGINT；启动时先导入 PyMuPDF 再回 `ready`，启动耗时不计入任务时限 | `app/backend/analysis_worker.py`（新） | 计算全部离开 API 进程 |
| D3：API 进程内调度器 `AnalysisService`。单个 `spawn` 子进程，一次只交一个任务；优先级“显式 > 阅读”，同级按最近请求优先；同一缓存键只算一次（多标签共享）；总超时 120 s、无进度 30 s 即杀进程并重建，任务记为可重试失败；子进程崩溃同样处理；任务内异常记为不可重试失败；结果 SHA-256 与键不符则不发布；调度线程对任何异常保持存活；删除论文时丢弃其排队任务与缓存 | `app/backend/analysis_jobs.py`（新） | 见验证 |
| 取舍（06 写“如 ProcessPoolExecutor”）：改用单个 `multiprocessing.Process` + Pipe。原因：Python 3.9 的进程池无法强杀正在运行的任务，也不便回传页进度；自管进程可 `kill()` 后重建。06 未列的“后台预取”档位当前无调用方，不设空档位 | 同上 | 待架构师审查 |
| D3：应用 lifespan 启动调度线程（并预热工作进程）、关闭时杀进程；未走 lifespan 的进程（测试客户端）首次请求时惰性启动 | `app/backend/app.py` | 8441 实测 SIGTERM 0.23 s 退出，工作进程同时结束 |
| D3：删除 `figure_catalog._LOCK` 长持锁与 `_CACHE`；`automatic_figures` 改为纯函数 `scan(doc, progress)`；人工框选表格的同步短操作保留但不再加锁 | `app/backend/figure_catalog.py` | 不同论文不再互相等锁 |
| 自动图表 ID 公式不变：`auto_ + sha256([论文 id, 页, 类型, rect])[:24]`，在 API 进程返回时计算；缓存条目不含论文 ID，故同字节 PDF 可共享结果 | 同上 | 现有 `figure_regions` 修正与隐藏无需迁移即继续匹配（有回归用例） |
| D5：独立缓存文件 `data/analysis-cache.sqlite3`（WAL）。键＝PDF SHA-256 + 类型 + 算法版本（`figures-1`/`references-1`）+ `pymupdf-<VersionBind>` + 选项（当前 `{}`）；路径、mtime、论文 ID 不入键。载荷为 zlib 压缩 JSON，附 SHA-256 校验；单事务写入；超过 256 MiB 按最近访问淘汰（刚写入的不淘汰）；读到校验失败的行移入 `quarantine` 表（保留最近 20 条）后重算；整个文件无法读取时改名为 `.corrupt-<时间>` 旁置并重建 | `app/backend/analysis_cache.py`（新） | 备份 ZIP 原本只含 `library.sqlite3` 与 `pdfs/`，缓存自然不进备份 |
| 删除论文时清除该 PDF 哈希的缓存 | `app/backend/app.py` | 避免已删论文的图注/参考文献文本留在缓存 |

### 前端

| 本人改动 | 文件 | 行为 |
|---|---|---|
| `pollAnalysis`：202 时按 1 → 2 → 4 → 5 s（上限 5 s）退避轮询，回传进度；`failed` 以 `analysisFailed`/`retryable` 拒绝且不自动重试；离开论文（`AbortController`）立即停止 | `app/web/src/analysisLoader.js` | |
| 加载器：面板打开/恢复、固定图表恢复、点击图号/引文为“显式需要”，先 `POST prioritize` 再轮询（保证重试先到服务器）；已在等待时再次点击只提升优先级；空闲加载保持普通优先级；离开论文不报错 | 同上、`app/web/src/main.jsx` | P1 的触发时机不变 |
| 图表栏与参考文献栏显示“排队中 / 已分析 x/y 页”，失败显示原因与“重试”按钮（仅 `retryable`） | `app/web/src/AnalysisStatus.jsx`（新）、`FigureCatalog.jsx`、`main.jsx`、`locales/en.json` | |

### 测试

- 新增 `app/tests/test_analysis_jobs.py`（14）与仅供其子进程导入的 `app/tests/analysis_tasks.py`：202→complete 与进度字段；打开、PDF、隐藏列表、新建手动区域都不触发分析；重启后命中缓存不重算且路径不入键、换引擎版本即新键；超时→可重试失败、普通轮询不重启、显式请求重试、进程替换后其他任务继续；崩溃与任务异常；PDF 字节变化不发布；显式优先、同级最近优先；CPU 密集分析期间 API 单篇请求 <0.25 s；损坏条目隔离重算；损坏文件旁置重建；超预算按最近访问淘汰；自动 ID 公式不变；`prioritize` 校验与失败重试；删除论文清缓存。
- `app/tests/analysis-loader.test.mjs` 增 5 项：退避序列与进度、失败不再轮询、等待中离开即停、显式先 prioritize 且每次等待只发一次请求的语义、离开不报错。
- 既有用例改用当前协议：`api_contract_helpers.analysis()/figure_items()` 轮询到完成；`test_reference_catalog.py` 改调 `parse`/`with_local_matches`。

## 验证与证据

| 日期／命令或操作 | 环境与数据 | 实际结果 | 原始证据 |
|---|---|---|---|
| 2026-11-19 `scripts/run_qa.py full`，运行 `20261119-024908-143920-full`（最终源码） | 临时副本构建 | assets/build PASS；682 Python／457 JS／21 MCP 全部 PASS | worktree `archive/qa/runs/20261119-024908-143920-full/` |
| 同上，较早运行 `20261119-024445-351646-full`（预热改动前） | 同上 | 全部 PASS | 同目录 |
| 2026-11-19 隔离实例探测 `probe.py cold`：5 份样本（14 页 2.3 MB、37 页 11.4 MB、47 页 30.9 MB、120 页 17 MB、另 1 份 4.2 MB）经 API 导入，全部 10 项分析同时入队 | uvicorn 8441，`PAPERDESK_DATA`＝scratch 空库；样本从正式库 `pdfs/` 只读复制，测后删除 | 首次请求全部 `202 queued`，2–11 ms 返回；分析进行中单篇元数据中位 1.7 ms（最慢 4.3 ms，基线 1.7 ms）；30.9 MB PDF 下载 74.8 ms（基线 74.3 ms，+0.7%）、17 MB 43.2 ms；30.9 MB 样本图表扫描在 52 s 时因单页无进度超过 30 s 进入 `failed, retryable`，其余 9 项全部完成 | `archive/engineering/eng-20261119-001/probe-results.json`、`server1.log`、`probe.py` |
| 同上 `probe.py restart`：重启服务后回读 | 同一 scratch 库 | 9 项完成结果全部 `200 complete`（2.7–46 ms），未重算；失败项（内存状态）重新 `202 queued`；元数据 1.7 ms | `probe-results.json`、`server2.log` |
| SIGTERM 时正有分析在运行 | 同上 | 0.23 s 退出，端口释放，无残留工作进程（P1 时期 SIGTERM 需等在途扫描） | 本聊天输出 |
| 预热检查 | 同上 | 服务启动后即有 1 个工作进程；30.9 MB 样本 `202 {status:"running",done:3,total:47}`；停止后 0 个 | `server3.log`、本聊天输出 |
| 前端构建 `vite build --outDir <scratch>` | 本地 | 通过；未写 `app/dist` | 本聊天输出 |
| 浏览器打开论文、轮询 UI、重试按钮 | — | **NOT_RUN** | — |
| 06 §3 P2 门槛的无界面 Chrome 计时矩阵（冷/热/并发各 ≥5 次） | — | **NOT_RUN**；上面是 HTTP 层探测，非浏览器“目标页文字可选”计时 | — |

证据目录在本 worktree 的忽略目录 `archive/`，不随 Git 分发；worktree 清理前需由集成方另存。

## 数据、备份与恢复

- 正式库与 8421：未写入、未重启、未访问。正式库只被只读复制了 5 份 PDF 字节到 scratch，测后已删除。
- 新文件：服务首次启动在数据目录建 `analysis-cache.sqlite3`（及 `-wal`/`-shm`）。只含可重算的自动结果，可随时删除；不进备份。主库 schema 无变化，`figure_regions` 不迁移。
- 回退：回退代码即可；遗留的缓存文件可直接删除。旧的进程内 `_CACHE` 本就随重启清空，无数据要转换。

## 限制与下一步

- 06 §3 P2 验收需浏览器计时矩阵（冷/热/并发各 ≥5 次）、16 篇以上切换回读、人工修正保留的 UI 复测，未做；须交 QA 用固定构建独立复测。
- 30.9 MB 样本按 06 进入可重试失败；用户重试仍会超时，该文档的图表需手动框选。是否放宽单页上限或分页增量发布，需架构师/PM 决定。
- 失败状态只在内存：重启服务后会重新排队一次。
- 同级“最近请求优先”以轮询刷新时间计，多标签同时轮询时次序会交替；06 未规定，可由架构师审查。
- 架构文档 [02-module-boundaries.md](../architecture/02-module-boundaries.md) 第 90 行仍写 `figure_catalog._CACHE`、“冷扫描期间持锁”，[06](../architecture/06-pdf-opening-performance.md) 尚写“未实施”，需架构师按本实现更新。
- D1 点击取舍仍待 PM 在 PD-FIG/PD-REF 确认；本次保持 P1 的点击结果，只把点击改为显式优先。

## 协作与交接

- 本次接收：HOF-20261118-006/r1 的 P2 部分（P1 由 ENG-20261118-004 完成）。
- 交架构师：审查 D4 响应体（`failed` 用 200、`prioritize` 对失败任务即重试）、D5 缓存格式（表结构、键、压缩与校验、隔离方式）和以 `multiprocessing.Process` 代替进程池的取舍。
- 交测试工程师：固定提交（见下）＋`app/.venv` 与 `node_modules` 现有依赖；受影响入口为阅读器图表栏、参考文献栏、正文图号/引文点击、固定图表恢复、图表修正/隐藏/恢复/CSV；期望按 06 §3 P2 门槛与 PM-005 第 4 节矩阵复测；只用隔离 `PAPERDESK_DATA`。
- 交付状态：已实现、已自测；待集成、待架构审查、待 QA。

## 追加记录

- 2026-11-19：本记录随实现一起提交到 worktree 分支；提交号以 `git log` 为准，由集成方在合并后补入索引。

## 2026-11-19 集成与部署 8421（集成开发；用户“搞完之后自动build 部署”）

- 集成：cherry-pick 为 `7c60c7b`（仅 en.json 键并集冲突）；与 MCP 第三批合并后，MCP 图表/参考文献读取改走本分析服务（`6354df9`：explicit 优先级，未完成返回可重试 `APP_UNAVAILABLE` 及进度，`figure_catalog.overlay` 支持 include_hidden）。集成尖端全量回归 `archive/qa/runs/20261119-025430-605953-full` PASS。
- 部署前在线备份与逐表摘要：`archive/engineering/ENG-20261119-001/deploy-p2-mcp3-20261119/`。重启后核对：原有 24 张表摘要全部不变，仅新增空表 `mcp_operations`（MCP 第三批）；新建 `app/data/analysis-cache.sqlite3`。
- 实测：最近阅读的一篇 `GET /api/papers/{id}` 9 ms；`/figures` 先 202，后台完成后 200 complete（10 项，约 4.5 s 轮询）；页面资源 `index-0EGKTAYY.js` 与磁盘一致。
- 恢复：停服务，回退到 `7c60c7b` 之前的提交即可（分析缓存是独立文件，可直接删除；主库未改结构）。
- 仍待：06 §3 浏览器计时矩阵、30.9 MB 样本超时取舍（架构/PM）、02 模块边界文档更新（架构师）、独立 QA。
