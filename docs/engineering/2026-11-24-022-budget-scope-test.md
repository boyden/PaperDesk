# ENG-20261124-022：预算缩小范围测试的跳过排查

- 日期与时区：2026-11-24，America/New_York。
- 维护人／角色：本聊天架构师兼任开发；验证为开发自测。
- 来源：用户要求查明ENG-021完整回归中的1项跳过，能运行则补跑；仓库继续私有。
- 范围：test_cloud_services_and_direct_ask.py的超预算与缩小页码范围场景；关联PD-AI-001、PD-NET-001及ENG-20261124-021。
- 通信入口：固定docs/COMMUNICATION.md；已查队列和工程索引，按用户直接授权轻量流程，不外发。
- 状态：已修复测试前提并完成开发自测；完整后端无跳过。混合工作区，不认领其他聊天改动；未操作暂存区、提交／推送、部署或公开，仓库可见性未改。
- 基线及备份：archive/engineering/ENG-20261124-022/baseline.json、before/。

## 根因与实际实施

唯一运行期skip位于test_an_over_budget_question_has_no_token_and_a_narrowed_scope_runs。单独带-rs复现：当缩小到第1页仍无token时，测试调用pytest.skip，原因文本为synthetic page still too large for the tiny window。其context_window=8400，当前90%预算只有7560，低于8192回答预留，任何页数都装不下。不是缺依赖或操作系统不支持。

实际只修改这一份测试文件：

- 将模拟模型窗口从8400调整为9400。离线探针使用同一合成PDF、临时资料库和真实预算函数，确认9400的90%为8460；全文估算输入310＋回答8192＝8502，仍超限；第1页估算输入183＋回答8192＝8375，可容纳。探针和结果在probe_budget.py、budget-probe.json。
- 移除“缩小后仍超限就skip”的分支，明确要求预览200、获得token、budget.fits=True和仅选择第1页；以后前提不再成立时会明确失败。
- 原有全文无token／超限、章节列表与缩小范围提示断言全部保留。另以模拟模型响应实际执行ask，验证恰好1次传输、负载等于预览快照、包含第1页且不含第2～6页文字；预览阶段不得发起模型请求。
- AST核对本模块原18个测试函数、82个断言表达式全部保留。生产后端源码指纹与本次基线完全一致；未放松预算或其他业务校验。

## 验证与证据

| 命令／操作 | 实际结果 | 证据 |
|---|---|---|
| 修改前单项pytest -q -rs | 1 SKIP；定位到279行的运行期skip及原因 | baseline-test.log |
| 离线预算探针 | 验证8400两种范围均无法容纳；9400全文超限／第1页可容纳 | probe_budget.py、budget-probe.json |
| 单项＋相关模块pytest -q -rs | 64 PASS、5个既有SWIG弃用警告；包括补跑单项、云模型流程、全文预算和强度检查 | targeted-tests.log |
| 原断言／生产源码指纹检查 | 原82个断言表达式保留，移除skip，后端源码未变化 | assertion-verification.json |
| 完整后端pytest -q -rs | 1391 PASS、0 FAIL、0 SKIP，5个既有SWIG弃用警告，100.46秒 | backend-tests.log |

所有证据在archive/engineering/ENG-20261124-022/；使用临时资料库、合成PDF和模拟模型，不使用真实密钥或正式数据。无浏览器／真实提供方／独立QA验收。

## 数据、备份与恢复

不涉及正式数据；修改前测试在before/。恢复仅限定本次差异，不覆盖共享修改。

## 限制与下一步

自测不作为独立QA。生产预算校验和原断言未降低；没有真实外部服务调用或部署。验证摘要、测试与源码指纹保存在同证据目录verification.json和final-manifest.json。

## 协作与交接

无跨角色发送，不创建空HOF／MSG。
