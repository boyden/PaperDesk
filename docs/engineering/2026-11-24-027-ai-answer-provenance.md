# ENG-20261124-027：AI回答来源与直接保存

- 日期与时区：2026-11-24，America/New_York。
- 角色：本聊天架构师兼任开发／内部子任务，开发自测不冒称独立QA。
- 来源：用户明确要求“按评估方案开始开发，做好测试和工作记录，完成后交QA复测”；[ENG-023评估](2026-11-24-023-qa-r3-repair-assessment.md)、PM-002/r3、HOF-007/r3。
- 本次范围：原AI来源、U03及S01–S05；原问题／片段／图像持久化和结果同ID保存。
- 固定通信入口：`docs/COMMUNICATION.md`（角色通信入口），本记录文件名与编号保持一致。
- 当前状态：已实施并完成开发自测，待根工程集成固定候选和独立 QA 复测。
- 授权边界：本机源码、隔离合成测试及工作记录；不操作正式库／真实提供方、不部署或Git推送。完成固定候选后交QA复测，实际消息仍按AGENTS最终正文批准规则。
- 版本身份：混合共享工作区，起点及源码指纹见 `archive/engineering/ENG-20261124-024/before-source.json`；既有ENG-019～022许可证／词典与其他聊天改动保留原归属。

## 实施计划及责任

1. 在一次明确发送边界冻结可验证输入，建立持久 turn／answer 身份；预览不建轮次、不额外外发。内部 compact／明确超长拒绝重规划复用本轮身份，用户明确重试建立新轮次。
2. 用唯一聊天读写模块保存完成性和来源；旧数据无可靠事实就标未知，不用相邻聊天、当前页或新文件猜填。
3. 以服务端 answer ID 快照直接建笔记，并建立独立于可清回执的持久结果关联；默认一次激活，主动编辑为另一入口。
4. 展示原选区／图像并验证跨页、多篇、同页两图、停止、恢复、成果导出链。本人自测不代替独立 QA。

本人独占 AI 实施文件；根工程负责 `context.py`、`ReaderPage.jsx`、公开模块及架构所有权接线；远程任务工程负责 `translation/service.py`／`routes.py` 迁移唯一调用；数据工程负责 `notes/service.py`、portable／restore 所有权与 note ID 重映射。共享文件仅记录实际本人行为，不将其他角色实施算成本人的成果。

## 实际实施

### 发送、回答与来源

- 新增 `app/backend/translation/chat_records.py`：`ai_turns` 在请求发送前持久化稳定轮次、问题／回答 ID、原问题、发送时间及来源 JSON；完成／部分／未完成追加同一回答，迟到结果不可覆盖已完成或已删除回答。重启中的 sending 变 interrupted，不重发。
- `assistant.py` 在已校验的准备阶段构造 `source_snapshot`，保留 PDF SHA-256／标题／总页数、实际选区片段和坐标、实际页范围／覆盖率、图号／区域及实际发送 PNG、服务域／提供方／模型／推理级别／联网开关。未写密钥、完整 URL 凭据或个人正式论文到档案。
- `asking.py` 在明确发送边界建身份；compact 最终回答和中断后的部分回答使用同一身份及来源。无回答文字的错误／取消保留任务事实，不伪造完成聊天、不自动重发。聊天提交时间保持原有上下文边界语义；迟到回答不会因发送时间较早而漏出后续 compact 上下文，原始发送时间仍独立冻结。
- `chat_records.chats` 为原问题和回答均投影 `answer_id`／`provenance`。旧聊天只标 unknown；不从下一行或保存时页面补来源。
- 删除单条回答清除该 turn 的回答正文并标 deleted，仍存原问题及其图像来源；笔记有独立源副本。整篇论文删除通过 paper 外键清理三张 AI 表，避免私密孤儿资料。

### 直接保存、编辑与结果关联

- 新增 `app/backend/notes/ai_results.py`，notes router 新增 `GET/POST /api/ai/answers/{answer_id}/note`。默认 POST `{}`，不接客户端 paper/page/quote/segments 等来源字段。主动编辑只接 `edited_content`，原问题／来源仍取服务端权威快照。
- `ai_answer_notes` 维持 answer→note／generation 关系；删除 note 不删除语义关联。重复激活、并发、超时后重试、重开或清理普通 token receipt 都返回原 note ID。
- 已删笔记先返回 deleted；只有 `{recreate:true,deleted_note_id:原ID}` 才创建新笔记。后续同一明确操作重复调用仍返回新笔记的同一 ID；过期删除 ID 不会再次复活另一代笔记。
- `ai_note_sources` 为每个笔记保存原问题／原回答／完整来源副本，独立于聊天存在。笔记内容本身包含问题、回答或人工编辑、原文、页码、版本、模型／服务、时间、完整性及内嵌图像；旧 PDF 的 anchor 始终是原 SHA，未知来源是 page=0 普通总结。
- `AiChatMessage.jsx` 默认直接保存，成功改“查看笔记”；已删时才显示“重新存为笔记”。可选“编辑后保存…”保留本地草稿，取消不清空、失败不关闭，成功关联同一结果 ID。保存锁和轮次计数防止旧状态 GET 把新成功状态覆盖回未保存。
- 新增 `AiAnswerSource.jsx`／`ai-answer-source.css`：完成后及重开可看原选区和实际发送截图，图像展开不从当前 PDF 重裁；未知／中断／已删／部分各自显示。移除无正式调用的 `answerNoteContent` 客户端笔记拼装路径，同步其历史展示测试，不保旧别名。

