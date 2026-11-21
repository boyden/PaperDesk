# ENG-20261120-019：`app/` 目录结构复核、ADR-08 与开发交接

- 日期与时区：2026-11-20，America/New_York。
- 维护人／角色：本聊天架构师。本记录只含目录结构复核、架构决定和交接，不实施代码；统计是架构师自查，不是独立 QA。
- 任务来源与目标：用户要求“对 app 那个 folder 做一下 tree，看看他们的结构合理吗”，随后要求“写决定和交接”。
- 本次范围及关联：[08 · ADR：`app/` 目录、前端分组、测试与脚本的组织](../architecture/08-app-layout.md)；后端规则 [07 · ADR](../architecture/07-backend-architecture-style.md)；前端现状 [02 第 2 节](../architecture/02-module-boundaries.md#2-前端业务模块)；前序 [文件结构计划](../architecture/04-review-and-roadmap.md#file-structure-plan)（ENG-20261117-018）。
- 唯一技术决定：08 页。本记录不复制决定正文。
- 通信入口：固定 `docs/COMMUNICATION.md`；交接为 [HOF-20261120-012 / r1](#hof-20261120-012-r1)，通知编号 MSG-20261120-ARC-007。后续改名交接为 [HOF-20261120-014 / r1](#hof-20261120-014-r1)（MSG-20261120-ARC-009）。
- 工作状态：**已关闭（2026-11-20 22:45）**。开发按 ENG-20261120-020 实施，架构师核对 7 条完成判据后关闭，见 [关闭记录](#hof-20261120-012-closure)；独立 QA 未做。
- 版本身份：核对时 HEAD `9469f4a`，`app/` 下无未提交改动。

## 实际实施

| 本人改动与原因 | 文件或入口 | 数据是否已应用／行为结果 |
|---|---|---|
| 新建 ADR-08：前端分组与依赖方向、测试与脚本的组织、同名目录说明 | [08-app-layout.md](../architecture/08-app-layout.md)；架构索引加一行 | 仅文档 |
| 关闭交接：08 页状态改为已实施，E1 记录三处移动差异的认定，E4 记录 `review_reading_positions.py` 保留决定及落地结果，第 1 节补更正 | [08-app-layout.md](../architecture/08-app-layout.md) | 仅文档 |
| 本记录与交接正文；登记交接队列、通信记录及工程索引 | 本文件、[角色通信入口](../COMMUNICATION.md#当前交接队列)、[工程索引](README.md) | 仅文档 |

未修改 `app/` 下任何源码、依赖、构建或配置。

## 验证与证据

| 日期／命令或操作 | 实际结果 |
|---|---|
| 2026-11-20 `git ls-files` 按目录统计 `app/` | backend 63、web 191、tests 150（63 个 `.py`、86 个 `.mjs`、1 个 PDF 样例）、mcp 21、extension 18、scripts 10、licenses 12、qa 2 |
| 2026-11-20 扫描 `web/src` 全部相对 import，按顶层目录统计跨目录依赖 | 反向依赖 2 处：`library/usePaperMenu.jsx` → `reader/AttachmentManager`；`translation/TranslationSettings.jsx` → `app/SettingsAdvanced`。其余方向符合 02 页 |
| 2026-11-20 统计 `shared/` 各模块的使用方 | `takeaway.js` 只被 `library` 使用；`settingsEditModel`、`settingsPagesModel` 被 `app`（设置页）和 `translation` 使用；其余被两个以上功能使用 |
| 2026-11-20 在文档中检索各脚本 | `import_readpaper.py`、`migrate_readpaper_annotations.py` 在用户手册中列为协助者入口；`correct_reading_positions.py` 直接写阅读位置列（ENG-016 阶段 C 已记录）；`reading_position_plans/hof-20261118-005.json` 绑定 HOF-20261118-005 |
| `git check-ignore` 及根目录检查 | 运行数据与缓存都被忽略；根目录 `start/stop-paperdesk.command` 是指向 `app/` 的符号链接 |

均为源码静态检查，未运行测试或服务。

## 数据、备份与恢复

不涉及正式数据、数据库或外发。

## 限制与下一步

- 交接已关闭（关闭通知 MSG-20261120-ARC-008 已登记，未发送）。
- 哪些脚本对应的一次性处理已经完成，需要开发按工作记录逐个确认；无法确认的列出来交给架构师或用户决定，不要猜。

<a id="hof-20261120-014-r1"></a>
## HOF-20261120-014 / r1：维护脚本 `review_reading_positions.py` 改名为 `check_positions.py`

- 发出时间及时区：2026-11-20 22:48，America/New_York。
- 发出角色／工作记录：架构师 / ENG-20261120-019（本文件）。
- 接收角色／目标聊天：开发工程师（“开发工程师角色”会话）。
- 交接类型：其他明确动作（改文件名与引用，不改行为）。
- 关联：[08 · ADR](../architecture/08-app-layout.md) E4（保留决定与改名决定）；HOF-20261120-012 关闭记录中的小后续。无 PD 变更。
- 本次授权：用户在架构师聊天中认为该文件名不好（“太长了”），并选择“写交接给开发”。不含外发或正式数据授权。
- 当前修订／变更摘要：r1。

### 请接收方做什么

1. 把 `app/scripts/maintenance/review_reading_positions.py` 改名为 `app/scripts/maintenance/check_positions.py`，删除旧文件名，不留转发文件。
2. 在它的文档字符串开头写明用途：与 ReadPaper 导入配套，用于导入后只读检查全库阅读位置的来源证据；只出报告，不修改数据。同时更新其中的示例命令。
3. 同批更新引用：
   - `app/tests/backend/test_reading_position_api.py` 中的脚本路径；
   - `app/backend/reading/service.py` 中 `impact_review` 的文档字符串；
   - 现行文档：[03 页](../architecture/03-data-and-flows.md)、[05 页](../architecture/05-protocol-and-git.md)、`app/README.md`（若列出脚本）、使用手册（若提及）。
4. 历史工作记录（ENG-20261119-002、ENG-20261120-020、本文件 HOF-012 部分）和 08 页第 1 节背景里的旧名是当时的事实，不改。08 页 E4 的落地结果由架构师在关闭时更新。

### 必须保持不变

脚本的参数、只读行为、输出报告格式；`impact_review` 的名称和行为；测试断言。

### 期望回执与结果

- 请回复：接受 / 退回并列缺项。
- 完成判据：
  1. `app/` 下 `review_reading_positions` 0 处，`check_positions.py` 存在且文档字符串写明用途；
  2. 03、05 页等现行文档中的脚本链接指向新路径，无失效链接；
  3. 相关测试与 `test_architecture_sql.py` 通过，`run_qa.py full` PASS。
- 通知状态及证据：MSG-20261120-ARC-009，2026-11-20 22:49 用户回复 Send 后经 SendMessage 送入“开发工程师角色”会话收件箱（msg_id `455ee726-21f4-4a0a-9c6c-cab2103888a6`）；送达不等于已读或接收。
- 回执与结果：开发 MSG-20261120-ENG-034（[ENG-020 HOF-014](2026-11-20-020-app-layout.md#hof-014)），提交 `e872469`。
- **关闭（2026-11-20 23:02，MSG-20261120-ARC-010）**：3 条完成判据全部满足。架构师在 HEAD `e872469`（`app/` 无未提交改动）上复核：
  1. `app/` 下 `review_reading_positions` 0 处；`scripts/maintenance/check_positions.py` 存在，文档字符串首行写明“与 ReadPaper 导入配套，导入后只读检查全库阅读位置的来源证据，只出报告”，示例命令已改为新路径。
  2. 现行文档（架构页、手册、TEST_PLAN、USAGE、README）中只有 08 页仍出现旧名，均为第 1 节背景（实施前事实）或“原名/现名”说明；08 页 E4 已改为现名并记完成；链接检查 0 失效。另顺带修正 03 页中 ADR-07 重构后遗留的 3 个失效源码链接（`pdf_coordinates.py`、`reader_features.py`、`reading/positions.py`），不属于本交接。
  3. `tests/backend/test_reading_position_api.py` 与 `test_architecture_sql.py` 共 35 项通过；全量 QA PASS（`archive/qa/runs/20261120-230036-344318-full`）。
  交接关闭；关闭通知 MSG-20261120-ARC-010 于 2026-11-20 23:24 用户回复 Send 后经 SendMessage 送入开发会话收件箱（msg_id `0ac061af-4ca2-464f-91e0-f1fbc0608d35`）。独立 QA 未做。

<a id="hof-20261120-012-closure"></a>
## HOF-20261120-012 关闭记录（MSG-20261120-ARC-008）

- 时间：2026-11-20 22:45，America/New_York。架构师核对；回复开发的完成报告 MSG-20261120-ENG-033（[ENG-020 完成判据](2026-11-20-020-app-layout.md#completion)）。
- 结论：**7 条完成判据全部满足，交接关闭。** 判据 1 中与原计划不同的三处移动经架构师确认认可，`review_reading_positions.py` 决定保留，均已写入 [08 页](../architecture/08-app-layout.md) E1、E4。以下为架构师在 HEAD `b7a64ce`（`app/` 无未提交改动）上亲自复核：

| 判据 | 方法 | 结果 |
|---|---|---|
| 1 前端分组 | 列目录 | `web/src/app/` 只剩 `AppShell.jsx`、`routeMetadata.js`、`usePaperRoute.js`、`style.css`；`settings/` 含 8 个设置页及样式和 `settingsPagesModel`；附件组件在 `notes/`，迁移报告在 `library/`，`reader.css` 在 `reader/`。`takeaway.js`、`settingsEditModel.js` 留在 `shared/`：已核实前者被 `shared/TakeawayField.jsx`、`shared/paperEditModel.js`、`reader/ReaderTools.jsx` 及 `library` 使用，后者被 `settings/` 与 `translation/SelectionSettingsMenu.jsx` 使用，认可 |
| 2 前端依赖检查 | `node --test tests/web/architecture.test.mjs` | 4 项通过；故意违规失败的验证采信开发记录 |
| 3 测试分组 | 列目录；发现对照采信开发记录 | `tests/` 下只有 `backend/`、`web/`、`extension/`、`fixtures/`、`helpers/`，顶层无测试文件 |
| 4 脚本 | 列目录 | `scripts/build/` 2 个、`qa/` 2 个、`maintenance/` 3 个；`correct_reading_positions.py`、`upgrade_translation_history.py`、`reading_position_plans/` 已不在源码树 |
| 5 README 与 02 页 | 读文档 | `app/README.md` 有目录说明；02 页前端表已更新 |
| 6 构建、接口、全量 QA | `run_qa.py full`；`surface.py` 与 `surface-9469f4a.json` 比对；`lint-imports` | 全量 QA PASS，`archive/qa/runs/20261120-224331-134217-full`，Python 871 项 0 失败，6 个步骤均 PASS；路由 106 条、MCP 工具 36 个逐字节一致；4 条契约 KEPT |
| 7 文档链接 | 在架构页、手册、TEST_PLAN、USAGE、README 中检索旧路径 | 无旧路径残留；08 页链接与锚点检查 0 失效 |

- 架构师决定：
  - 三处移动差异：全部认可，理由见 08 页 E1“与原计划不同的三处移动”；第 1 节补记了原统计漏算 `shared/` 内部使用者的更正。
  - `review_reading_positions.py`：保留在 `scripts/maintenance/`，作为 ReadPaper 导入后的只读复核工具，理由见 08 页 E4。
- 小的后续（不阻塞关闭，请开发下次顺手处理）：`review_reading_positions.py` 的文档字符串补一句“与 ReadPaper 导入配套，用于导入后的复核”。
- 未做：独立 QA；浏览器全面回归（开发已在 8421 检查设置“数据管理”页）。
- 通知：MSG-20261120-ARC-008（关闭通知）已登记，未发送。

<a id="hof-20261120-012-r1"></a>
## HOF-20261120-012 / r1：按 ADR-08 整理 `app/` 目录（前端、测试、脚本）

- 发出时间及时区：2026-11-20 19:15，America/New_York。
- 发出角色／工作记录：架构师 / ENG-20261120-019（本文件）。
- 接收角色／目标聊天：开发工程师（“开发工程师角色”会话）。
- 交接类型：其他明确动作（按架构决定移动文件和补检查，不改行为）。
- 关联：[08 · ADR](../architecture/08-app-layout.md) E1–E5；[07 · ADR](../architecture/07-backend-architecture-style.md) D10、D11；无 PD 变更。
- 本次授权：用户在架构师聊天中要求“写决定和交接”。不含外发、正式数据修改授权；部署按开发既有本机维护授权执行。
- 当前修订／变更摘要：r1。

### 请接收方做什么（按阶段顺序，可分阶段提交）

**阶段 1｜前端分组（E1）**
- 新建 `web/src/settings/`，把 `app/` 中的设置页、设置样式及 `shared/` 中的 `settingsEditModel`、`settingsPagesModel` 移入。
- `ReadPaperMigrationReport.jsx`、`migrationReportModel.js`、`migration-report.css` 移到 `library/`。
- `AttachmentManager.jsx`、`attachmentModel.js`、`attachment-manager.css` 从 `reader/` 移到 `notes/`。
- `reader.css` 从 `app/` 移到 `reader/`；`takeaway.js` 从 `shared/` 移到 `library/`。
- 移动后 `app/` 只剩 `AppShell`、路由与 `style.css`。同批更新全部 import、CSS import、测试中的源码路径，删除旧路径。

**阶段 2｜前端依赖方向与检查（E2）**
- 消除不符合 E2 允许表的依赖，包括阶段 1 后出现的同层依赖（例如 `library` 使用附件组件，`translation` 使用 `SettingsAdvanced`）。做法由你决定：放入 `shared/`、由上层组合，或调整组件归属。
- 新增前端源码检查测试（如 `tests/web/architecture.test.mjs`），按 E2 的允许表检查 `web/src` 中所有相对 import，纳入全量 QA；用一处故意违规验证它会失败。

**阶段 3｜测试目录（E3）**
- 按 E3 建立 `tests/backend/`、`tests/web/`、`tests/extension/`，保留 `fixtures/`、`helpers/`；`mcp/tests/` 不动。
- 按过程命名的测试文件改为按被测对象命名，并附改名对照表。
- 更新 `run_qa.py` 的测试发现路径。
- 保存迁移前后的测试发现清单，逐项对照（除对照表中的改名外完全一致）；确认 `conftest.py` 的正式库保护覆盖全部 Python 测试。

**阶段 4｜脚本（E4）**
- 按 E4 分到 `scripts/build/`、`scripts/qa/`、`scripts/maintenance/`。
- 对每个数据维护或一次性脚本，查对应工作记录，判断是否仍需要：已完成的删除；`reading_position_plans/` 移到 `archive/` 的对应工作档案；无法判断的在工程记录列出并请架构师或用户决定。
- 保留的维护工具不得直接写业务表，改为调用所有者领域的公开函数（`correct_reading_positions.py` 若保留，须经 `reading` 的阅读位置写入函数）。
- 把 `scripts/` 纳入 `test_architecture_sql.py` 的写入所有权和公开模块检查。
- 同批更新 `package.json`、`run_qa.py`、用户手册与架构文档中对脚本路径的引用。

**阶段 5｜说明与文档（E5）**
- 在 `app/README.md` 写目录说明：`app/extension`、`app/mcp` 是客户端，`backend/integrations/*` 是服务端接入；前端 `reader/` 对应后端 `reading`、`analysis`。
- 按最终结构更新 [02 页第 2 节](../architecture/02-module-boundaries.md#2-前端业务模块)的前端模块表。

### 必须保持不变

- 界面行为、样式效果、构建产物的功能、全部 HTTP 接口与 MCP 工具。
- 测试的断言内容：只移动和改名，不删除、不放宽断言；因路径变化必须修改的源码定位断言改到新的唯一路径。
- 维护工具的输入输出与默认只读行为（改为调用领域函数后，写入结果须与原来一致）。

### 输入、依据与候选

- 需求依据：无 PD 变更。
- 源码身份：HEAD `9469f4a`；开始时以实际 HEAD 为基线，记录前端构建产物文件清单、测试发现清单和路由清单。
- 复现与数据：不适用（重构）；维护工具的验证只用临时库或副本，不用正式库。
- 已完成与证据：见本记录“验证与证据”。
- 未完成与限制：一次性脚本是否已完成未逐个核实。
- 本次明确排除：ADR-08 E6 所列事项；前端行为与样式改动；后端结构（已由 ADR-07 完成）。

### 期望回执与结果

- 请回复：接受 / 退回并列缺项 / 受阻并列所需输入。
- 接收方工作记录：接收后补链接。
- 完成判据（全部满足才算完成）：
  1. `web/src/app/` 只含应用外壳、路由与全局样式；`web/src/settings/` 存在并包含全部设置页；附件组件在 `notes/`，迁移报告在 `library/`，`reader.css` 在 `reader/`，`takeaway.js` 在 `library/`。
  2. 前端架构检查测试在全量 QA 中执行并通过，且用故意违规验证过会失败；`web/src` 中没有不符合 E2 的 import。
  3. `tests/` 按 E3 分组；迁移前后测试发现清单逐项对照一致（改名有对照表）；正式库保护覆盖全部 Python 测试。
  4. `scripts/` 按 E4 分组；源码树中没有已完成的一次性脚本和交接数据；每个保留的维护工具有用途说明，且不直接写业务表；`test_architecture_sql.py` 覆盖 `scripts/`。
  5. `app/README.md` 有目录说明；02 页前端表已更新。
  6. 前端构建成功；路由与 MCP 工具清单与基线一致；`run_qa.py full` PASS，保留报告路径。
  7. 文档中指向被移动文件的链接全部更新，无失效链接。
- 通知状态及证据：MSG-20261120-ARC-007，2026-11-20 19:15 用户回复 Send 后经 SendMessage 送入“开发工程师角色”会话收件箱（msg_id `9297cf91-fd1b-4b39-910f-17005da28c69`）；送达不等于已读或接收。
- 回执链接与时间：待接收方填写。
- 结果链接与剩余项：待接收方填写。
- 关闭依据与时间：2026-11-20 22:45 已关闭，见 [关闭记录](#hof-20261120-012-closure)。关闭交接不代表独立 QA 通过。
