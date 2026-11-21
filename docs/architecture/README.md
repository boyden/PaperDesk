# PaperDesk 架构文档

维护日期：2026-11-17，America/New_York。维护角色：本聊天的架构审查助手。

PaperDesk 是单用户、本机运行的论文阅读与笔记应用：浏览器中的 React 和 PDF.js 负责交互与阅读，FastAPI 提供本机 API，SQLite 和 PDF 文件保存个人资料；Ollama 和远程服务是可选的辅助能力。

本目录说明系统如何组成、数据如何流动、哪些复杂度值得收敛。2026-11-17 已按当前工作区源码更新 PM-014/r6、PM-015/r2、PM-016/r3 涉及的请求、编辑和阅读位置边界；其余系统观察沿用下方 16:02:32 快照。新增实现说明属于源码核对，未做浏览器验收；唯一例外是第 06 页的 PDF 打开性能隔离实测（架构师自测，非独立 QA）。建议结构不代表已经重构。

## 阅读顺序

| 文档 | 内容 | 适合谁看 |
|---|---|---|
| [01 · 整体架构](01-system-overview.md) | 系统图、运行进程、技术栈、启动构建、部署边界 | 先了解项目全貌 |
| [02 · 模块职责](02-module-boundaries.md) | 前后端模块、阅读器分层、依赖与状态归属 | 开发与交接 |
| [03 · 数据模型与关键流程](03-data-and-flows.md) | 数据表、文件、坐标、阅读、标注、翻译、迁移和恢复 | 修改业务与排查数据问题 |
| [04 · 评估与优化路线](04-review-and-roadmap.md) | 保留的设计、当前架构问题、历史发现纠正、目标结构与实施顺序 | 决策与排期 |
| [05 · 当前协议统一与 Git 分工](05-protocol-and-git.md) | 单一当前协议原则、本轮旧入口清理、数据升级退出方式及架构师职责 | 架构与工程治理 |
| [06 · PDF 打开性能](06-pdf-opening-performance.md) | 2026-11-18 浏览器实测、阅读关键路径、分析任务移出 API 进程与持久缓存的决定 | 性能改造的开发与验收 |
| [07 · ADR：后端架构风格](07-backend-architecture-style.md) | 模块化单体、DDD 限界上下文、端口与适配器、函数式核心的决定，依赖规则、import-linter 检查与新功能清单 | 新增或修改后端功能前必读 |
| [08 · ADR：`app/` 目录组织](08-app-layout.md) | 前端按功能分组与依赖方向、测试与脚本的组织、同名目录说明及对应检查 | 新增前端文件、测试或脚本前必读 |

快速结论：保留现有技术栈与本机单体运行方式；优先统一请求契约、数据写入和备份恢复边界，再整理入口文件、阅读器状态与分析任务调度。PDF 打开性能已有 2026-11-18 的隔离实测：慢的原因是全篇分析与阅读请求共用 API 进程，决定见第 06 页（尚未实施）。

各页直接维护当前说明；第 04 页明确标注的历史探针结果保留原验证时间，第 05 页维护单一当前协议。架构师负责技术规则与审查，开发同步实现事实；Git 集成职责见 [角色通信入口](../COMMUNICATION.md#git-维护分工)。

当前文件结构整理的开发实施计划统一见[优化路线第 6 节](04-review-and-roadmap.md#file-structure-plan)，通知与接收查 [ENG-018 / HOF-012](../engineering/2026-11-17-018-file-structure-plan.md#hof-20261117-012-r1)；计划不代表已实施。

## 文档边界

- 当前文档之间的角色关联、孤立情况与持续变化，可用[文档协作网络](../../tools/docgraph/README.md)查看；图中引用不代表交接已接收。
- 产品目标和交互规则唯一维护在 [PRODUCT_PROMPT.md](../PRODUCT_PROMPT.md#authority)，这里引用 PD 编号，不另定义需求。
- 功能完成范围唯一维护在 [FEATURE_STATUS.md](../FEATURE_STATUS.md)，本目录的源码观察不代表功能已经验收。
- 操作方法见 [USAGE.md](../USAGE.md)，测试运行方法见 [TEST_PLAN.md](../TEST_PLAN.md)。
- 本轮文档及复核工作见 [ENG-20261117-005](../engineering/2026-11-17-005-architecture-documentation.md)。独立 QA 的结论保留原归属。
- 当前请求/卡片、同对象编辑和阅读时钟实现分别见 [ENG-015](../engineering/2026-11-17-015-dictionary-interactions.md)、[ENG-016](../engineering/2026-11-17-016-product-structure.md)、[ENG-017](../engineering/2026-11-17-017-opening-position.md)；固定候选及实际验证范围以工程记录为准。
- 本目录记录架构事实与建议；个人数据、密钥、论文正文和运行日志不进入这些文档。

## 版本与证据

早期快照在混合工作区读取；当时 HEAD 为 `fc18a35682945f8c3258b34066701535aa8bd1e9`，**该提交号不足以重建工作区，也不包含本次更新的全部源码**。

- [版本身份](../../archive/architecture/20261117-160232/identity.json)：时间、HEAD、快照一致性。
- [源码指纹](../../archive/architecture/20261117-160232/source-manifest.json) 与 [源码快照](../../archive/architecture/20261117-160232/source/)：包含 117 个源码、配置和依据文件。
- [隔离探针结果](../../archive/architecture/20261117-160232/probe-output/observations.json) 与 [探针脚本](../../archive/architecture/20261117-160232/probe.py)：合成 PDF、独立库、模拟传输，禁止真实网络。
- [隔离初始化生成的数据库结构](../../archive/architecture/20261117-160232/probe-output/schema.json)：未读取正式数据库。

`archive/` 是本机忽略目录，不随 Git 分发。换机器时这些证据可能不存在；届时只能依据文档了解观察结果，重新验证需重新取得源码和依赖。

早期文档核验已检测到后续并行源码和 PRD 变化，见 [documentation-check.json](../../archive/architecture/20261117-160232/documentation-check.json)。本次更新直接核对链接的当前源码，未重跑早期隔离探针；源码说明、历史自动验证和真实浏览器验收分别记账。

## 更新约定

修改模块职责、持久数据格式、坐标约定、外部请求边界或任务生命周期时，同步修改对应架构页，并注明依据和验证范围。历史发现的纠正留在评估页；需求变更修改原 PD 条目，功能验收更新状态总表，原始输出继续存入 `archive/`。
