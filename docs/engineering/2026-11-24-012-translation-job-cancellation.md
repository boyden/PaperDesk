# ENG-20261124-012：逐页翻译取消竞态

- 日期与时区：2026-11-24，America/New_York。
- 角色：本聊天 Codex 兼任开发，翻译子代理实施，根代理集成；自测不作为独立 QA。
- 来源：用户“基于意见开发”，随后架构师发来 MSG-20261124-ARC-001 / HOF-20261124-004 r1；接受 AP-02，按 [唯一计划](2026-11-24-008-architecture-optimization-plan.md) 实施，不复制路线图。
- 固定入口：`docs/COMMUNICATION.md`；记录路径为 `docs/engineering/2026-11-24-012-translation-job-cancellation.md`。
- 状态：已实现并定向自测通过，待根代理集成／独立 QA；前序 ENG-007 已冻结并全量自测通过，后续变更另核对候选。

## 实际实施

| 本人改动 | 文件／行为 |
|---|---|
| worker 结果统一结算 | `translation/jobs.py` 新增 `_settle_unit`，成功／异常均锁内重读任务及单元状态；仅 running/pausing 可结算，取消、删除或已停止任务的迟到结果丢弃 |
| 一致的事务边界 | 译文写入、单元完成、批次计数与 job 状态在同一事务；pausing 当前单元成功后变 paused，最后一单元成功可 completed，真实异常仍 error 供显式重试 |
| 取消及时收束显示 | cancel 同事务将 running 单元改回 pending；已完成单元／译文／批次计数保留，cancelled 不会被迟到异常覆盖为可 resume 的 error |
| 异常兜底和线程登记 | `_worker_failure` 也只结算仍 active 的任务，保留取消终态；finally 仅清理本 worker 的登记，不影响其他任务或实例 |
| 确定性交错回归 | `test_translation_jobs.py` 增加 Event 控制的取消迟到成功／失败、暂停成功／失败及最后单元、删论文迟到成功／失败；另注入批次更新异常以验证结算原子性 |

不更改网络传输，不宣称取消即关闭模型连接。本项只修改上述两份源文件和本记录；其他共享文件差异不计为本人成果。

## 验证与证据

原始日志、快照、差异及源码身份在 `archive/engineering/ENG-20261124-012/`；临时 SQLite、合成论文及注入 translator，未联网。

- `app/.venv/bin/python -m pytest app/tests/backend/test_translation_jobs.py -q`：24 PASS，包含 8 个新参数场景；日志 `translation-jobs.log`。
- 追加结算原子性测试后的首次联合回归因 AP-03 并行修改 `test_core_api.py` 第55行语法错误而 collection ERROR；未进入测试，不当作本项失败或 PASS。保留 `targeted-regression.log`，已通知根代理并等共享 fixture 收尾后重跑。
- 两份本人源文件 AST 解析及限定范围 `git diff --check` PASS；指纹与差异见 `source-identity.json`、`scope.diff`。最终本项指纹已更新；这是共享混合工作区的限定范围身份，不冒称冻结全库候选。
- AP-03 共享 fixture 语法修正后重跑：`app/.venv/bin/python -m pytest app/tests/backend/test_translation_jobs.py app/tests/backend/test_architecture_sql.py app/tests/backend/test_instance_isolation.py -q`，**37 PASS**（逐页任务 25 项、架构约束及实例隔离联合回归），日志 `targeted-regression-recheck.log`；5 个既有 PyMuPDF SWIG 弃用警告。第25项新增故障注入确认译文／unit 完成／批次计数一并回滚，job 进入可显式重试的 error 且无 running 单元。
- 浏览器、真实 Ollama、独立 QA：NOT_RUN。

## 数据、备份与恢复

不操作正式库，不部署，不进行 Git 提交／推送；本项不改 schema，不改既有用户资料。回退仅还原本项两份源码差异；测试资料位于临时目录，原始日志保留。

## 限制与下一步

本项模拟任务、架构边界及两实例隔离自测通过；整批固定候选由根代理后续核对。供架构复核及独立 QA；P2/P3 的图表去重、附件幂等、性能测量与职责整理按原依赖后续处理，不混入本项。

## 协作与交接

回复 MSG-20261124-ARC-001，本地接收 HOF-20261124-004 r1 的 AP-02；通信详见角色通信入口。本地记录不冒称消息已发送。

## 交付结果

回复 MSG-20261124-ENG-004：本项仅修改 `app/backend/translation/jobs.py`、`app/tests/backend/test_translation_jobs.py` 与本记录；37项定向联合回归通过。取消不会终止底层 HTTP 连接，但迟到成功／异常均不会改变 cancelled、写入新译文或遗留 running 单元。没有 Git／部署／正式数据操作。

## 根代理最终集成核对（2026-11-24）

MSG-20261124-ENG-007：与 ENG-007／011／014 同一冻结候选，完整runner `20261124-034148-456946-full` PASS（1363 Python／1 SKIP、1011 JS、32 MCP、构建与4 import契约），881文件指纹与浏览器候选一致，见 [ENG-011](2026-11-24-011-restore-transaction-receipt.md#验证与证据)。这不覆盖独立QA或真实服务。

## 最终候选补核（2026-11-24）

最后增加恢复点缺失／空文件防护：只读打开恢复点，校验核心表和完整性，拒绝将空库覆盖现有资料。定向37 PASS，日志 `archive/engineering/ENG-20261124-011/restore-point-hardening.log`。

最终完整报告改以 `archive/qa/runs/20261124-035131-499778-full/RESULT.md` 为准：**1365 Python PASS／1 SKIP、1011 JS PASS、32 MCP PASS、构建与4 import契约PASS**，881源文件快照一致且运行期间未变化。结束后仅更正restore模块说明文字，去除“settings不写表”的旧说法；去模块docstring后的AST逐字相同。当前／受测manifest及该校验在ENG-011的 `final-verification.json`、`source-manifest-final.json`／`source-manifest-tested.json`。

浏览器证据绑定此前完整集成候选；与最终候选仅恢复模块及其故障测试两文件不同，所测前端和其他后端文件逐项相同。新变化只由最终自动故障注入验证，恢复GUI完整闭环仍未验；不把旧浏览器证据改称新恢复功能验收。当前仍未部署8421、未操作正式库或上传Git，独立QA待做。
