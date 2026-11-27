# ENG-20261124-021：词典权限测试的模型配置修正

- 日期与时区：2026-11-24，America/New_York。
- 维护人／角色：本聊天架构师兼任开发；验证为开发自测。
- 来源：用户要求排查并修好ENG-020发现的3个失败，不弱化断言，仓库保持私有。
- 范围：共享模拟模型配置、词典／AI权限边界测试；关联PD-NET-003、PD-STC-003、ENG-20261124-020。
- 通信入口：固定docs/COMMUNICATION.md；已检查队列，按用户授权轻量流程，无跨角色外发。
- 状态：已修复并完成开发自测；混合工作区，其他聊天修改不认领。未操作暂存区、提交／推送、部署或公开，未更改仓库可见性。
- 基线：archive/engineering/ENG-20261124-021/baseline.json、before/、baseline-tests.log。

## 根因与实际实施

已复现词典交互模块39 PASS／3 FAIL。共享services夹具先读取新安装的模型设置（包含OpenAI的Medium），随后直接改成Ollama／兼容服务的模拟模型，却没有清除继承的reasoning_effort。AI预览按真实能力校验正确拒绝这组不相容设置；权限测试因此没有取得有效预览。正式设置切换逻辑会按目标服务恢复／清理强度，不能为测试放松生产校验。

实际改动仅有两份测试文件：

- `app/tests/backend/test_model_preview_and_write_limits.py`：共享services夹具显式设置`reasoning_effort=''`，与其模拟模型无强度控制的配置一致；不再继承新安装OpenAI的Medium。
- `app/tests/backend/test_dictionary_interactions.py`：原权限测试先断言预览200及不发送强度参数，再执行原有跨模式伪造／403／零模型请求断言；新增3种无效强度拒绝场景，覆盖兼容服务继承无效设置、兼容服务／Ollama的显式阅读器强度选择。仍要求400、无token、无模型传输。

AST按函数核对原18个测试函数中的92个断言表达式全部保留；未删除或弱化原断言。生产后端全部Python源码与本次基线指纹一致。证据见assertion-verification.json。

## 验证与证据

- 单独复现词典交互：39 PASS／3 FAIL，baseline-tests.log。
- 第一轮新增用例校准：原3项已通过；新加的“Ollama被直接注入旧设置也必须拒绝”假设不符合当前原生协议路径。该路径不发送强度；实际设置API会阻止保存不支持的强度。调整新增用例为真实阅读器model_choice输入，保持拒绝断言不变；兼容服务继承无效设置另保留一例。初次日志保留targeted-tests-attempt-1.log。
- 修正后相关6个模块：142 PASS、5个既有SWIG弃用警告，targeted-tests.log。包含原3项、无效强度拒绝、正式模型切换、词典及翻译模型快照边界。
- 完整后端回归：`.venv/bin/python -m pytest -q tests/backend`，1390 PASS、1 SKIP、5个既有SWIG弃用警告，85.27秒，backend-tests.log。跳过项不计作通过；本次未使用-rs，日志未展开跳过原因。
- `git diff --check`通过；修改仅测试配置和测试前置／新增断言，不涉及应用构建、运行服务或生产数据。验证摘要及源码／测试／记录指纹见verification.json、final-manifest.json。

仅临时库、合成PDF与模拟服务，无真实模型或正式用户资料请求；不声称独立QA。

## 数据、备份与恢复

不涉及正式数据；修改前文件在before/。恢复仅限定本次差异，不覆盖他人改动。

## 限制与下一步

不改变仓库可见性、不部署；开发自测不作为独立QA验收。

## 协作与交接

无跨角色发送，不创建空HOF／MSG。

## 2026-11-24：唯一跳过项补跑

用户另行授权后已排查并修正测试前提：8400窗口的90%低于8192回答预留，缩到第1页也无法容纳，触发了条件skip。改为能区分全文／单页的9400窗口，保留原断言并移除skip，补验证单页实际模拟执行。完整后端1391 PASS／0 SKIP，见[ENG-20261124-022](2026-11-24-022-budget-scope-test.md)。上文1390 PASS／1 SKIP保留为当时结果。未公开仓库。
