# ENG-20261117-005：整体架构文档与复核

- 日期与时区：2026-11-17，America/New_York。
- 维护人／角色：本聊天的 Codex 架构审查助手；与其他开发、产品和独立 QA 聊天区分。
- 来源与目标：用户先要求审查架构问题和简化空间，再要求“我们的整体架构，你在一个 folder 里面写清楚”。
- 范围：整体运行方式、技术栈、模块边界、数据模型、关键流程、架构评估和渐进优化建议；本轮不实施业务重构。
- 关联：`PD-RDR-004/007/010`、`PD-AI-006/009`、`PD-NET-001/002/005`、`PD-DAT-001—010`、`PD-QLT-001/005`；独立观察链接 `QA-20261117-001/002`，不替它们关闭问题。
- 版本身份：混合工作区；本轮源码快照时间 `2026-11-17T16:02:32-05:00`，HEAD 为 `fc18a35682945f8c3258b34066701535aa8bd1e9`，117 个文件复制结束时指纹与工作区一致。HEAD 本身不能重建该快照。
- 状态：架构文档和本轮限定范围复核完成；建议方案尚未实施。

## 实际实施

| 本人改动与原因 | 文件或入口 | 行为／数据影响 |
|---|---|---|
| 集中架构导航、证据与维护约定 | [architecture/README.md](../architecture/README.md) | 区分源码现状、需求、功能状态和建议 |
| 说明部署、技术栈、启动构建与外部边界 | [01-system-overview.md](../architecture/01-system-overview.md) | 文档说明，无业务改动 |
| 梳理前后端、PDF 阅读器、缓存与任务职责 | [02-module-boundaries.md](../architecture/02-module-boundaries.md) | 保留既有阅读器分层，指出隐式依赖 |
| 说明表、文件、坐标及八类主要流程 | [03-data-and-flows.md](../architecture/03-data-and-flows.md) | 明确真实恢复行为和原 PRD 目标差距 |
| 给出问题编号、目标结构、阶段与判据 | [04-review-and-roadmap.md](../architecture/04-review-and-roadmap.md) | 更正历史观察，不把并行修复记为本人实施 |
| 增加项目入口和工程工作记录 | [根 README](../../README.md)、[工程索引](README.md)、本记录 | 仅添加本人的导航／记录，不认领共享文件其他差异 |
| 保存源码快照、隔离探针和结构观察 | [本机归档](../../archive/architecture/20261117-160232/) | 合成 PDF、独立库和模拟传输；未接触正式资料 |

## 验证与证据

原始输出保留于 `archive/architecture/20261117-160232/`，不随 Git 分发。

| 操作 | 环境与实际结果 | 原始证据 |
|---|---|---|
| 复制源码、配置、测试和依据文件并计算 SHA-256 | 117 个文件；结束时与工作区一致，不是正式数据备份 | [identity.json](../../archive/architecture/20261117-160232/identity.json)、[source-manifest.json](../../archive/architecture/20261117-160232/source-manifest.json)、[source/](../../archive/architecture/20261117-160232/source/) |
| `PYTHONDONTWRITEBYTECODE=1 app/.venv/bin/python archive/architecture/20261117-160232/probe.py` | 合成 PDF 与独立数据目录；真实网络禁用；退出码 0 | [probe.py](../../archive/architecture/20261117-160232/probe.py)、[observations.json](../../archive/architecture/20261117-160232/probe-output/observations.json) |
| 未知文件夹首次导入 | 返回 400；正常导入后的文件夹归属为空 | 同上 |
| 远程选区旧 direct action | 返回 403；模拟传输 0 次 | 同上 |
| 模拟模型 `finish_reason=length`，对接真实前端纯逻辑 | 后端含完整性字段；前端 `partial=true`，拒绝作为完整笔记保存 | 同上；[translation-probe.mjs](../../archive/architecture/20261117-160232/probe-output/translation-probe.mjs) |
| 备份、删除合成论文、恢复 | 笔记恢复，撤销计数 1→0；与 PRD 排除历史相符 | 同上 |
| 在独立库提取 SQLite schema | 记录业务表与索引，不读取正式库 | [schema.json](../../archive/architecture/20261117-160232/probe-output/schema.json) |
| Markdown 链接、围栏、源码符号、PD 编号及空白检查 | 结果以归档验证 JSON 为准 | [documentation-check.json](../../archive/architecture/20261117-160232/documentation-check.json) |

这次不是 full QA 或发布验收；未执行完整应用测试、生产构建、浏览器、真实模型/接口或正式库性能测量。Mermaid 按文本审查，未运行图形渲染器。

文档核验结果：6 份新增文档、76 个本地链接、5 个 Mermaid 代码块检查通过；代码围栏成对，所检查源码符号和完整 PD 编号存在；限定文档范围的 `git diff --check` 通过。核验期间检测到业务源码及 PRD 等并行变化，具体文件见验证 JSON；本轮架构描述固定在 16:02:32 快照，没有将其外推为最新工作区全部现状。根 README 的变化包含本轮新增导航，其余文件变化不归属于本轮。

## 历史判断的更正

前一轮架构回复中的免 Send、模型截断和首次导入未知文件夹，在本轮新快照探针里已经改变；相应业务修复来自并行工作，本人仅复核。列表读取全文的问题也已有源码调整，性能收益未由本人测量。

前一轮将恢复后的撤销记录归零列为问题；本轮阅读最新 `PD-DAT-001` 后纠正：60 步历史明确不属于可恢复内容，归零本身不是缺陷。数据库快照仍物理包含 `note_history`，排除声明与实际包的差异另记为需要收敛的备份边界。

## 数据、备份与恢复

正式文献库、设置、PDF 和服务进程：不涉及。所有业务探针使用合成资料和独立目录，网络传输完全模拟。没有真实外发、发布或 Git 提交，也未更新个人 MEMORY.md。

本次源码快照只是架构证据，不是个人数据恢复点。需撤回文档时，仅撤回本次新增 `docs/architecture/`、本记录及两处索引新增行，保护共享文件中其他人的修改；不需要数据库恢复。

## 限制与下一步

架构事实以快照为准，工作区仍可能并行变化；复用前先比较源码指纹。归档不随 Git 保存，缺失时应明确证据缺失。后续重构按架构页 A—D 阶段拆分，每项另建工程工作编号，需求和功能验收仍回原 PRD 与状态总表。

## 追加记录

- 2026-11-17：建立五份架构文档与导航，完成限定范围的隔离复核和历史判断更正。文档验证结果另存原始归档。

## 编号与路径更正（2026-11-17）

并行建档曾与“产品需求可行性评估与直接实施”共用 `ENG-20261117-003`。本架构记录统一为 `ENG-20261117-005`，文件名为 `2026-11-17-005-architecture-documentation.md`；现行引用已更新，旧入口已删除，既有证据目录不移动。原维护人、实际工作、历史检查与未完成项均保持原归属；更正编号不新增业务交付。
