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
| `backend/library/routes.py` | `router(ctx)`：文献库列表与概况、导入、改/删文献、文件夹增删、全局搜索、BibTeX、Crossref 预览/发送、元数据新建、示例文献 |
| `backend/reading/routes.py` | `router(ctx)`：打开详情/阅读位置、PDF/页面/图像/页内搜索/截图、参考文献与分析优先级、笔记增删改查、导出 |
| `backend/translation/routes.py` | `router(ctx)`：AI 对话记录、AI/模型翻译预览与发送、翻译/查词预览与发送；选区与模型分段等纯函数在模块级 |
| `backend/settings/routes.py` | `router(ctx)`：health、设置读取/保存、整库备份/恢复 |
| `backend/library/records.py` | `unpack`、`library_rows`、`update_paper_transaction`（网页与 MCP 共用的记录读取和字段校验事务） |
| `backend/reading/pdf_pages.py` | `check_page`、`crop_png`（阅读截图、导出截图与 AI 图表预览共用） |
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

<a id="s3-frontend-features"></a>
### S3结果：前端按功能归组

- 日期／角色：2026-11-19，America/New_York；Claude 兼任开发工程师（ENG），独立 worktree 分支 `worktree-agent-ac7ebd7b707ea42e0`，基线 `c28bacb`（已部署的集成顶点）。未合并、未推送、未部署。自测，非独立 QA。
- 本地提交：`113d9b0` S3a 共享依赖；`a00d7f0` S3b 文献库与笔记；`afe888e` S3c 查词/翻译/历史；`c0c7058` S3d 阅读页与应用壳。顺序按计划 共享→文献库/笔记→翻译→阅读页；每组移动后同批改全部 import 与测试路径并删除原文件，无旧路径 re-export、无双入口。API、页面 URL、数据、i18n 键、Vite 入口（`/src/main.jsx`）、`copy-pdfjs-assets`/`run_qa.py` 均无需改动。
- 结果：`main.jsx` 由 612 行降为 5 行，只挂载 `AppShell`。`web/src` 目录依赖无环：`app→library/notes/reader/translation/shared`，`reader→library/notes/translation/viewer/shared`，`library/notes/translation→shared`（`translation→viewer` 仅坐标适配），`viewer→shared`；`shared` 不依赖上层。文件级循环 0。

#### 目录与职责

| 目录 | 内容 |
|---|---|
| `app/`（12） | `AppShell.jsx`（原 `App`，含文献库列表视图状态与路由切换）、`SettingsPanel.jsx`、`usePaperRoute`/`routeMetadata`、`LanguageSettings`、`McpSettings`、ReadPaper 迁移报告；全局样式 `style.css`、`reader.css`（实际为全局主题与阅读布局混合层，规则级拆分留 S5） |
| `library/`（35） | 列表/表格/卡片、就地编辑、作者、标签、阅读状态、文件夹树与移动、侧栏、批量工具、元数据修复；由 `main.jsx` 提出的 `EditPaper.jsx`、`Discover.jsx`；对应模型与样式 |
| `notes/`（19） | 独立笔记回看 `NotesReview`、笔记编辑/控件/菜单/Markdown、生词条目及模型；由 `ReaderTools` 提出的 `NotesPanel.jsx`、`ColorChoices.jsx` |
| `translation/`（21） | 查词菜单/结果/会话、选区翻译卡片与模型、选区设置菜单、翻译历史、请求预览；提出的 `TranslationPanel.jsx`（带 `translation-jobs.css`）、`TranslationSettings.jsx` |
| `reader/`（33） | `ReaderPage.jsx`（原 `Reader` 整段，hooks 顺序与依赖未改）、`PdfDocument`、图表/引文/导出/附件、导航与面板布局、阅读控件、选区工具条、MCP 阅读联动、分析加载；剩余 `ReaderTools.jsx`（`ReaderInfo`/`ReadingStats`/`DeepReading`） |
| `shared/`（17） | `ui`、`i18n`+`locales/en.json`（相邻、单份）、`apiErrorMessage`、`ActionHint`、`LanguageMenu`、`paperRoutes`、`paperEditModel`、`PaperConflictChoices`、`TakeawayField`/`takeaway`、`referenceLinks`、`selectionActions`、`requestPreviewActions`、`settingsEditModel`、新提的 `annotationColors.js`（原 `viewer/OverlayManager` 的 `markColors`，使笔记颜色选择不依赖 PDF 叠加层） |
| `viewer/`（11） | 原分层保留；只改 import 路径与 `markColors` 来源 |

