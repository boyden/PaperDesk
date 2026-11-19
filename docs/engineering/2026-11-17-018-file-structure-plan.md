# ENG-20261117-018：文件结构整理计划与开发交接

- 日期与时区：2026-11-17，America/New_York。
- 维护人／角色：本聊天架构师；本轮只做结构审查、计划和用户授权的开发通知。
- 用户来源：文件结构审查之后，用户要求“给开发写出可行的修改plan，然后通知开发修改”。
- 唯一实施计划：[架构优化路线第 6 节](../architecture/04-review-and-roadmap.md#file-structure-plan)。本记录不复制计划。
- 范围：Git 基线、归档与旧路径退出、按业务整理前后端、文档索引与验收；保持当前产品协议及正式数据路径。
- 状态：计划已落盘；开发接收及实际实施待回执，不预写完成结论。
- 版本边界：共享混合工作区；本聊天不暂存/提交/移动业务源码，不认领开发正在进行的 PM-014/r7。依据文件及本次文档变更证据保存在本机 `archive/architecture/ENG-20261117-018/`。

## 本人实际工作与验证

已只读核对根目录、Git 跟踪/忽略、源码职责、旧路径真实目标、QA 输出脚本、工程索引及开发当前进度；将可执行方案原位加入架构优化路线。现有正式源码位于 `app/`，旧 `outputs/paperdesk` 为指向它的链接；不能误当重复源码递归删除。

本轮仅检查计划/交接编号、现行引用与文档差异，不运行论文应用回归、不操作正式库、不发布或外发项目。原始检查及本轮文档快照保存在上述忽略目录，换机器需单独取得。

<a id="hof-20261117-012-r1"></a>
## HOF-20261117-012 / r1：按计划整理项目文件结构

- 发出时间：2026-11-17，America/New_York；具体通知时间见下方工具回执。
- 发出角色：架构师；ENG-20261117-018。
- 接收角色／目标聊天：开发工程师；本机聊天 `01a1eb39-157a-7b80-9add-f9c2a5bdd24a`，标题“开发工程师”。
- 交接类型：结构整理实施；本次属于明确用户授权的开发任务，不要求 PM 再批准普通结构选择。
- 关联：本轮文件结构审查、上述唯一计划；与 HOF-003 的 Git 主责/差异核对部分关联，实际处理后可互链，不能预先关闭 HOF-003。其他业务交接照原记录继续。
- 当前修订：r1；计划尚未实施。

### 请接收方做什么

1. 明确接受或列出具体缺项，在本记录追加开发回执及本人实施记录链接。可在本工作记录追加阶段实施，或使用实际已分配的新工程号并互链，不能重复占号或复制另一份计划。
2. 先完成正在验证的 PM-014/r7 候选，再按唯一计划 S0–S5 分阶段实施；开始移动前先在本人记录写明分组路径清单、依赖、测试和恢复安排。协调同一共享 checkout 的文件写入与唯一 Git 集成顺序。
3. 每阶段交付实际源码/提交身份、旧新路径清单、验证及证据。最终给出独立 QA 待核对范围；发现结构调整需要变更产品行为时先说明影响，不自行弱化原 PD。

### 输入、候选与授权边界

- 输入：[计划正文](../architecture/04-review-and-roadmap.md#file-structure-plan)、[角色通信入口](../COMMUNICATION.md)、当前工作区与最新产品需求；审查中的数量只是当时观察，执行前重扫。
- 当前候选：开发仍在做 PM-014/r7 浏览器验证；本计划没有可提测的重构候选。S0 由 ENG 固定可重建基线，不能拿旧 HEAD 或其他任务测试结果代替。
- 数据与恢复：结构整理不需要正式资料迁移；保全原归档、论文与数据库，按计划处理链接及恢复点。本轮未做数据备份或恢复，未授权删除资料。
- 明确排除：新增产品行为、API/schema 升级、性能改造、第三方插件分发、外部 push/发布及真实提供方请求。外部提交仍需用户批准最终内容。

### 期望回执与结果

- 回执：接受 / 退回并列缺项 / 受阻并列所需输入；接收与实施不等于验收完成。
- 完成判据：S0–S5 有实际交付、核对清单及剩余项；架构师核对边界后关闭本交接，独立 QA 的功能结论另留真实回执。
- 通知状态：已发送；send_message_to_thread 工具成功返回目标聊天 ID，详见本机 [notification.json](../../archive/architecture/ENG-20261117-018/notification.json)。工具送达不表示开发已明确接收。
- 接收回执／结果／关闭依据：待接收方填写，当前无。

## 通知追加记录

2026-11-17 21:49 EST：按用户明确要求向“开发工程师”聊天发送 HOF-012/r1 实施通知，包含唯一计划、顺序、前置候选、验收及授权边界。工具返回成功；接收回执与实施结果以开发实际记录为准。本聊天未发送给 PM/QA，未执行业务修改或 Git 集成。

## 开发回执与阶段计划

开发工程师明确接受HOF-012/r1，用户授权边界沿原正文。PM-014/r7已完成代码/437 Python与262 JS、隔离浏览器实际尺寸及查询换源保存编辑，源码和截图已归档ENG-015/r7-delivery与r7-browser。

执行顺序：S0可恢复本地Git候选与实际源码快照；S1报告直接写archive；S2旧链接退出；PM-017布局独立候选（ENG-019）；再S3前端分组、S4后端依赖/路由提取、S5收尾。S3和PM-017不并行写main/style/FolderTree等文件。每组移动前留旧新路径JSON，验证后再进入下组，不留转发文件。

S0纳入范围拟为已通过r7固定候选的app源码/测试/必需资源，以及已读维护规范、当前角色档案、README和tools；Git暂存区开始为空，当前main/4592aa6不代表最新工作区。排除archive/outputs/work/正式data/凭据/依赖/dist/官方extensions等，现有同名源/归档链接先核实真实目标。其他角色贡献按原归属集成，不当本人成果；不使用reset/clean/stash覆盖共享工作。

恢复安排：先保存当前Git状态、差异和源码依赖ZIP，再按明确allowlist建codex分支及本地候选提交；各阶段按本地提交和归档路径清单恢复代码或归档位置，正式数据无修改可回退。发现未知归属先保存并排除，不为clean删除文件；后续阶段还未实施。

### S0结果

已在codex/paperdesk-layout-structure本地分支保存候选c382500；纳入已核对的app源码/必需资源/测试及维护规范、角色档案、tools，其他角色作者归属不改。原暂存区为空；实际源文件快照、tracked二进制差异和原Git bundle在archive/engineering/ENG-20261117-018/S0/。未纳入个人数据/凭据/依赖/dist/官方插件/原始证据；没有reset/clean/stash覆盖共享区。后续PM-018文档在此基线之后到达，保留其未暂存改动，在产品阶段另行接收，不顺带纳入S1提交。

### S1结果

run_qa.py通过report_directory直接解析仓库archive/qa/runs，自动创建，不依赖app/qa/runs。两个路径回归通过（全新检出及从符号链接调用）。app/qa/direct-reading-before/source.tar.gz已保全到archive/qa/direct-reading-before/source.tar.gz，前后SHA256一致；source.tar.gz不属于Git源码。

真实本机smoke20261117-215712-560314通过；另从c382500实际git archive独立检出并覆盖本阶段两文件，不带旧QA链接和archive，仅使用本机依赖缓存，完整assets/build/Python/JS冒烟通过，自动报告直接在独立检出archive下生成。证据S1/fresh-checkout-verification.json及fresh-report/；不是用一个纯路径断言代替实际运行。S2及后续源码搬迁尚未执行。

### S2结果

已检查旧别名的实际目标和活动Python/Node调用（无命中）；保全outputs中真实.DS_Store到archive/legacy-outputs，再仅unlink旧源码/包/参考资料/回退目录/QA/work链接，移除空outputs目录。所有真实目标保留，文件目标哈希、链接目标文本哈希及目录inode/元数据前后核对在S2/removed-aliases.json。目录内容未重新哈希，不把元数据检查称为全目录内容验证。首次检查因沙箱拒绝ps而停，改用本机授权读取进程；另发现.DS_Store后先保全，没有递归删除资料。

README/app README、忽略项和当前报告链接已更新为直接archive路径；工程历史中的旧命令字符串保留当时事实。正式根目录启动/停止/测试/文档网络入口继续保留。移除链接后smoke20261117-215932-836172通过（33 Python/37 JS及构建），docgraph10测试与JS语法通过。根命令语法及目标核对通过，另在独立临时库/系统分配空闲端口实际启动→状态→HTTP首页→停止通过，正式8421仍运行。最初固定8428端口检查退出但未保留完整子进程错误，不能据此判根因；动态空闲端口验证通过。

S2证据在archive/engineering/ENG-20261117-018/S2/，包含归档映射和独立入口检查脚本/日志；正式数据、API/schema与前端行为未变。S0/S1本地提交分别c382500/c8b248b，后续布局按ENG-019独立候选执行；S3/S4尚未开始。

<a id="s4-backend-assembly"></a>
### S4结果：后端缩小装配入口

- 日期／角色：2026-11-19，America/New_York；Claude 兼任开发工程师（ENG），在独立 worktree 分支 `worktree-agent-a30d75dc90026459c` 实施，未合并、未推送、未部署。自测，非独立 QA。
- 基线：`20f4149`（当时集成顶点）。本地提交：`4dbd362` S4a 提取 context；`e947c52` S4a 补正 ReadPaper 导入脚本；`c4a7a5d` S4b 领域路由与装配；`7ecef00` S4c 初始化移入应用启动。结构调整：路由方法/路径/状态码、响应、schema、数据目录及 `run.py`/启动脚本的 `uvicorn backend.app:app` 入口均不变；唯一时序变化是建目录/建表/一次性升级从导入时移到 uvicorn 启动阶段（仍在开始服务前）。
- 结果：`app/backend/app.py` 由 1637 行降为 103 行，只负责 `create_app(ctx)`：启动（初始化数据目录与 schema、分析进程）与关闭、本机中间件、注册领域路由和已有模块 install、最后注册论文深链接与静态 `/` 回退。模块级 `ctx`/`app` 只在装配层创建一次，导入本模块不写任何数据。

#### 结构与职责

| 文件 | 职责 |
|---|---|
| `backend/context.py` | `AppContext(root, data)`：数据/PDF/库/设置路径、写锁、请求预览、分析服务实例；`connect/initialize/get_settings/paper/pdf_path/pdf`。导入无 I/O，不反向引用装配层 |
| `backend/api/library.py` | `router(ctx)`：文献库列表与概况、导入、改/删文献、文件夹增删、全局搜索、BibTeX、Crossref 预览/发送、元数据新建、示例文献 |
| `backend/api/reading.py` | `router(ctx)`：打开详情/阅读位置、PDF/页面/图像/页内搜索/截图、参考文献与分析优先级、笔记增删改查、导出 |
| `backend/api/translation.py` | `router(ctx)`：AI 对话记录、AI/模型翻译预览与发送、翻译/查词预览与发送；选区与模型分段等纯函数在模块级 |
| `backend/api/settings.py` | `router(ctx)`：health、设置读取/保存、整库备份/恢复 |
| `backend/paper_records.py` | `unpack`、`library_rows`、`update_paper_transaction`（网页与 MCP 共用的记录读取和字段校验事务） |
| `backend/pdf_pages.py` | `check_page`、`crop_png`（阅读截图、导出截图与 AI 图表预览共用） |
| 既有模块新增 | `library_folders.create`（原 `add_folder_transaction`）、`reading_exports.bibtex`、`translations.DICTIONARY_PROVIDERS/model_translation_target/service_availability/dictionary_engines(settings)` |

没有新建 `services/` 或 `storage/`：唯一独立的共享事务（文献更新、文件夹新建）放入同风格的平铺领域模块；不建空目录。既有 `reader_features/readpaper_report/metadata_repair/reading_exports/translation_jobs/figure_catalog/mcp_access` 保留 `install(app, deps)`，但由装配层传入只含所用键的显式字典，不再传 `globals()`。`mcp_access.py` 只改一行：`server_version` 源码指纹由 `backend/*.py` 改为递归含 `backend/api/`（顶层文件字节输入不变），否则路由代码变化不会反映到 MCP 版本标识；需告知并行修改 MCP 的开发。

#### 旧→新路径与测试补丁目标

逐项 JSON 映射：`archive/engineering/ENG-20261117-018/S4/s4a/mapping.json`、`S4/s4b/mapping.json`。要点：`DATA/FILES/DB/SETTINGS/LOCK/PREVIEWS/ANALYSIS` → `ctx.data/files/db/settings_path/lock/previews/analysis`；`connect/initialize/get_settings/paper/pdf_path/pdf` → `ctx` 方法；各路由函数按上表进入 `api/*`，函数名不变。测试改为补丁 `backend.app.ctx` 属性，`httpx/time/zipfile` 直接补丁其模块对象，`ENGINES` 从 `backend.translations`、`SELECTION_TRANSLATION_SYSTEM` 从 `backend.api.translation`、`features/library_rows` 从各自模块导入；`app.py` 不保留测试别名。`app/scripts/import_readpaper.py` 原从 `backend.app` 导入 `connect`，改为对 `--data-dir` 建 `AppContext` 并执行同样初始化。新增 `tests/test_app_assembly.py`：子进程中导入 context/路由不加载 `backend.app`，再导入 `backend.app` 也不建数据目录，只有进入应用启动才创建库与 pdfs；两个临时数据目录经各自路由导入、设置、预览令牌互不串扰。S4c 后共享测试客户端不经过 lifespan，`tests/test_workflows.py` 在导入后显式 `ctx.initialize()` 其临时库。

#### 验证命令与结果

- 基线：`cd app && .venv/bin/python scripts/run_qa.py full` → `20261119-034704-448070-full` PASS（724 Python/473 JS/MCP/构建）。
- S4a：同命令 `20261119-035335-581034-full` PASS（724 Python）。S4b：`20261119-040105-716311-full` PASS（726 Python 含新增 2 项、473 JS、24 MCP、assets/build）。S4c（最终源码 `7ecef00`）：`20261119-040613-999538-full` PASS（726 Python、473 JS、24 MCP、assets/build）。另每步直接 `pytest tests/`（临时 `PAPERDESK_DATA`、网络守卫）全通过；`ruff --select F` 后端无未定义/未用名称；`tools/docgraph` 10 项单测与 `node --check` 通过。
- 路由：`S4/tools/routes.py` 对比 88 条路由的路径/方法/名称集合与中间件顺序一致；注册顺序因按领域分组而不同，但对 418,554 个（方法, 路径）样本的首个匹配路由与基线完全一致。
- 响应：`S4/tools/golden.py` 在临时库按固定 uuid/令牌跑 111 个请求（含错误码、跨站/外部 Host 拒绝、静态/深链接、备份恢复、分析结果、安装模块路由），`compare.py` 与基线比较无差异；仅屏蔽基线自身两次运行也会变化的注释 PDF 导出字节与示例 PDF 哈希。`/openapi.json` 解析后相等，原始字节仅路径顺序不同（文档页已禁用，非产品接口）。
- 启动：在 8445 端口用与 `run.py` 相同的 `uvicorn backend.app:app` 命令及临时数据目录启动，`S4/s4b/smoke.py` 19 项 HTTP 检查全过；内置浏览器打开首页与 `/papers/<short_id>` 深链接正常渲染 PDF（截图 `S4/s4b/browser-8445-*.jpg`；前端构建取本机现有 dist，未在本分支重建）；随后 `run.py status/stop` 对该数据目录工作正常。S4c 后以全新临时数据目录重复 8445 启动、19 项检查与 `run.py status/stop`，全部通过（`S4/s4c/`）；路由转储只导入 `backend.app`，数据目录未被创建；响应对比仍 111 项无差异。未触碰 8421 与正式 `app/data`；未用 `run.py start` 演练，以免其 `ensure_ollama` 启动本机 Ollama。

证据在 `archive/engineering/ENG-20261117-018/S4/`（baseline、s4a、s4b、s4c、tools）及 worktree `archive/qa/runs/` 对应目录；已复制到主 checkout 同路径（不随 Git）。

#### 限制与后续

- 两实例隔离只覆盖 `context` 与 `api/*` 路由；仍用模块级 `C` 的 `reader_features/translation_jobs/figure_catalog/reading_exports/readpaper_report` 每进程只绑定最后一次 install 的依赖，同进程第二次 `create_app` 会改写它们；`translation_jobs` 的线程注册/锁与 `figure_catalog` 的缓存/锁仍是进程级。`mcp_writes` 直接调用 `reader_features` 模块函数，改为按实例注入需与 MCP 开发协调。因此**不宣称同进程双 App 完全隔离**。
- 对照本机先前准备 `archive/engineering/ENG-20261117-018/S4/preparation.md`（2026-11-17，只读准备）：已满足显式 context、路由不反向导入装配层、导入不写数据、静态回退最后注册、不新增全局别名/转发；未满足其“最小完整替换组”中的消除全部模块级 C 与线程/缓存注册表、`create_app` 作为 uvicorn factory（本次按任务要求保留 `backend.app:app`）、`tests/conftest.py` 统一实例夹具、双 App 交错/后台任务隔离测试。上述留作后续阶段，需根工程师确认范围与 MCP 文件所有权后实施。
- 未运行独立 QA、真实提供方、窄窗/多语言浏览器矩阵；架构/手册/README 中指向 `app.py` 行号的现行链接按计划在 S5 更新，本阶段未改。
- 恢复：按提交逆序 `git revert 7ecef00 c4a7a5d e947c52 4dbd362` 即回到 `20f4149` 结构；本阶段无正式数据操作或迁移，无需数据恢复。

### S4 集成与部署 8421（2026-11-19，集成开发；用户“搞完之后自动build 部署”）

- cherry-pick 无冲突：`8cf1dd4`（S4a）、`41c20e4`、`8e23b0e`（S4b）、`b3532da`（S4c）及记录 `d0109ac`/`bd1847c`。集成尖端（含阅读要点 `eafb66f`）全量回归 `archive/qa/runs/20261119-040835-142569-full` PASS。
- 部署：`run.py stop/start` 用同一 `uvicorn backend.app:app` 入口重启。部署前后对正式服务做逐表摘要与 9 个只读接口响应摘要（`archive/engineering/ENG-20261117-018/S4/deploy-20261119/before.json`、`after.json`）：25 张表全部不变；接口响应除打开详情中按请求变化的 `opening_position.server_now` 时间戳外一致（两次连续请求对照确认该字段本身即逐次变化）。
- 恢复：`git revert` 上述 S4 提交并重启；无数据操作。
- 仍待：两应用同进程完全隔离（模块级 `C`）、S3 前端归组、S5 文档收尾。