### 成果与恢复接线

- 两个新模块分别提供 `migrate(c)` 和 `merge_backup_rows`；`ai_results.BACKUP_TABLES`／`chat_records.BACKUP_TABLES` 明确动态 SQL 所有权。数据工程传 note ID 重映射，已有本地语义关联不覆盖。
- AI 轮次导出时 sending 变 interrupted；删除回答不带旧回答正文，仍存的原问题及其来源保留；笔记源只随现存笔记进入成果。此边界经根工程确认，不能清掉用户没有删除的原问题附图。
- 恢复来源校验拒绝远程图片 URL、无效 PNG/base64、无效页面与坐标；前端同样不渲染来源中的远程图片。当前图片为自包含 PNG data URL，MD 资源打包和 HTML 内嵌由成果模块统一处理，不引入额外资源路径／兼容入口。

## 验证与证据

所有执行均使用临时合成库／合成 PDF 和模拟 transport，没有运行正式资料库、8421 或真实提供方。原始证据根目录：`archive/engineering/ENG-20261124-027/`。

- `PAPERDESK_TEST_ARTIFACTS=archive/engineering/ENG-20261124-027 PYTHONPATH=app app/.venv/bin/python -m pytest app/tests/backend/test_ai_answer_provenance.py app/tests/backend/test_architecture_sql.py -q`：**31 PASS**（21 AI 行为／组合链 + 10 架构 SQL 检查），见 `provenance-architecture-tests.log`。仅 PyMuPDF SWIG 既有弃用警告。
- `node --test app/tests/web/ai-answer-provenance.test.mjs app/tests/web/ai-send-feedback-and-footer.test.mjs app/tests/web/ai-compaction-details.test.mjs app/tests/web/ai-web-search.test.mjs app/tests/web/ai-answer-delete-and-model-picker.test.mjs app/tests/web/ai-chat-kinds.test.mjs`：**38 PASS**，见 `web-tests.log`。
- S01：第 1 页选区提问后将论文当前页改 3，再保存／重开仍为原第 1 页、同一 answer／note ID。
- S02：两篇不同 PDF、1／3 页多段来源隔离；PDF 被替换成 1 页新 SHA 后仍保旧 SHA／页片段，不锚新文件。
- S03：同页两个不同区域实际 PNG 不同，完成／重开保图号、原问题和图片；删回答后笔记仍自包含且重复保存仍同 ID。
- S04：模拟流断后只发一次、保存未完成状态；无文字失败不造聊天；旧未知历史不猜相邻问题／当前页；明确新重试有新身份。另测启动中断不重发、12 并发保存同 note、清 receipt 后同 ID、删笔记显式重存及过期重存拒绝、人工编辑来源仍权威。
- S05：实际生成 `s05-notes.zip`（notes.md + 一张 PNG）、`s05-notes.html`、`s05-portable-backup.zip`，解析资源／文字；另一隔离库执行完整预览／恢复后，answer→note 关联、原问题、图像与原 SHA 均保留。已删 assistant 回答不恢复，仍存原问题可复看附图。此为开发合成测试，非真实目标工具 GUI 复测。

源码身份：`source-identity.json` 分别记录本人文件及共享接线依赖指纹，不把依赖文件的整体差异算作本人贡献；根工程交 QA 前需绑定全仓候选、依赖／构建和隔离运行身份。本文件不另立当前功能状态表。

## 数据、回退与限制

- 正式数据操作：无。正式资料备份／恢复／真实外发／部署／Git 推送：均无。
- 三表首次升级为加表及 paper 外键，不改旧聊天内容或时间、不删旧历史。旧历史来源仍未知；不做双读双写或自动猜补。
- 回退证据：所有 schema 与恢复验证仅临时副本；S05 原包及解析证据已保留。代码回退须按本记录本人片段和 Git 差异，不 reset 混合工作区；已存在用户 AI 轮次／源副本时不可直接 DROP 三表，应先完整备份或保留导出再决定回退。
- 浏览器真实交互、编辑草稿的 GUI 取消／失败重试、IAB 与 Chrome、真实模型及独立 QA 的原 QA002/006 包复测：本人未执行。React SSR／API 自测不算浏览器验收；其他工程批次的恢复及远程取消结果不并入本人 PASS。
- 待根工程：合并本目录 `labels.json` 最新中文→英文文案、完成共享接线及全候选检查，按现行外发批准规则准备固定候选交 QA。独立 QA 仍须按原 S01–S05、U03 和成果组合链复测。