`reader→library` 依赖（`InlineEdit`/`inlinePaperEdit` 标题就地改、`AuthorList`/`FolderTree.FolderMemberships` 资料编辑）按“阅读页编辑同一文献记录”保留，未为此拆出共享层；`AllNotes` 只是 `NotesReview` 的同参数包装，删去后直接渲染 `NotesReview`。

#### 旧→新路径与测试

逐组 JSON 映射与逐行改写日志：`archive/engineering/ENG-20261117-018/S3/g1-shared.json`、`g2-library-notes.json`、`g3-translation.json`、`g4-reader-app.json`、`g4b-analysis-loader.json` 及同名 `*-edits.txt`；函数级提取清单、CSS 修改与验证汇总在 `S3/summary.json`；搬迁/提取/比较脚本在 `S3/tools/`（`move.mjs` 解析每个相对 import 后按映射重算，`split.py` 按顶层函数边界原样搬移并按使用情况分配 import）。

测试只改路径与 mock 边界，断言不删不放宽：`../web/src/X` 字面路径按映射更新；`'../web/src/'+file` 列表与 esbuild `stdin` 入口改为子目录路径；`/^\.\/ui$/` mock 过滤改为 `/^(?:\.\.?\/)+shared\/ui$/`（仍只替换 `shared/ui` 一个模块）；`language-settings` 的 `external` 改为 `../shared/i18n`；读源码文本的断言改读代码现所在文件——阅读器挂载不预取分析、`captureFigure` → `reader/ReaderPage.jsx`，标签筛选按钮 → `app/AppShell.jsx`，`<GeneralSettings/>` → `app/SettingsPanel.jsx`，“无顶栏语言控件”与“拖放不直接写入”同时检查 `main.jsx`、`AppShell`、`ReaderPage`（及 `SettingsPanel`/`PaperTable`）；CSS 断言读 `app/style.css`、`app/reader.css`、`reader/reader-navigation-controls.css`。`tests/test_pm_delivery.py` 的适配器路径改为 `translation/selectionTranslation.js`。JS 测试名清单与基线逐条一致（480 项）。

#### 验证命令与结果

