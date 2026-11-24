# ENG-20261124-011：恢复提交凭据与中断恢复

- 日期与时区：2026-11-24，America/New_York。
- 角色：本聊天 Codex 兼任开发，根代理实施，根代理集成；自测不作为独立 QA。
- 来源：用户“基于意见开发”，随后架构师发来 MSG-20261124-ARC-001 / HOF-20261124-004 r1；接受 AP-01，按 [唯一计划](2026-11-24-008-architecture-optimization-plan.md) 实施，不复制路线图。
- 固定入口：`docs/COMMUNICATION.md`；记录路径为 `docs/engineering/2026-11-24-011-restore-transaction-receipt.md`。
- 状态：已实现并完成开发自测，待架构复核／独立 QA；前序 ENG-007 已冻结并全量自测通过，后续变更另核对候选。

## 实际实施

| 本人改动 | 文件及原因 |
|---|---|
| 提交判定收为唯一凭据 | `settings/restore.py` 的 apply 与领域合并同事务 INSERT `restore_operations`，journal 绑定 operation_id；恢复只查该凭据，不再读新增 paper/note 或空 marks 猜测。`storage/schema.py` 只增加此表，所有者为 settings，架构表及SQL检查同步 |
| 文件阶段与补偿顺序 | journal JSON 与暂存文件 fsync；先保存 rollback 意图、回到恢复点，再清理本次已移动文件；回滚失败保留已放文件、剩余暂存、ZIP、恢复点和日志，重启可重试。成功报告以操作身份幂等，清理日志先于删除凭据 |
| 阻止晚到写入覆盖 | 未结算 apply 拒绝第二次恢复；当前进程发生未结算普通异常时，`AppContext.connect` 阻止后续库访问。启动 recover 未能结算时不开放服务，避免重启恢复点覆盖失败之后新增的资料 |
| 一次性旧日志处理 | 无有效凭据／格式的旧 apply.json 整目录移动至 `restore-quarantine/`，保存原文、ZIP、暂存和诊断；不执行旧存在性规则，不猜测提交、不丢原资料。隔离记录不参与在线双读协议 |
| 运行错误与说明 | 英文错误映射及架构恢复机制更新，未写入其他领域业务表；恢复仍委托各领域 merge_backup_rows |

仅认领以上本人差异；AP-02／03分别见ENG-012／013，AI见ENG-007，界面加载见ENG-014；共享工作区其他聊天内容不计为本人成果。

## 验证与证据

原始证据在 `archive/engineering/ENG-20261124-011/`。本人最终定向命令 `PYTHONDONTWRITEBYTECODE=1 app/.venv/bin/python -m pytest app/tests/backend/test_restore_preview_apply.py app/tests/backend/test_architecture_sql.py app/tests/backend/test_instance_isolation.py -q`：**35 PASS**，日志 `targeted-final.log`。覆盖新论文、无新论文的空合并／文件夹／笔记／附件／译文、提交回执丢失、放置／报告／清理中断、回退失败与回退后中断、重复恢复、未知旧日志保全、实例隔离。原 `first-targeted.log` 的2个旧断言失败保留：旧日志应隔离而非删除、settings现在仅可写自己的凭据表，已按新架构改成明确断言。

整批固定候选执行 `app/.venv/bin/python app/scripts/qa/run_qa.py full`，报告 [20261124-034148-456946-full](../../archive/qa/runs/20261124-034148-456946-full/RESULT.md)：**PASS**，构建、1363 Python／1 SKIP、1011 JS、32 MCP、4 import 契约全部通过；881源文件快照一致，执行中未变化。需临时loopback监听的MCP在允许本机监听的环境运行，网络guard阻断真实提供方。

最终源码与另建浏览器候选逐文件一致，`integrated-verification.json`／`source-manifest-final.json` 保存核对；`source-identity.json` 标明混合工作区HEAD及本项6文件hash。`app-integrated.patch` 仅供本批跨项审查，不能将其余工作认领为本项或整体反向覆盖。原始日志没有改写成独立QA。

