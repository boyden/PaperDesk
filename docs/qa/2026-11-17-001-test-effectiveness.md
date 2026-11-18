# QA-20261117-001：测试有效性与预期一致性审查

- 日期与时区：2026-11-17，America/New_York。
- 维护人：Codex 测试审查助手（本聊天）。
- 任务来源：用户要求以测试专家视角检查测试效果是否符合实际预期、有无逻辑混乱；随后要求维护自己的文档，记录工作以便调档。
- 工作状态：本轮审查和记录归档完成；本聊天未实施业务修复。A01–A05 是发现快照中的问题；后续针对性自动复测已执行，见本页追加记录及 QA-20261117-003，历史观察保留。
- 结论：既有自动检查全部通过，但补充复现暴露了行为问题、前后端测试契约冲突和模块覆盖缺口，不能据此认定产品验收通过。

## 范围、依据与版本

检查项目结构、需求/测试文档、QA 执行脚本、现有测试和相关实现；重点检查选区翻译、截断处理、文件夹导入与测试套件映射。依据为当时读取的产品需求、操作行为规格、选区翻译设计第 4.3/7/8 节以及测试计划。新设计明确尚未全部实现，因此分别记录规格差异与已复现行为，不把整份目标文档当作已交付能力。

未执行完整浏览器 E2E、真实触控板、多浏览器或真实模型/在线接口验收。所有复现使用自制 PDF、临时独立数据库和模拟服务；未操作正式文献库、未真实外发。

仓库 HEAD 在归档时为 `0407923aa11272a06bc5db5358969c8bb24cf95a`，但工作区有大量未提交及未跟踪文件，**该提交号不能唯一代表本次被测代码**。

- 自动基线：`20261117-153709-866390-full`，开始时间 `2026-11-17T15:37:09-05:00`；源码清单 `source-manifest.json`。
- 补充审查：同一运行目录下 `audit-snapshot/`，清单 `audit-manifest.json`；与自动基线并非完全同一快照。
- 补充快照关键指纹：`backend/app.py` SHA-256 为 `289c9d7cf16adb40d0b9b7409a7afdecefe73b7f5af28e5de50077b1847ca8c0`；`web/src/selectionTranslation.js` 为 `369ac41c44521a2db3107b40d9a4d6ba26884148aee1ecb91ac6870fec7314f0`。
- 审查期间检测到其他工作持续修改源码。本记录只证明上述快照中的观察结果，后续变化未经本轮验收。

## 实际完成的工作与结果

| 动作 | 实际结果 | 证据 |
|---|---|---|
| 阅读需求、测试计划和用例，审查测试断言与相关代码 | 识别旧自动选区路径与当前卡片路径、确认规则及套件映射的差异 | 下列 A01–A05 与 JSON 报告 |
| 在 `app/` 执行 `python3 scripts/run_qa.py full` | 资源准备、构建、Python、JavaScript 四步 PASS；193 项 Python、118 项 JS 通过 | `RESULT.md`、`summary.json`、`python.xml`、各步骤日志 |
| 保存源码快照与 SHA-256 清单 | 后续复现固定使用审查快照，不跟随当前工作区变化 | `audit-snapshot/`、`audit-manifest.json` |
| 执行 `capture_api.py`，用真实本地 API 处理合成输入、模拟服务响应 | 成功捕获响应、请求载荷、导入和进度结果；脚本禁止真实 TCP 连接 | `api-observations.json`、`audit-api.log` |
| 执行 `node --test audit-regressions.test.mjs`，将捕获的 API 合约输入卡片逻辑 | 8 项探针：2 通过、6 断言失败；命令退出码 1 属于本次发现证据 | `audit-regressions.log`、探针脚本 |
| 比较快照与工作区 | 检测到并行改动，未将旧结果延伸为当前版本验收 | `AUDIT_REPORT.json` 的 limitations 字段 |

6 个失败断言不等于 6 个独立缺陷：2 个断言对应 A01；另 4 个分别对应 A02–A05。A02 用于暴露前后端测试预期的冲突。2 个通过项为重复导入拒绝无效文件夹、300 页阅读进度计算。

自动基线记录环境为 macOS 26.7.1 / arm64、Python 3.9.6、Node v25.8.1。自动运行报告记载 `snapshot_consistent=true`、`source_unchanged_during_run=true`，只适用于该次自动运行区间。