- `cd app && .venv/bin/python scripts/run_qa.py full`：基线 `20261119-042304-271916-full`；S3a `20261119-072248-983785-full`；S3b `20261119-072620-528698-full`；S3c `20261119-072746-669402-full`；S3d（最终 `c0c7058` 源码）`20261119-075137-382300-full`，均 PASS（737 Python／480 JS／26 MCP／assets／build），快照一致、运行期间源码未变。每组另跑 `node --test tests/*.test.mjs`。
- 构建对比（`S3/tools/check.sh`）：S3a 后 `index.js`/`index.css` 与基线逐字节相同；最终 `index.js` 字符串字面量多重集合与基线完全一致（17,080 项，含全部界面文案与 i18n 键调用），`en.json` 为纯重命名，react/math/pdf/worker 分块与字体逐字节相同。
- CSS 顺序：提取 `AppShell`/`ReaderPage` 后无法保持原模块首次导入顺序——`author-list.css` 移到 `reading-status-menu/paper-card/folder-actions` 之后，`mcp-settings.css` 移到 `library-actions.css` 之后，`reader-export-menu.css` 移到全局样式（style/reader/library-sidebar 等 11 个文件）之后。为此在 8446 隔离服务上用浏览器逐元素核对：一是基线与新构建每个元素（含 `::before/::after`）计算样式哈希，覆盖文献库列表/卡片/更多操作/笔记（1280 与 600 px）、导航菜单/设置（1280 px）及阅读页/导出菜单/带标注导出弹窗/资料/翻译/AI/图表/引文/笔记标签（1280 px；阅读页、导出菜单、弹窗另测 600 px）；二是把构建 CSS 每条规则映射回源文件，在上述实时 DOM 与暗色阅读、资料编辑、列表各弹层中查找“顺序翻转的两文件、同特异性、同属性不同值且命中同一元素”的规则对。结果只发现 `reader-export-menu.css` 两条在基线中从未生效（被后加载的同特异性全局规则覆盖）的声明：`.reader-export-trigger{gap:5px}`（实际 `.btn{gap:8px}`）及 700 px 以下的 `font-size:0`（实际 `.reader-header-actions .btn{font-size:10px}`）。为保持现状删除这两条死声明；修正后计算样式全部一致，headless Chrome 截图（文献库、设置、阅读页 1280 px，文献库、阅读页 600 px）与基线构建 SHA-256 完全相同（`S3/visual/`）。这只是保持原显示；按钮间距/窄屏仅图标是否为原设计意图未判断，如需另提产品项。
- 浏览器冒烟（内置浏览器 + headless Chrome，`uvicorn backend.app:app` 于 127.0.0.1:8446，临时 `PAPERDESK_DATA`，演示文献、合成 PDF、文件夹与三条笔记）：文献库列表、卡片视图、更多操作、新建/整理文件夹、编辑文献信息弹窗、作者/标签/要点就地编辑、笔记页与笔记编辑、发现文献、设置页、深链接打开论文并渲染 PDF 与高亮、导出菜单与带标注导出清单、阅读侧栏各标签与资料编辑，均正常。内置浏览器窗格隐藏时 PDF 渲染被节流（基线同样），PDF 渲染以 headless 截图确认。未触碰 8421 与正式 `app/data`。

#### 限制与 S5 遗留

- `app/style.css`、`app/reader.css` 仍是跨领域全局样式，未按规则拆入各功能目录（需逐规则核对级联，S5 或单列）；`library-sidebar.css` 仍由 `AppShell` 按原位置导入。
- 未再拆 `AppShell`/`ReaderPage` 内部 hooks（当前入口没有独立 hook 定义；拆分会改动组件内部结构，留后续按职责另做）。`reader→library` 依赖保留。
- 现行文档中指向旧前端路径的链接（`docs/architecture/02-module-boundaries.md`、`03-data-and-flows.md`、`docs/manual/library.md` 等）按计划在 S5 更新；工程/产品/QA 历史记录保留当时路径。
- 未运行独立 QA、真实提供方、200% 缩放、触控板与完整多语言矩阵；中英文切换只覆盖 i18n 单测与字符串集合对比。
- 恢复：`git revert c0c7058 afe888e a00d7f0 113d9b0` 回到 `c28bacb` 结构；无数据操作。

### S3 集成与部署（2026-11-19，Claude 兼任开发）

- 集成：S3 在 `c28bacb` 上的五个提交 cherry-pick 到 MCP 第五批之后的 `9542758`，无冲突，新提交依次为 `e44f6a6`（S3a）、`0ada15c`（S3b）、`b38d66f`（S3c）、`3f0a1de`（S3d）、`f52bc0f`（本记录 S3 段）；上文 `113d9b0`…`631c47e` 为子任务分支原哈希，分支与工作树已删除。第五批只改后端与 `tests/test_mcp_tasks.py`，与 S3 无文件重叠。
- 集成后全量回归 `20261119-130452-722990-full` PASS（747 Python／480 JS／MCP／assets／build）。随后补 MCP 设置页导入目录（`929ad45`，见 ENG-20261118-002），回归 `20261119-130832-810367-full` PASS（747／481）。
- 部署 8421（仅前端，后端与第五批部署相同未重启）：`npm run build` 更新 `app/dist`，实际 JS `index-B6o2UNTF.js` 与磁盘 SHA-256 一致，页面加载 50 行文献、控制台无错误。部署前快照 `library-before.sqlite3`、`settings-before.json`、旧 `dist-before/` 及前后指纹在 `archive/engineering/ENG-20261117-018/deploy-S3-20261119/`：28 表全部字段指纹前后一致，设置文件逐字节相同；只读接口仅首页（新资源哈希）与 `/api/papers/{id}`（每次请求的 `opening_position.server_now`）不同。无数据操作。
- 恢复：把 `deploy-S3-20261119/dist-before/` 复制回 `app/dist`，或 `git revert 929ad45 f52bc0f 3f0a1de b38d66f 0ada15c e44f6a6` 后重新构建。
- 仍未做：S5（现行文档旧前端路径、全局样式拆分评估）；独立 QA。