浏览器由根代理开发自测，证据在 ENG-014/browser：合成库与模拟模型、端口18436，验证文献库及笔记故障／重试、快捷条件保存、图窗提问草稿0调用与发送后1次图像请求；没有恢复GUI上传／应用／回退全闭环。所有临时服务和标签已关闭。

## 数据、备份与恢复

本轮仅隔离库；没有执行正式库 schema 升级、部署、真实服务或Git提交／推送。新增表是 additive，不改现有论文／笔记行，旧备份的领域合并不导入操作凭据。

正式升级前必须先停服并保存实际数据目录完整冷备份（数据库、PDF、replaced-pdfs、恢复暂存与恢复点）；新代码启动才建表及一次性隔离旧日志。本轮未生成正式备份，不把 Git 当成资料备份。

恢复方法：普通磁盘／权限问题排除后，用当前候选重新启动服务，initialize→recover 根据同事务凭据继续放置或补偿，35项隔离检查覆盖该路径。无法判定的旧日志只保留并报告，人工核对 `restore-quarantine/<preview id>/` 与其原恢复点，再决定恢复；不能自动批量丢掉。若要回退代码，先在当前协议下结算所有 pending journal，停服后还原完整冷备份；不得让旧代码处理新 journal 或只还原 SQLite 却丢下相关PDF。恢复点补偿会恢复操作前全库，所以未结算期间阻止新库写入。

## 限制与下一步

真实操作系统断电／磁盘故障和大库性能未实测；故障由隔离注入模拟。未做恢复GUI完整闭环、真实提供方或独立QA。本项已自测，供架构复核及独立 QA；P2/P3 的图表去重、附件幂等、性能测量与职责整理按原依赖后续处理，不混入本项。

## 协作与交接

回复 MSG-20261124-ARC-001，本地接收 HOF-20261124-004 r1 的 AP-01；通信详见角色通信入口。本地记录不冒称消息已发送。

## 最终交付

MSG-20261124-ENG-007：P1三项集成候选与ENG-007/014一起全量自测通过；未部署，待架构复核与独立QA。HOF-20261124-004整体仍保留后续AP-04～07，不把本项PASS当全部计划完成。

## 给产品经理与架构师的后续边界

AP-04／05技术上可实现，按原计划另分批：图表去重先冻结200篇语料，证明语义结果等价后再统一识别规则；附件幂等先复现“服务已提交但响应丢失”，再同步creation token、schema、网页及删除后重放规则。AP-06应先测量锁持有时间，再决定是否改备份；AP-07依赖行为稳定后做职责抽取。这些项本轮未实施、未验收，不把需要单独证据当作不可实现，也不为其新增兼容入口。当前提交的是原计划要求的P1可复核候选。

整体功能树仍有627叶待分项核对，不能因全套自动测试通过而批量放行；本轮更新26个有实际代码／检查依据的叶项。UI的其他慢返回、窄屏／英文和完整输入矩阵仍保留未验，搜索确认与历史直接保存／导出尚属PM待取舍，不据此改变正式规则。

## 最终候选补核（2026-11-24）

最后增加恢复点缺失／空文件防护：只读打开恢复点，校验核心表和完整性，拒绝将空库覆盖现有资料。定向37 PASS，日志 `archive/engineering/ENG-20261124-011/restore-point-hardening.log`。

最终完整报告改以 `archive/qa/runs/20261124-035131-499778-full/RESULT.md` 为准：**1365 Python PASS／1 SKIP、1011 JS PASS、32 MCP PASS、构建与4 import契约PASS**，881源文件快照一致且运行期间未变化。结束后仅更正restore模块说明文字，去除“settings不写表”的旧说法；去模块docstring后的AST逐字相同。当前／受测manifest及该校验在ENG-011的 `final-verification.json`、`source-manifest-final.json`／`source-manifest-tested.json`。

浏览器证据绑定此前完整集成候选；与最终候选仅恢复模块及其故障测试两文件不同，所测前端和其他后端文件逐项相同。新变化只由最终自动故障注入验证，恢复GUI完整闭环仍未验；不把旧浏览器证据改称新恢复功能验收。当前仍未部署8421、未操作正式库或上传Git，独立QA待做。
