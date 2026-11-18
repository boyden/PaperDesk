# ENG-20261117-009：协议清理与 Git 职责

- 日期与时区：2026-11-17，America/New_York。
- 维护人：本聊天的架构师；基于本轮明确清理指示实施限定工程动作，验证属于开发自测，不冒充独立 QA。
- 任务来源：用户要求消除版本兼容层、统一协议，并明确架构师及 Git 维护分工。
- 范围：清理无持久数据影响的旧翻译动作及废弃渲染实现，固定协议演进规则与 Git 主责；数据格式切换单独设计一次性迁移。
- 版本：混合工作区；改动前源码、HEAD 与指纹见本机 `archive/engineering/ENG-20261117-009/`。本轮没有授权对外提交，未执行发布。
- 状态：本轮无持久数据影响的协议/渲染清理及 Git 分工落地；自动自测通过，独立 QA、浏览器复测和剩余数据迁移待后续处理。

## 架构决定与实际改动

统一决定见 [当前协议统一与 Git 分工](../architecture/05-protocol-and-git.md)：一个当前运行协议，必要历史资料在明确的升级/导入边界一次转换，迁移完成后删除旧双读双写。数据/schema 尚未转换的项目如实列待办，不称已经全部消除。

| 本人改动 | 文件 | 实际结果 |
|---|---|---|
| 删除旧自动选区准备/执行通道、direct 标志与死分支；执行端只接收当前动作 | `app/backend/app.py` | 废弃预览字段返回 400，废弃/未知执行动作返回 403且零传输；当前远程 Send、查词显式动作和快照执行保留 |
| 明确模型和翻译预览的 engine，拒绝未知或缺失分发类型 | `app.py`、`web/src/requestPreviewActions.js` | 不再把缺 engine/旧 model 别名自动当 AI；跨执行器 token 拒绝 |
| Reader 与选区卡片共用审核分发 | `web/src/main.jsx` | 删除 require_approval、directSelection 参数及旧选择分支，使用同一 runReviewedRequest |
| 删除无生产引用的旧渲染实现 | `pdfCanvasEngine.js`、`pdfResolution.js`、`pdfWordGeometry.js` | 当前源目录只保留官方 Viewer 路径；没有删除 PDF.js 平台适配或字体/坐标处理 |
| 退休实现专属测试，保留真实渲染检查与当前 Viewer 测试 | 删除三个对应测试；改 `pdfjs-documents.test.mjs` | 合成 PDF 直接调用 PDF.js 绘制，继续核对字体/操作符、有效像素和原字节哈希；当前 Controller/坐标/文字层测试保留 |
| 将旧通道的有效保障迁到当前契约回归 | `test_selection_actions.py`、`test_pm_delivery.py`、`test_migration_value.py`、`request-preview-actions.test.mjs` | 保留范围/页码/限长、来源与快照、撤销确认、单次执行、查词隔离和截断持久化；新增废弃字段/动作和未知引擎拒绝检查 |
| 明确架构师与三角色、Git 主责和共享暂存区规则 | AGENTS、角色通信入口、架构入口/规则、项目 README、交接模板 | 架构师定协议与审查；ENG 日常集成；PM/QA 交付各自内容和证据；不自动推送/发布 |

本轮同步修订架构现状中的相关原条目及功能状态总表的证据边界；PM-009 的需求纠错及其他聊天的功能代码不属于本人交付。

## 验证与候选身份

| 验证 | 结果及边界 | 证据 |
|---|---|---|
| 四个相关 Python 文件的隔离网络禁用检查 | 57 项通过 | [targeted-python.log](../../archive/engineering/ENG-20261117-009/targeted-python.log) |
| 首次 `python3 app/scripts/run_qa.py full` | 212 Python、120 JS、构建通过；随后进一步让 Reader 共用审核分发，故以最后运行作为最终源码证据 | [full-run.log](../../archive/engineering/ENG-20261117-009/full-run.log) |
| 最后 `PYTHONDONTWRITEBYTECODE=1 python3 app/scripts/run_qa.py full` | 212 Python、120 JS、资源及构建 PASS；snapshot_consistent、source_unchanged 均 true | [最终报告](../../archive/qa/runs/20261117-163604-626049-full/RESULT.md)、[summary.json](../../archive/qa/runs/20261117-163604-626049-full/summary.json)、[执行输出](../../archive/engineering/ENG-20261117-009/full-run-final.log) |
| 保存最后测试源码并逐文件比对 | 412 个文件与最后 source-manifest 一致，可用于后续候选复核 | [verification.json](../../archive/engineering/ENG-20261117-009/verification.json)、[candidate/app/](../../archive/engineering/ENG-20261117-009/candidate/app/)、[候选指纹](../../archive/engineering/ENG-20261117-009/candidate-source-manifest.json) |
| 源码依赖搜索与文档/差异检查 | 旧渲染模块无生产/测试残留调用；本轮链接、HOF 锚点、Git 主责规则及限定空白检查结果见归档 | [documentation-check.json](../../archive/engineering/ENG-20261117-009/documentation-check.json) |

