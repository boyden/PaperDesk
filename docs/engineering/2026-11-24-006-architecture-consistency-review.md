# ENG-20261124-006：架构目录整体一致性复核

- 日期与时区：2026-11-24，America/New_York。
- 维护人／角色：架构师；源码与文档复核、自查，不承担独立 QA 或业务实现。
- 任务来源与目标：用户要求整体核对架构目录的主要功能覆盖、流程／图与源码一致性，直接清理过时和重复内容。
- 关联范围：[前轮覆盖补充](2026-11-24-005-feature-coverage-and-layout.md)、[架构入口](../architecture/README.md)。本记录只保留行动、结果与引用，机制正文统一归架构。
- 通信入口：[角色通信入口](../COMMUNICATION.md)；无新增跨角色消息或外发。
- 工作状态：复核、自查与文档整理完成；未修改业务代码、正式数据、部署或当前产品要求。
- 版本身份：混合工作区，未提交；开始复核时 309 个源文件与上一轮指纹一致，期间出现并行 ENG-007 改动。前快照、本人差异和检查证据保存于 [本机证据目录](../../archive/architecture/consistency-20261124/)。Git 集成由开发主责，未操作暂存区。

## 实际实施

| 本人动作 | 唯一正文／入口 | 结果范围 |
|---|---|---|
| 按运行边界、领域入口与主要页面反查功能覆盖 | [功能导航](../architecture/README.md#按功能看工作机制) | 文档与图 |
| 修正已确认的过时契约和图中的调用／状态边界，清理平行说明 | [系统与模块](../architecture/01-system-overview.md)、[协议](../architecture/05-protocol-and-git.md)及对应功能页 | 不改产品行为 |
| 保留原历史候选与证据，工程档案只链接当前正文 | [历史与证据边界](../architecture/README.md#版本与证据) | 不迁移原档案 |

## 验证与证据

| 实际检查与行动 | 结果及范围 | 原始证据 |
|---|---|---|
| 功能入口覆盖与正文补缺 | 9 个路由模块的 114 个 HTTP 入口按职责映射到 15 组功能；补 8 处独立机制，替换合并一份重复设置机制。入口映射不等于每个分支已实测 | [入口覆盖](../../archive/architecture/consistency-20261124/route-coverage.json)、[补充机制清单](../../archive/architecture/consistency-20261124/added-mechanisms.json) |
| 纠正契约和图 | 起初普通 ask／图表 Send 的区别，随后按并行 ENG-007 当前代码更新为统一 ask；API 调度器写缓存、字段 CAS 条件、阅读位置纯策略与 HTTP 用例、真实 job 状态及 MCP 在线会话顺序等已按源码修正 | [发现与整理](../../archive/architecture/consistency-20261124/findings.json)、[唯一架构正文](../architecture/README.md) |
| 合并与清理 | 合并两份运行状态表、两份设置保存机制，删重复恢复步骤与审查套话；旧结构计划改作历史依据，不抹去原证据 | [模块状态表](../architecture/02-module-boundaries.md#4-后台任务和缓存)、[设置](../architecture/03-features/03.15-settings.md)、[风险与历史依据](../architecture/04-review-and-roadmap.md) |
| 格式、引用与图片 | 24 页固定信息头、75 个六段式机制、架构引用／图片及固定元数据规则检查通过；原 archive 目标全部保留。全仓仍有原有 34 条旧源码／本机证据失效引用，本轮未新增 | [检查脚本](../../archive/architecture/consistency-20261124/check_docs.py)、[结果](../../archive/architecture/consistency-20261124/documentation-checks.json)、[原有缺口](../../archive/architecture/consistency-20261124/preexisting-link-gaps.json) |
| 图校验 | 76 个 Mermaid 块解析通过；6 张 SVG XML 和本轮前字节一致。替换／合并了原 8 个不准确或重复图块，不强行保留旧图 | [Mermaid 结果](../../archive/architecture/consistency-20261124/mermaid-checks.json) |
| 完整源码清单校验 | 11 个领域错误类与 7 个领域公开模块清单吻合；164 个明确 Python 符号指针均存在 | [AST 检查脚本](../../archive/architecture/consistency-20261124/check_contracts.py)、[结果](../../archive/architecture/consistency-20261124/contract-checks.json) |
| 本人差异与源码指纹 | 本人前快照与完成态差异保留；本人未改业务源／配置；并行 ENG-007 的 11 个 AI 文件另记指纹与观察快照，不计入本人成果；差异空白检查通过 | [前指纹](../../archive/architecture/consistency-20261124/source-before.json)、[后指纹](../../archive/architecture/consistency-20261124/source-after.json)、[本人差异](../../archive/architecture/consistency-20261124/task.diff)、[空白检查](../../archive/architecture/consistency-20261124/diff-check.json) |

实际执行：Python 运行上述两个检查脚本；node /tmp/paperdesk-mermaid-check/consistency.mjs；本人涉及文件的 git diff --check，并对未跟踪文档用前快照做 --no-index --check。未运行产品回归、构建、真实模型／API、浏览器呈现或独立 QA；语法和源码对照不是产品质量验收。

纠错：本轮中途基于不完整文件片段将 UpstreamTimeout 误判为不存在；完整 AST 校验发现该类确在源码末尾，已恢复原 11 类说明，本次不把该错误判断计入成果。

## 数据、备份与恢复

正式资料无操作，无外发。before/ 保存本轮前文档与图资源；恢复仅按本人差异，不覆盖共享工作区其他聊天的后续改动。

## 限制与下一步

源码、已部署构建与产品计划分别核对。并行变化范围见 [记录](../../archive/architecture/consistency-20261124/parallel-change-scope.json)；共享工程索引只认领 ENG-006 行，ENG-007 及 PM／通信记录变化不属于本人。ENG-007 在本轮复核期间开始实施 AI 一次发送，相关源码和文档已重新核对，但该工程仍在进行，不据此宣布已部署或全量通过；本轮不接管其实施和交接。业务限制与待测风险留在其唯一机制页及原验收记录。

## 协作与交接

用户直接授权的轻量文档复核，无新 HOF/MSG；未发送通知，不声明其他角色接收或独立验收。
