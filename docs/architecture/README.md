# PaperDesk 架构文档

核对日期：2026-11-23（America/New_York）。维护角色：架构师。依据为本次工作区源码；精确 HEAD、源码指纹、文档整理前副本和检查结果见 [本轮记录](../engineering/2026-11-23-011-architecture-doc-refresh.md)。源码核对与文档检查不等于浏览器性能或独立 QA 验收。

PaperDesk 是本地优先的模块化单体：React/PDF.js 网页、MCP stdio 客户端和浏览器扩展通过同一个本机 FastAPI 服务访问业务；主库 SQLite 和 PDF 保存原始资料，独立分析进程与可重建缓存承载图表/引文分析。AI、翻译与元数据服务是各自受控的外部边界。

## 按问题查阅

| 需要回答的问题 | 唯一说明位置 |
|---|---|
| 有哪些进程、入口、部署及信任边界？ | [01 · 整体架构](01-system-overview.md) |
| 文件放哪里、模块负责什么、状态归谁？ | [02 · 模块职责](02-module-boundaries.md) |
| 数据如何保存、跨模块流动、失败如何恢复？ | [03 · 数据模型与关键流程](03-data-and-flows.md) |
| 当前还有哪些结构风险值得处理？ | [04 · 评估与优化路线](04-review-and-roadmap.md) |
| 当前协议和旧资料转换遵循什么原则？ | [05 · 当前协议统一与 Git 分工](05-protocol-and-git.md) |
| 为什么分析要移出阅读路径，如何重测？ | [06 · PDF 打开性能](06-pdf-opening-performance.md) |
| 后端边界、写入所有权和检查规则是什么？ | [07 · ADR：后端架构风格](07-backend-architecture-style.md) |
| 前端、测试、脚本与客户端目录怎样组织？ | [08 · ADR：app 目录组织](08-app-layout.md) |

新增/修改后端先看 07，前端或工具先看 08，再查 02/03 中对应领域。AI 生命周期见 [03 §7](03-data-and-flows.md#7-在线翻译查词与-ai)，集成入口见 [01 §5](01-system-overview.md#5-本机与外部边界)，恢复见 [03 §10](03-data-and-flows.md#10-导出备份与合并恢复)。文档关系可用[本机文档网络](../../tools/docgraph/README.md)查看。

## 文档边界

- 架构页维护当前系统解释和技术取舍；实现状态及产品验收以[功能状态总表](../FEATURE_STATUS.md)和对应工程/QA 原记录为准。
- 用户行为与目标唯一见[产品需求](../PRODUCT_PROMPT.md#authority)；操作步骤见[用户手册](../USAGE.md)；角色、Git 主责和交接见[角色通信入口](../COMMUNICATION.md)。
- 07/08 保存决定、原因、约束及后果；工程记录保存分阶段实施、交接、提交和复测。04 不再复制执行计划，也不因旧任务标题推断当前缺陷。
- 修改进程、权限、数据、事务、缓存或跨领域接口时，同批更新相应架构段落和约束检查。日期对应本次核对范围，不能把未测部分推成全量验收。

## 版本与证据

当前是混合工作区，HEAD 不能代表全部未提交文档。各轮测量只适用于当时实际候选；不得用历史测试数或耗时代替今天的结果。

必要历史依据：

- [2026-11-17 版本身份](../../archive/architecture/20261117-160232/identity.json)、[源码指纹](../../archive/architecture/20261117-160232/source-manifest.json)、[源码快照](../../archive/architecture/20261117-160232/source/)、[隔离探针脚本](../../archive/architecture/20261117-160232/probe.py)及[结果](../../archive/architecture/20261117-160232/probe-output/observations.json)、[schema](../../archive/architecture/20261117-160232/probe-output/schema.json)、[当次文档核验](../../archive/architecture/20261117-160232/documentation-check.json)。
- [2026-11-18 PDF 打开计时与脚本](../../archive/architecture/pdf-open-timing-20261118/)，解释见 06。
- 后端重构：[ADR-07 实施](../engineering/2026-11-20-016-adr07-implementation.md)及[架构复核关闭](../engineering/2026-11-20-015-notes-domain-handoff.md#hof-20261120-005-closure)；前端/工具重组：[实施记录](../engineering/2026-11-20-020-app-layout.md)及[复核关闭](../engineering/2026-11-20-019-app-layout-handoff.md#hof-20261120-012-closure)。

archive 是本机忽略目录，换机器可能缺失；只保存指纹无法重建源码。历史快照和证据不作为第二套当前实现。