未执行独立 QA、真实浏览器、硬件或真实服务验证；QA 脚本明确 release_status=NOT_ASSESSED。本轮只构建隔离副本，没有把通过的自动结果宣称为产品发布通过。第一次尝试 py_compile 因系统字节码缓存路径不可写而未完成，随后用不写字节码的 ast.parse 核对语法，通过；功能检查依以上隔离测试。

最终文档与静态检查通过：11 份涉及文档、118 个本地链接及锚点、旧渲染模块无源代码/测试依赖、Reader 与卡片共享分发、限定 `git diff --check`，以及当前 app 的 412 个文件仍与最后已测候选指纹一致。检查脚本和 JSON 已保存在同一证据目录。

## 数据、Git 与回退

未访问或写入正式论文、笔记、设置和凭据，未迁移正式库、重启服务或替换正式 dist；没有 Git 暂存、提交、分支切换、推送或外部请求。本轮角色规则指定主责，不表示其他角色已接受或已执行 Git 操作。

本轮源码前状态、SHA-256 与逐文件差异保存在本机 `archive/engineering/ENG-20261117-009/`，不随 Git 分发。回退时按本人 hunk 恢复，不能用整份旧文件覆盖共享工作区的后续改动。前后端要作为同一候选部署或回退，旧已打开页面刷新，不为旧页面恢复兼容分支。原始测试报告和删除文件的前副本保留供追溯，不再被生产代码调用。

## 待办与角色交接

文件夹双模型、旧密钥读取、旧包解码和旧来源表示仍待一次性升级，技术目标及先决条件见架构第 05 页，不在本轮无数据清理中虚报完成。

<a id="hof-20261117-003-r1"></a>
### HOF-20261117-003 / r1：向开发交接集成主责与剩余数据统一

- 发出角色／接收角色：本聊天架构师 → ENG；来源为本轮用户的协议清理及 Git 分工要求。
- 正文与输入：[架构技术决定](../architecture/05-protocol-and-git.md)、本记录、最后测试候选/指纹及 PM-006 已有任务。Git 集成规则统一见 [角色通信入口](../COMMUNICATION.md#git-maintenance)。
- 请做：核对本轮差异并明确当前 Git 集成人；按现有 PM-006/T05/T06 等任务给出数据一次升级的实现拆分，优先文件夹唯一模型，再处理设置与备份边界，不另造常驻兼容器。
- 预期输出：ENG 接收记录、实际集成文件/hunk/候选范围，以及能验证归属集合、幂等、失败恢复和旧包转换的工程步骤；不直接将整个混合工作区提交。
- 边界：当前只有限定源码清理获自测通过，正式数据未迁移；先取得可核验恢复点和转换证据，未知或不可定位资料保留异常报告。对外提交仍需现有最终内容批准。
- 通知／接收：未发送，仅共享文件落盘；无接收回执，不预写已接收或已集成。

<a id="hof-20261117-004-r1"></a>
### HOF-20261117-004 / r1：向 QA 交接当前协议与 Viewer 回归

- 发出角色／接收角色：本聊天架构师 → QA；输入为本记录中最后固定候选和自动报告，不复用本机稳定 dist 冒充本候选。
- 请做：独立核对旧字段/动作拒绝且零传输、当前本机/远程/查词行为、完整性与来源保存；按 TEST_PLAN 的适用 TR 及当前 Viewer 场景执行浏览器回归。用户最新纠错中仍未实施的卡片移动/缩放及草稿保护继续单列，不用本轮清理关闭它们。
- 预期输出：QA 接收范围、实际候选身份、逐场景结果、缺陷/未测项及证据；确认旧渲染器退休后当前实际渲染与阅读行为的覆盖。
- 边界：独立测试库及模拟提供方；真实外发未获授权；本轮开发自测不是独立 QA，也不是放行记录。
- 通知／接收：未发送，仅共享文件落盘；无接收回执，不预写 QA 已通过。

## 追加记录

- 2026-11-17：完成本轮限定源码清理和角色/Git 规则，最终隔离自测通过；剩余数据升级、独立 QA 及稳定产物集成按上述交接继续。
