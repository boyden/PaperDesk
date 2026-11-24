# ENG-20261124-013：资料写入强制条件更新

- 日期与时区：2026-11-24，America/New_York。
- 角色：本聊天 Codex 兼任开发，资料子代理实施，根代理集成；自测不作为独立 QA。
- 来源：用户“基于意见开发”，随后架构师发来 MSG-20261124-ARC-001 / HOF-20261124-004 r1；接受 AP-03，按 [唯一计划](2026-11-24-008-architecture-optimization-plan.md) 实施，不复制路线图。
- 固定入口：`docs/COMMUNICATION.md`；记录路径为 `docs/engineering/2026-11-24-013-paper-conditional-update.md`。
- 状态：已实现并完成开发自测，待根代理集成／独立复验；前序 ENG-007 已冻结并全量自测通过，后续变更另核对候选。

## 实际实施

| 本人改动 | 文件／行为 |
|---|---|
| 删除无条件写分支 | `library/records.py` 的唯一 `update_paper_transaction` 强制非空当前字段及同键 `expected_fields`；拒绝缺少／多余字段、非法预期类型及对象／数组／布尔标量，继续锁内归一化比较，冲突整次不写。网页路由保持薄转发，MCP 现有调用已带条件，直接复用同一函数 |
| 内部明确条件 | `library/doi_keywords.py` 在现有 DOI／关键词锁内基线检查后，把当前关键词作为条件传入同一事务；`library/pdf_import.py` demo 用显式事务与刚导入值初始化，不能借初始化覆盖并发用户改动。没有增加绕过参数／第二版写协议 |
| 补齐正式网页调用 | 查到 `AppShell.jsx` 列表状态、卡片状态及列表点星 3 个快捷动作仍无条件（纠正原计划“当前调用已有条件”的静态判断），现统一使用现有 `paperEditSubmission` 绑定当时显示原值。表单、内联字段、文件夹、资料栏和 MCP 的既有条件调用保持 |
| 测试请求升级 | 普通测试设置显式使用 `api_contract_helpers.update_paper` 读取并提交当前条件，不拦截 TestClient；缺条件、非法条件、竞态等协议测试仍直接 PATCH。3 个作者／字段／关键词测试包装器对显式 baseline 直接发原请求，避免测试助手掩盖条件语义。旧核心流程测试中的无效 `folder_id` 设置改用当前 `folder_ids` |
| 回归及错误说明 | 新增 20 项直接请求边界／原值类型／整次零写入／域函数不能绕过测试；保留原字段竞态与集合归一化，增加快捷动作绑定测试；英文资源补本次新增错误文案 |

共享 `pdf_import.py`／`test_core_api.py`／locale 中 ENG-007 的示例、图表及 AI 修改保持原归属，不认领。其他聊天的恢复、翻译任务、架构或 Git 内容不计为本人成果。

## 验证与证据

原始日志、差异、范围文件清单与逐文件 SHA-256 在 `archive/engineering/ENG-20261124-013/`，版本见 `source-identity.json`；这是共享混合工作区身份，不单凭 HEAD 认定整套候选。

| 命令／范围 | 实际结果 | 证据 |
|---|---|---|
| pytest：条件写入、MCP、DOI关键词、核心流程 | 72 PASS（临时库／模拟来源） | `targeted.log` |
| 首次全后端，实施与并行恢复修改过程中 | 1342 PASS／1 SKIP／5 FAIL；其中3项为测试包装器未转发显式 baseline，已修正；2项为并行恢复表所有权／合并检查，根代理处理。原 FAIL 保留 | `backend-full.log` |
| `PYTHONPATH=app app/.venv/bin/python -m pytest`：19个受影响测试文件（条件写入、全部作者／关键词／字段、MCP、DOI、demo、文件夹、导入、标签、阅读位置等） | 218 PASS，5条既有SWIG告警；修复后的实际业务回归 | `affected-current.log` |
| `node --test app/tests/web/*.test.mjs app/tests/extension/*.test.mjs` | 1009/1009 PASS | `javascript-current.log` |
| `node node_modules/vite/bin/vite.js build --outDir ../archive/engineering/ENG-20261124-013/build`（cwd app） | PASS；隔离构建不替换正式 dist；保留既有大 chunk 提示 | `build.log` |
| `git diff --check` | PASS | 本次工具结果；根代理整体集成前还需再核对 |

一次作者／关键词定向命令遗漏 `PYTHONPATH=app` 导致收集失败，修正命令后通过（`field-rules-recheck.log` 与 `field-rules-current.log`）。最初测试批量请求编辑有 UTF-8 偏移错误，已按 ENG-007 冻结原文恢复本人涉及测试并重新应用当前契约；最初该次错误日志未单独保留，不称首跑通过。没有正式资料或真实网络调用。

## 数据、备份与恢复

本项不涉及 schema／用户资料升级，不操作正式库，不部署，不进行 Git 提交／推送。当前资料行和用户内容不批量改写；代码回退只按本项文件／hunk，不能用共享范围 patch 覆盖 ENG-007 或其他聊天贡献。

## 限制与下一步

根代理需待 AP-01/02 合入后固定最终候选并跑整体检查；本记录不把早期全后端 FAIL 改写成整套 PASS。没有新做浏览器真实点击、真实 MCP 客户端或外部服务验收；开发自测不是独立 QA。P2/P3 项按原依赖处理。

## 协作与交接

回复 MSG-20261124-ARC-001，本地接收 HOF-20261124-004 r1 的 AP-03；通信详见角色通信入口。本地记录不冒称消息已发送。

本项工具交付回复 MSG-20261124-ENG-005；根代理收到后登记实际接收与结果通信，未向其他聊天外发。

## 根代理最终集成核对（2026-11-24）

MSG-20261124-ENG-007：与 ENG-007／011／014 同一冻结候选，完整runner `20261124-034148-456946-full` PASS（1363 Python／1 SKIP、1011 JS、32 MCP、构建与4 import契约），881文件指纹与浏览器候选一致，见 [ENG-011](2026-11-24-011-restore-transaction-receipt.md#验证与证据)。这不覆盖独立QA或真实服务。
浏览器在隔离合成库实际检查列表阅读状态→reading、重要度→3星、卡片状态→done，API返回与SQLite最终值一致；证据在 `archive/engineering/ENG-20261124-014/browser/`。未做该批新界面全冲突矩阵；并发拒绝由模拟HTTP测试覆盖。

## 最终候选补核（2026-11-24）

最后增加恢复点缺失／空文件防护：只读打开恢复点，校验核心表和完整性，拒绝将空库覆盖现有资料。定向37 PASS，日志 `archive/engineering/ENG-20261124-011/restore-point-hardening.log`。

最终完整报告改以 `archive/qa/runs/20261124-035131-499778-full/RESULT.md` 为准：**1365 Python PASS／1 SKIP、1011 JS PASS、32 MCP PASS、构建与4 import契约PASS**，881源文件快照一致且运行期间未变化。结束后仅更正restore模块说明文字，去除“settings不写表”的旧说法；去模块docstring后的AST逐字相同。当前／受测manifest及该校验在ENG-011的 `final-verification.json`、`source-manifest-final.json`／`source-manifest-tested.json`。

浏览器证据绑定此前完整集成候选；与最终候选仅恢复模块及其故障测试两文件不同，所测前端和其他后端文件逐项相同。新变化只由最终自动故障注入验证，恢复GUI完整闭环仍未验；不把旧浏览器证据改称新恢复功能验收。当前仍未部署8421、未操作正式库或上传Git，独立QA待做。