## 问题台账

所有问题的完整编号均加前缀 `QA-20261117-001/`。以下“实际”描述发现快照，不宣称最新代码仍保持相同行为。

### A01｜P1｜截断译文被当作完整结果

- 类型与状态：实现缺陷；已用 API 响应与卡片逻辑联合复现；最新代码待复测。
- 预期：模型 `finish_reason=length` 应标为不完整，禁止作为完整摘录保存。
- 步骤与实际：普通选区走模型翻译，模拟返回截断内容；`/ai/run` 只返回 `content`，没有 `partial`；卡片逻辑据此得到 `partial=false`，`selectionNote` 允许生成笔记载荷。没有模拟实际点击浏览器保存。
- 原因：后端只在旧 `automatic_selection` 路径返回 `partial`，当前卡片不传该标志。
- 漏检：Python 截断测试只验证旧自动动作；JS 本机模型测试使用空模拟响应，未对接实际响应形状。
- 定位：审查快照 `backend/app.py:748`；`web/src/selectionTranslation.js` 的结果判定与 `selectionNote`。
- 后续：覆盖普通模型选区的 `stop/length` 响应、卡片状态和保存资格；修复后补联合回归。

### A02｜P1｜远程选区翻译的确认规则冲突

- 类型与状态：规格/前后端测试契约冲突；已用模拟传输复现 API 行为；最新代码待复测。
- 预期：选区设计第 4.3 节与前端测试要求远程翻译完整预览后点击 Send。
- 实际：后端测试 `test_explicit_selected_translation_runs_directly_without_send` 要求同类远程选区不带 Send 也成功；实际携带 `action=translate_selected` 的模拟调用返回 200，模拟传输执行一次。
- 边界：本次没有真实外发。审查期间另一工作正在加入前端 `require_approval` 标志，尚未执行全链复测，不能认定冲突已经解决。
- 定位：审查快照 `backend/app.py:837`；现有 `test_selection_actions.py` 与 `selection_translation.test.mjs` 的相反预期。
- 后续：先统一确认契约，再核对 UI、服务端拒绝分支和所有相关断言；无确认零传输，一次确认只执行当前 token 一次。

### A03｜P1｜模型选区翻译额外包含论文标题

- 类型与状态：请求内容与选区规格不一致；已捕获真实本地预览载荷；最新代码待复测。
- 预期：选区设计第 4.3 节要求不夹带论文标题或未选正文。
- 实际：普通模型选区进入 `ai_preview`，用户消息拼入 `文献：` 与论文标题；合成题名出现在预览 payload 中。
- 漏检：旧自动选区专用路径有不含标题断言，普通卡片的模型路径缺少对应核对。
- 定位：审查快照 `backend/app.py:675`。
- 后续：同一选区分别经过翻译 API、本机模型、远程模型，核对文本范围一致；保留必要翻译指令，不加入未选文献内容。

### A04｜P1｜新 PDF 导入允许无效文件夹

- 类型与状态：实现缺陷；已用临时库复现；最新代码待复测。
- 步骤：创建文件夹后删除，向该 ID 首次导入合成新 PDF；再向同一 ID 重复导入该 PDF。
- 预期：一致地拒绝无效目标，或明确让用户选择未分类，不能保存悬空归属。
- 实际：首次导入返回 200，`folder_ids` 只含不存在的 ID；重复导入反而返回 400。
- 影响：按文件夹树代码，此论文既无对应文件夹节点，也不进入未分类区；仍可在全部文献中找到，未发生 PDF 丢失。树的结论来自数据与代码核对，未做浏览器目视验收。
- 原因与漏检：仅重复分支校验文件夹，新 PDF 直接写入没有外键约束的旧 `papers.folder_id`；现有新增文件夹测试没有覆盖失效导入目标。
- 定位：审查快照 `backend/app.py:201`；`web/src/FolderTree.jsx`。
- 后续：首次/重复导入均覆盖有效、已删除和未知目标；失败后检查数据库及 PDF 文件无残留。

### A05｜P2｜模块套件遗漏对应测试