### S5 文档收尾（2026-11-19，Claude 兼任开发）

- 现行文档旧路径更新（只改路径/现状描述行，文件仍含其他角色未提交改动，未由本人提交）：`docs/architecture/02-module-boundaries.md`（后端表改为装配层 `app.py`＋`context.py`＋`api/` 四领域路由＋`paper_records.py`，安装方式改述为显式依赖字典与仍存的模块级 `C`；前端节补分组与依赖方向，各行加所在目录，`PdfDocument` 链接与分层图 `ReaderPage`）、`03-data-and-flows.md`（阅读保存与草稿依据链接）、`04-review-and-roadmap.md`（ARCH-006 现状、目标结构已落地部分）、`06-pdf-opening-performance.md`（`library_rows` 现位于 `paper_records.py`）、手册 `library.md`、`backup-and-migration.md`、`ai-and-settings.md`、`getting-started.md`、`reading.md` 的维护依据。
- 核对：脚本扫描根/app README、测试用例、USAGE、功能状态、架构页与全部手册的相对链接，0 个失效；旧前端平铺路径与 `app.py` 行号引用已无现行出处。工程索引表当前未被空行拆开，无需修改。工程/产品/QA 历史记录保留当时路径。
- 未做：`app/style.css`、`app/reader.css` 规则级拆分（需逐规则级联核对，建议另列）；`AppShell`/`ReaderPage` 内部 hooks 拆分；两应用同进程完全隔离。最终完整回归与浏览器关键主线随本轮下一次部署执行并记录。


<a id="hof-20261120-002"></a>
## HOF-20261120-002 / r1：后端按领域分包

- 发出：2026-11-20 01:22 America/New_York；架构师 / ENG-20261117-018；接收：开发工程师，具体聊天未指定；类型：实施交接。
- 用户明确要求按补充意见给出具体方式交开发；唯一架构决定与完整批次见 [第 7 节](../architecture/04-review-and-roadmap.md#backend-design-20261119)。本次不授权自动外发或正式数据操作。
- 请开发先确认英文文件名并行工作已正常提交或协调出稳定不重叠基线；再固定源码、依赖、路由、权限、行为和测试清单。从 analysis 首批开始，按第7节同步迁 worker 入口与动态模块路径、分析路由、所有调用/测试/脚本，消除本批 figure_catalog 全局依赖；逐批保留协议、数据和启动路径。每批报告旧新路径、版本身份、实测命令与证据、失败和回退，再安排后续批次。
- `paper_terms`、`sidebar_order` 属 library，领域声明/storage统一升级；拆 reader_features 第一批先去模块级依赖；其他全局字典逐批消除。每个领域 routes.py 注册；仅转换，不引入旧路径兼容转发。
- 输入身份：当前混合工作区 HEAD `46ff568` 不代表完整候选；英文改名仍未提交，实际依赖/测试引用数及打包方式由开发按固定基线重新核对。验证用合成数据和独立临时库，不调用真实外部服务；未运行重构测试，未改业务代码、提交或操作正式库。
- 完成判据：开发按批提交可运行候选、对照基线及自测证据；全量隔离和独立 QA 各自记账。请回复接受与工程记录，或退回/阻塞及原因。通知 MSG-20261120-ARC-001 未发送，尚无接收、结果或关闭回执。