- 类型与状态：测试覆盖缺口；已核对套件映射；最新代码待复测。
- 实际：`library` 未收录 `test_readpaper_folders.py`、`library-list.test.mjs`；`reader` 未收录 `viewer-controller`、`reader-bridge`、`coordinate-adapter`、`text-layer-adapter` 测试。`full` 包含它们。
- 影响：单独运行模块套件成功，仍可能漏掉该模块的重要回归。
- 定位：审查快照 `scripts/run_qa.py:22` 起的 `SUITES`。
- 后续：更新模块归属，并在新增测试文件时核对套件清单；不能只补文档而不调整实际执行列表。

## 排除与更正

初读时曾怀疑长文进度公式在 100 页后计算错误，并提前在聊天中说明。随后使用 300 页、第 200 页、页内位置 0.5 的样例，实际返回 **66.5%**，符合预期，已在聊天中更正。该疑点不计入缺陷；保留为补充探针的一个通过对照项。

## 证据与复查

以下路径均相对于本记录。原始证据保存在本机忽略目录，不随 Git 保存；不存在时应记录证据缺失。

| 内容 | 路径 |
|---|---|
| 结构化审查报告 | [AUDIT_REPORT.json](../../archive/qa/runs/20261117-153709-866390-full/AUDIT_REPORT.json) |
| 自动检查结果 | [RESULT.md](../../archive/qa/runs/20261117-153709-866390-full/RESULT.md) |
| 自动运行身份与清单 | [summary.json](../../archive/qa/runs/20261117-153709-866390-full/summary.json)、[source-manifest.json](../../archive/qa/runs/20261117-153709-866390-full/source-manifest.json) |
| 补充审查快照身份 | [audit-manifest.json](../../archive/qa/runs/20261117-153709-866390-full/audit-manifest.json) |
| API 捕获脚本与结果 | [capture_api.py](../../archive/qa/runs/20261117-153709-866390-full/capture_api.py)、[api-observations.json](../../archive/qa/runs/20261117-153709-866390-full/api-observations.json) |
| 补充探针与结果 | [audit-regressions.test.mjs](../../archive/qa/runs/20261117-153709-866390-full/audit-regressions.test.mjs)、[audit-regressions.log](../../archive/qa/runs/20261117-153709-866390-full/audit-regressions.log) |

复查发现时的快照：先备份原始输出，避免下列命令覆盖旧捕获和日志；确认本机项目依赖仍在，再在证据目录执行：

```sh
cd /Users/boyden/Documents/PaperDesk/archive/qa/runs/20261117-153709-866390-full
PYTHONDONTWRITEBYTECODE=1 /Users/boyden/Documents/PaperDesk/app/.venv/bin/python capture_api.py
node --test audit-regressions.test.mjs
```

脚本使用 `audit-snapshot/` 而非最新业务源码；Node 探针重放捕获的 API 结果。重放成功复现历史失败不等于最新代码复测。最新代码应另建隔离快照与证据目录，并在下方追加复测记录。

## 本人修改、交付与交接

- 业务源码与原测试：本聊天未修改，未提交 Git、未发布。
- 本地证据：生成全量运行报告、补充快照、捕获脚本、探针、日志、JSON 报告和源码比较记录，保存在上述运行目录。
- 本次文档归档：新增本记录、[索引](README.md)、[模板](TEMPLATE.md)，在根 README 增加入口。
- 后续待办：统一 A02 规则；复测并修复 A01/A03/A04；补齐 A05 套件；再做真实浏览器的选区—翻译—保存及导入显示闭环。
- 关闭条件：对应修复有明确版本、针对性回归通过、必要的浏览器行为证据齐全。不能仅因自动 full 为 PASS 就关闭问题。

## 追加记录

- 2026-11-17：按用户要求建立本聊天维护的可检索工作档案，补录已完成审查、误判更正、证据及待办。本次只更新文档，未重新运行应用测试或改变上述发现状态。
- 2026-11-17 后续复测：见 [QA-20261117-003](2026-11-17-003-functional-correctness.md)。在新的独立快照执行 full，Python 212、JS 141 项通过。A01/A03 的普通模型选区完整性和精确范围通过真实本地 API 响应→JS 卡片助手的联合回归；A02 的远程翻译需 Send/单次 token 规则已有一致断言并通过；A04 的未知/已删除文件夹首次导入拒绝及无残留通过；A05 所指原遗漏已加入模块映射。以上属于自动与静态映射复测，不代替浏览器中的服务异常、确认、保存及全链验收。业务修复来自其他工程工作，未记为本聊天成果。
