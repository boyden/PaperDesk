# ENG-20261118-002：MCP本机AI控制

- 日期：2026-11-18，America/New_York；本聊天按用户要求兼任开发。
- 接收：[HOF-20261118-002/r1](../product/2026-11-18-002-mcp-ai-control.md#hof-20261118-002-r1)，行为只查唯一PRD的PD-MCP-001至010，通信入口仍为docs/COMMUNICATION.md。
- 开始边界：基础操作ENG-20261118-001实施中；MCP当前没有实现或验收，不拼接已有REST/浏览器结果称MCP可用。

## 先行计划

1. 先冻结并验证基础操作候选。只读核对官方SDK、协议与本机可运行环境，锁定实际依赖/协议；stdio只适配现有服务，不另建数据库、不导入应用创建第二实例。
2. M1/M2建立连接配置/权限撤销与统一操作身份，复用本次普通笔记创建回执、字段CAS和任务防重；批准绑定真人交互，AI字符串不替代用户确认。
3. M3先交分页读取与真实来源ref；M4接既有导入/资料/笔记业务；M5明确reader_id上下文及页面回执，不把数据库已改当界面已动。未实现工具不挂到能力表，不建v1/v2并行工具或execute绕过业务。
4. M6产物与本机任务、M7需确认动作分别交候选。无法安全执行的恢复动作保持不可执行，保留既有Send与资料保护。
5. M8用合成库/本机替身验证协议、真实浏览器和适用MC01–MC06状态，补实际配置/手册与未测清单。用户真实AI客户端配置、真实提供方和外部提交不在自动操作范围；必要时先交具体可审配置再请求授权。

## 依赖、证据与恢复

当前只接收并制定计划，不改正式资料/客户端配置。代码阶段按本地Git/源码快照恢复；原始检查放archive/engineering/ENG-20261118-002/。技术缺项与可实施批次将在实际核对后追加，不预写连接或完整控制通过。

## 2026-11-18 首批实际实施

本聊天兼任开发：根工程师实现mcp_access配对/管理principal/CSRF/撤销/默认关闭、正式路由集成、真实SDK测试启动、设置入口与英文错误接入、QA/安装脚本；子任务分别实现ReadTools读取模型、官方SDK侧车及协议测试、设置组件和访问控制反例。不是独立QA，没有修改真实AI客户端配置或向其发送正式资料。

- `app/mcp/`独立锁定server/client/core 2.4.0及zod4.2.0，Node≥20.3；官方SDK处理stdio协商，主stdout只有协议、诊断stderr。适配器只连固定数值loopback、禁redirect/proxy外送/任意URL，无数据库或第二实例。npm实际registry/integrity及offline npm ci证据保留。
- 本批只有`paperdesk_get_status/list_papers/get_paper/list_notes/get_note`。工具发现与后端授权取交集；已存题录/笔记及来源来自同一运行服务，列表轻量、默认20/最多100、筛选/排序/连接权限/库快照绑定游标；过期明确CURSOR_EXPIRED，未知来源不编坐标。revision是读取身份，本批不宣称具备写入CAS或共享操作台账。
- 浏览器管理由同源Fetch Metadata、HttpOnly会话及CSRF共同约束；工具Bearer不能管理连接。配对秘密只在显式复制配置时返回，文件0600、普通备份排除；取消、改名、撤销沿连接ID和revision。配置给实际Node绝对路径/独立args/env，localhost页面也生成允许的数值loopback。设置说明客户端/模型可处理授权资料；本批没有未实现权限可选项。
- “测试连接”实际启动固定SDK probe，initialize→listTools→get_status，≤11秒主期限并清理子进程；不以health作成功。页面称“协议测试通过”，不冒称永久在线；复制失败提供临时文本，不存浏览器本地存储。

## 验证与候选身份

| 检查 | 实际结果 | 原始证据 |
|---|---|---|
| 官方SDK独立测试 | 17 PASS；现代2026-07-28和2025代协议协商、纯stdout/EOF/错误/限制/proxy/超时清理 | `archive/engineering/ENG-20261118-002/sidecar-tests.log`及sidecar-delivery.md、locked-packages/source-manifest |
| 真实SDK→stdio→合成HTTP后端 | 五工具成功、两论文分页无重复、真实来源ref、读取前后SQLite SHA相同；临时配对最后撤销 | `sidecar-real-backend.json`；早先合成502失败不抹去，成功重跑单列 |
| 读取模型 | 42 PASS，只读SQLite+authorizer拒写，严格参数/游标失效/真来源/零写 | `reads/` |
| 访问控制反例 | 47 PASS。原先发现显式错误Origin、非ASCII比较、坏probe JSON、损坏配置、tool类型、额外secret透传六类问题；根工程师修复后保留before/final日志 | `access-security/`；成功probe并发边界部分为mock，不能称真实客户端 |
| 设置组件 | 6 PASS，CSRF、显式配置获取、复制失败/密钥不落盘、原handler CAS、失败重测清状态 | `mcp-settings/`；根集成后又修英文条件键及“连接已撤销”独立译词，避免与笔记撤销共用Undone |
| 真实浏览器56054 | 总关闭禁新建→启用→创建→SDK真测试成功（2026-07-28/5工具）→改名→刷新→英文→撤销→总关闭；360px组件无横向溢出；控制台error空 | `browser/`截图/结果；没有配置真实宿主、没有真实提供方 |
| 最终共同回归 | `20261118-172046-332426-full`：626 Python /420前端JS/17 MCP、assets/build PASS；source_unchanged/snapshot_consistent=true | `archive/qa/runs/20261118-172046-332426-full/` |

汇总器新增第五步骤时仍限定四步，导致`171700-911591-full`五步都PASS而总报FAIL；已修条件，后续重跑成功，不更改原报告。`171901-702771-full`也是其当时稳定候选PASS；最终英文撤销词修正后另跑上列172046候选。

## 尚未交付与产品反馈

本批是可执行只读增量，不是PD-MCP-001至010整体完成。尚未交付：读取页文/搜索及其他对象工具与Resources；reader_id注册/目标UI命令/草稿等待/真实回执；写入与统一operation ledger/版本事件传播；导入目录权限、产物/长任务、真人批准与恢复预览；最近操作视图和真实用户宿主验收。未交付项不挂空壳工具，不靠AI传approved=true，也不重建第二套SQL写入。

技术可行但需按事务/界面回执分批实现。下一批先抽共享业务操作身份/事务和reader会话，不绕过普通网页；现阶段不提供真实写能力，不建议向用户宣传“AI可控制PaperDesk”。产品需继续明确覆盖附件中35个待取舍格；本批不擅自扩展。仍沿本记录追加，不另起latest/v2协议。

## 数据与恢复

本批所有连接/失败写入仅在合成库；正式MCP默认关闭且没有自动创建配对文件。普通资料备份不含mcp-connections.json，换安装须重配。源码按本地Git/固定source.zip恢复，依赖按mcp/package-lock.json重装；撤销不删用户论文笔记。正式更新与个人数据保全统一见ENG-20261118-001末尾。未外发、未自动修改真实客户端。

## 2026-11-18 第二批：页文字、搜索与只读资源（Claude 聊天兼任开发）

接续人：用户在另一聊天（Claude）指定其承担开发工程师；Codex 首批停止后接手同一 HOF-20261118-002，沿本编号追加，不另建记录。本批只读，开始基线 `e9c4540`；同工作区架构/PM 未提交文档不属本批。

- **实现（PD-MCP-003 读取组的一部分）**：`mcp_reads.py` 新增 `read_pages`（1–5 页、默认 20,000／上限 50,000 码点、跨页 cursor 续读、每页快照 ref `page-text:{paper}:{page}:{sha}`、start/end 为该页原文码点区间、空页标 NO_EXTRACTABLE_TEXT 不做 OCR）与 `search_text`（字面量不区分大小写、同页多处分别返回 match_id／前后各 80 码点／`source_ref{ref,start,end}`，分页同列表规则，超过 5000 处 LIMIT_EXCEEDED）。数据只读 `page_text` 表，精度声明为 `text_offset`，不返回坐标。
- **资源**：`paperdesk://papers/{paper_id}/metadata|pages/{page}|notes/{note_id}` 三个模板，后端 `/api/mcp/resources/read` 复用同一工具读取、权限和大小限制；note 须属 URI 中的 paper，metadata 可带 `?revision=` 不符时 CONFLICT。侧车声明 resources 能力，`resources/templates/list` 按已授权工具过滤，`resources/list` 为空（具体 URI 由工具返回）。译文资源未做。
- **单一来源**：`mcp_access.TOOLS` 改为直接引用 `mcp_reads.READ_TOOLS`，去掉重复名单；设置页工具列表与文案改为“已交付的只读工具”。

| 检查 | 结果 | 证据 |
|---|---|---|
| 新增后端用例 `test_mcp_page_text.py` | 26 PASS：码点续读覆盖完整且不重复、emoji/非ASCII偏移、空页、无PDF、范围/上限、同页5处命中、游标在文字改变后过期、资源归属/revision冲突、权限、零写入 | 随共同回归 |
| 新增侧车用例 `pageText.test.mjs` | 4 PASS：官方 SDK stdio 发现与调用、超限输入不到达后端、资源模板随授权过滤、resources/read 内容与错误 | 随共同回归 |
| 共同回归 `20261118-175757-811675-full` | assets/build PASS；652 Python／420 JS／21 MCP 全部 PASS | `archive/qa/runs/20261118-175757-811675-full/`，副本及源码哈希见 `archive/engineering/ENG-20261118-002/batch2-claude/` |

调整的既有断言：`test_mcp_access` 会话工具数改为 `len(TOOLS)`；`bridge.test` 由“恰好5个”改为精确列出 7 个已交付工具且均为只读；`mcp-settings.test` 改为 7。均因契约扩展，不放宽校验。

**未做／限制**：未更新正式 8421（后端需重启才生效，本批未执行）；未做真实浏览器、真实 AI 宿主或独立 QA；页内坐标、图表/引文/附件/译文读取、写入与操作台账、reader 控制、任务和批准仍未交付。正式资料未读写，未外发。恢复：回退本批提交即可，无数据迁移。

## 2026-11-19 第三批：写入、操作台账、权限分级与对象读取（Claude 子任务兼任开发）

接续 HOF-20261118-002 的剩余范围，沿本编号追加。基线 `61f1c1d`，独立 git worktree 分支 `worktree-agent-a6610c45f539e7099`；未推送、未合并，正式 8421 与 `app/data` 未触碰。自测不是独立 QA。

### 实际改动

- **权限分级（PD-MCP-001）**：连接 `scopes` 为 `['read']`（“读取与阅读器控制”）或 `['read','organize']`（“读取、控制并整理资料”）。`POST /api/mcp/connections` 与编辑 `PATCH` 现必须带 `permission: read|organize`（编辑同时提交名称和权限，扩大权限只能经设置页显式保存，收窄对下一次调用立即生效）。会话/`tools/list`/`get_status` 按连接返回工具；工具参数不能扩大权限（未知字段 VALIDATION_ERROR）。“允许发起翻译任务”与导入目录选项未提供，因为对应工具未交付。设置页新增权限下拉、连接权限显示、“编辑”（名称+权限），工具清单分读取/写入两组；英文译文同步。
- **操作台账（PD-MCP-002）**：`library.sqlite3` 新表 `mcp_operations`（`mcp_writes.migrate`，在 `initialize()` 中建表）。每次写入在同一 `BEGIN IMMEDIATE` 事务内执行网页既有业务函数并写入操作记录；同连接+`request_id`+工具+载荷重试返回同一 `operation_id` 与已存结果（`replayed:true`），同键不同载荷 `CONFLICT/REQUEST_ID_REUSED`；30 天后只保留键与请求摘要墓碑，重试返回 `OPERATION_EXPIRED` 且不再执行。业务失败整笔回滚、不写台账。`get_operation` 只查本连接记录（两种权限均可用），写入同步完成，`refresh` 只重读。
- **写工具（organize 专用，全部带 request_id）**：`update_paper`（patch 白名单 = PD-LIB-004 资料字段，`expected_fields` 恰对应 patch 并交给 app.py `update_paper_transaction` 比较；`importance` 0–5 整数，无 `starred`；`authors` 只收字符串数组并原样传入同一路径，与 PD-LIB-016 的整合待集成者处理）、`create_folder`、`update_folder`（folder revision CAS）、`set_paper_folders`（add/remove/replace，1–100 篇，`expected_revisions` 对应每篇新字段 `folders_revision`，任一过期或目录缺失整批不写）、`create_note`、`update_note`、`delete_note`、`replay_note_change`。
- **笔记（PD-MCP-005）**：`create_note` 的来源只接受 `read_pages/search_text` 的 `page-text:` 快照 ref 或 `get_note` 的 `note-source:` ref（字符串或 `{ref,start,end}`），服务器校验归属论文和快照哈希后切取真实原文、生成跨页 segments，过期快照 `CONFLICT/SOURCE_CHANGED`；摘录/生词/划线必须有来源，绘图/截图类拒绝；无来源自由总结未给页码时保存为页码未知（0），不借当前页；`translation_result_id` 与 `source_refs/page` 互斥，经原历史保存路径，重复保存返回原 note_id（`reused`）。`update_note/delete_note` 用 `expected_revision`，冲突时由共享笔记历史回溯基线给出 `conflict_fields`（找不到基线时为 null）；`replay_note_change` 用 `expected_history_revision`，与网页共用 60 步历史。
- **读取补齐（PD-MCP-003/004/007/008 的读取部分）**：`list_folders`（直接计数、revision）、`list_figures/get_figure`（图号只取图注自身标签，无则 null；表格 cells；图像未发布，`image:null`）、`list_references`（PDF 文字与链接，不联网）、`list_attachments`（仅元数据）、`list_translations/get_translation`（已存结果，批次倒序，不调用服务）及资源模板 `paperdesk://papers/{paper_id}/translations/{result_id}`。
- **协议身份变化**：笔记 revision 改为只覆盖笔记自身字段（去掉 `paper_title`，论文改名不再使笔记写入基线失效）；论文项新增 `folders_revision`；`get_status.limitations` 改为含 `permission/read_only/writes/unimplemented` 的当前结构。侧车目录按工具声明真实注解：读取 readOnly；create_* 非破坏、其余写入 destructive；写入均 idempotent（按 request_id）、openWorld=false；桥接调用名改为由固定目录判定。
- **业务函数复用（同一执行路径）**：`reader_features.create_note/update_note/delete_note` 增加可选外部事务参数 `c`；撤销/重做抽为 `replay_history`，文件夹编辑抽为 `update_folder`，app.py 抽出 `add_folder_transaction`；网页路由改为调用同一函数。`create_note` 现允许无锚点总结使用页码 0（网页 REST 同样适用，原只限历史结果）。

### 验证

| 检查 | 结果 | 证据 |
|---|---|---|
| 新增 `tests/test_mcp_writes.py` | 9 PASS：权限发现/调用/收窄放宽、真实 ref 摘录+网页可见+重试只一条+同键改载荷、跨页来源、伪造区间/他篇 ref/过期快照零写入、自由总结页码未知、网页编辑后旧 revision 冲突字段、删后撤销同 ID 与他入口操作后旧撤销拒绝、update_paper CAS/白名单/重要度/年份、文件夹 CAS 与整批零写、台账跨连接隔离与过期墓碑不重放、失败回滚无台账、图表/引文/附件/译文读取与译文资源、已存译文保存为笔记去重 | 随共同回归 |
| 侧车 `npm test` | 24 PASS（新增 `writes.test.mjs` 2 项，`bridge.test` 新增写 schema 反例） | 随共同回归 |
| 共同回归（最终候选）`20261119-025106-181399-full` | assets/build/python(677)/javascript(452)/mcp(24) 全 PASS；先前 `20261119-024812-081046-full` 同结果，其后仅加集成脚本与本记录 | worktree 内 `archive/qa/runs/20261119-025106-181399-full/` |
| 隔离真实服务 8442 + 官方 SDK stdio + 真实侧车 | `mcp/tests/realWriteBackend.mjs`：协商 2026-07-28、23 工具；读第 2 页→按 ref 建摘录→网页 `/api/notes` 见同一原文→网页改正文→AI 旧 revision `CONFLICT[content]`→重读后改同 ID→删除再撤销同 ID→update_paper/建目录/加归属→get_operation→同键改载荷拒绝，全部通过；设置“测试连接”协议探针 23 工具 | `archive/engineering/ENG-20261118-002/batch3-claude/e2e-result.json`、`probe-result.txt`（worktree 内） |
| 真实浏览器（应用内浏览器，8442 合成库） | 设置卡显示两组工具、权限下拉；把连接从“整理资料”编辑为“读取”后，同一配对写调用立即 `PERMISSION_DENIED`、会话工具数 15；360px 无横向溢出；控制台无 error | 本记录（未留截图文件） |

调整的既有断言：`test_mcp_access` 配对与创建请求带 `permission`、只读会话工具清单按 `connection_tools`；`bridge.test` 目录清单改为 15 读 + 8 写并检查注解；`stdio.test` 伪造批准的 delete_note 现于 schema 层 `VALIDATION_ERROR`（仍不到后端）；`pageText.test` 模板按授权过滤；`mcp-settings.test` 改为新文案、权限下拉与编辑提交体。均因契约扩展，未放宽安全断言。

### 未做／限制（HOF-20261118-002 剩余）

- **阅读器控制（PD-MCP-006，M5）未交付**：`list_readers/get_reader/open_reader/navigate_reader/set_reader_layout` 需要浏览器标签注册、命令领取/回执/期限、草稿 waiting_user 与 execution_unknown 对账，以及阅读器前端接入；本批未做，工具不发布。建议设计：页面以同源会话向后端注册 reader_id 并长轮询领取命令，后端命令表与 `mcp_operations` 共用操作身份，回执由页面在应用后提交。
- 未交付：`import_pdf`（含导入目录白名单与设置项）、`get/update_preferences`、`export` 产物（M6）、`prepare/execute/retry_translation`、`cancel_operation`、`prepare_change/commit_change`（M7）、图表图像资源、PD-MCP-010 在线页面变更推送（当前网页需重新载入才看到 MCP 写入）与“最近操作”视图、用户手册 MCP 子页、真实宿主客户端验收与独立 QA。
- `update_paper` 的 `authors` 在本基线（作者为文本列）会因数组无法写入而回滚为 `INTERNAL_ERROR`；需与 PD-LIB-016 的有序姓名数组实现一起集成后再验。
- `mcp_operations` 结果含所写内容（如笔记新正文），随 `library.sqlite3` 进入普通备份；恢复(`/api/restore`)不导入该表；不含配对秘密。
- 正式 8421 未更新；未配置用户真实 AI 客户端；无外发。恢复：回退本批提交；新表为增量 `CREATE TABLE IF NOT EXISTS`，回退后残留空表无害。

### 第三批集成与部署（2026-11-19，集成开发）

- cherry-pick 为 `03a34a1`（en.json 键并集）；与 P2 合并后 `list_figures`/`get_figure`/`list_references` 改读后台分析结果（`6354df9`），未完成时返回可重试 `APP_UNAVAILABLE`；`update_paper.authors` 在当前数组作者模型下可用。全量回归 `archive/qa/runs/20261119-025430-605953-full` PASS（含 MCP 测试）。
- 已部署 8421（同 ENG-20261119-001 部署记录）：新增空表 `mcp_operations`，其余表不变。正式数据目录当前没有 MCP 连接状态文件（无已配对连接），无需迁移；新建连接时在设置中选择“读取与阅读器控制”或“读取、控制并整理资料”，只有后者有写入工具。未在真实 AI 客户端验收，未做独立 QA；阅读器控制等余项见上节。

## 2026-11-19 第四批：阅读器控制（PD-MCP-006，M5）与默认来源偏好（Claude 子任务兼任开发）

接续 HOF-20261118-002，沿本编号追加。基线 `20f4149`，独立 worktree 分支 `worktree-agent-ab4728f5166f00ab9`；完成后按协调要求 rebase 到集成点 `e756ce2`（HOF-012 S4 已拆 `app.py`）并重跑全量回归。未推送、未合并；正式 8421 与 `app/data` 未触碰。自测不是独立 QA。

### 实际改动

- **新模块 `backend/integrations/mcp/readers.py`（ReaderHub）**：阅读器页面（本源同源 Fetch Metadata + Origin 校验、禁带 Authorization）`POST /api/mcp/readers` 注册得 `reader_id` 与本标签令牌（`X-PaperDesk-Reader`），`/state` 上报视口、`/poll` 异步长轮询（25 秒，MCP 关闭时立即返回 `enabled:false`，页面 30 秒后再问）、`/commands/{operation_id}` 提交 `waiting|start|receipt`、`/close`（pagehide 时 keepalive）。阅读器只在内存，在线 = 正在轮询或 35 秒内有联系；一个 Reader 挂载 = 一个 reader_id，换篇/刷新即新 ID。路由由 `mcp_access.install` 注册，app.py 未加路由。
- **命令与台账**：`open_reader/navigate_reader/set_reader_layout` 必带 request_id，写入同一 `mcp_operations`（status=`command`，30 天墓碑规则不变）并在同一事务写新表 `mcp_reader_commands`（`CREATE TABLE IF NOT EXISTS`，由 `mcp_writes.migrate` 建）。状态：`pending`（30 秒内须被页面领取，领取记 `claimed_at`，之后 60 秒内须获准开始）→ `waiting_user`（编辑器有未存草稿，最长 10 分钟）→ `running`（服务端复核连接仍有效、上下文未变后批准开始）→ `succeeded`（仅凭页面回执）| `failed`（`COMMAND_EXPIRED`/`CONTEXT_CHANGED`/`UI_UNAVAILABLE` 标签关闭/`UI_FAILED`/`UI_OPEN_BLOCKED`）| `cancelled`（用户取消或连接撤销/MCP 关闭）| `execution_unknown`（开始后 60 秒无回执；迟到回执更新同一操作为成功并标 `late_receipt`；`get_operation(refresh=true)` 只按页面最新上报状态对账，不重派）。同键重试只读该操作当前状态，同键改载荷 `REQUEST_ID_REUSED`。工具调用即返回 `status:pending/operation_id/expires_at`，AI 轮询 `get_operation`。
- **context_revision** = 哈希(reader_id、paper_id、页码、缩放、左右栏开关、左右宽度、右栏标签)。navigate/layout 须带 `expected_context_revision`，创建时不符即 `CONTEXT_CHANGED`（不入台账）；命令携带 expected 状态，页面应用前再比一次，服务端 start 时第三次比对。用户在途翻页/缩放会使命令失败而不是覆盖用户位置。
- **工具**（两种权限均可用，"读取与阅读器控制"即含）：`list_readers`（注册顺序，无默认目标，不含选区）、`get_reader`（视口/布局/context_revision；仅 `include_selection=true` 返回选区快照：selection_revision、原文、每段在已存页文中按原样或空白宽松匹配出的 `page-text` source_ref——可直接给 create_note，匹配不到为 null 且 `complete:false`，同页多处取第一处并给 `occurrences_on_page`）、`open_reader`（paper_id + page|source_ref；服务器只用操作系统默认浏览器打开本源 `/papers/{短号}[?page=N]` 并附一次性 `mcp_open` 令牌，新标签注册时认领、页面立即从地址栏删除令牌；打不开返回 `UI_OPEN_BLOCKED` 与 reader_url/open_url；不给页码走原 30 天打开策略）、`navigate_reader`（page 或 source_ref 二选一，source_ref 复用 create_note 的同一来源解析，note-source 有区域时定位并闪烁该区域，否则页级）、`set_reader_layout`（patch 白名单 zoom 40–400 或 fit_width=true、left_open/right_open、left_width 180–360、right_width 280–480、right_tab 六选一）。
- **前端**：`web/src/mcpReaderLink.js`（注册/上报/长轮询/逐条串行处理/超时）、`web/src/McpReaderControl.jsx`（hook 与等待提示条），Reader 内仅加 host 适配（复用 `jumpTo`、布局偏好与 `guardEditors`）、`readerReady` 一处调用与一个提示条。MCP 跳页不调用 `markReading`，不写阅读位置/时长/30 天起点（真实浏览器核对 page/read_offset/last_read_at 均未变）；页面以“AI连接已将阅读器移到第 N 页/已调整阅读器布局”提示来源。切换或关闭右栏时走原草稿保护：编辑器三选一给“保存并离开/放弃修改/继续编辑”，同时固定提示条提供“继续执行/取消AI请求”；用户选继续编辑则命令保持 waiting_user，直到再点继续、取消或 10 分钟过期。设置页新增阅读器控制工具组与更新后的交付说明（含英文）。
- **偏好（PD-MCP-004 余项）**：新模块 `backend/integrations/mcp/preferences.py`。`get_preferences`（两种权限）只回 translation_provider/translation_target/dictionary_provider/selection_action、可选服务名称与可用性及 revision，不含地址/密钥/模型/数据目录；`update_preferences`（整理权限，带 request_id 与 expected_revision）只收这四字段，经网页同一设置事务校验保存，不触发查询。为此把 `api/settings.py` 中路由内闭包 `settings_read/settings_save_transaction` 提为模块级 `read_settings(ctx)`/`save_settings(ctx, body)`，路由改调它们；app.py 只在 `mcp_access.install` 依赖字典加 `get_settings`/`save_settings` 两个键。设置写在 settings.json，台账行随后在 SQLite 提交，二者不是同一事务（极端情况下设置已存而台账未写，重试会以 CONFLICT 提示重读）。
- **协议变化**：工具结果 `status` 扩为 succeeded/pending/waiting_user/running/execution_unknown/failed/cancelled（failed/cancelled 必有 error、无 data）；`get_operation` 的 data 增加可选 `error`、`command`，`result` 可为 null；`get_status.limitations` 增 `reader_control` 说明，`unimplemented` 去掉 reader_control 与 preferences。

### 验证

| 检查 | 结果 | 证据 |
|---|---|---|
| 新增 `tests/test_mcp_readers.py` | 10 PASS：发现/无阅读器 UI_UNAVAILABLE 不阻数据工具、同源与逐标签令牌、两标签分列、选区仅显式返回且 ref 可建摘录、过期上下文零台账、回执前不成功/另一标签不变/重试同 ID/改载荷冲突、应用前复核 CONTEXT_CHANGED、草稿等待取消与继续、关闭标签 UI_UNAVAILABLE、布局白名单、领取超时/开始后未知/按页面状态对账、open_reader 令牌一次性、打开失败 UI_OPEN_BLOCKED 可重放、撤销连接取消、MCP 关闭停轮询 | 随共同回归 |
| `test_mcp_writes.py` 新增偏好用例 | 允许字段、无地址密钥、只读连接拒写、五类非法 patch、网页设置可见、重试同操作、旧 revision CONFLICT（隔离 settings.json） | 随共同回归 |
| 前端 `tests/mcp-reader-link.test.mjs` | 6 PASS：令牌取走并清地址、上下文/守卫规则、批准后才应用并回执、改变/拒绝不应用、草稿等待取消与继续、open 待 PDF 就绪、MCP 关闭只空转 | 随共同回归 |
| 侧车 | `bridge.test` 新增阅读器 schema 反例与 pending/cancelled 输出契约，`readers.test.mjs` 官方 SDK stdio 发现与 pending 结果；26 PASS | 随共同回归 |
| 共同回归（rebase 到 `e756ce2` 后）`20261119-041256-576801-full` | assets/build/python(737)/javascript(480)/mcp(26) 全 PASS | `archive/engineering/ENG-20261118-002/batch4-claude/20261119-041256-576801-full/` |
| 隔离真实服务 8444 + 官方 SDK stdio + 应用内浏览器（合成 demo 库，`BROWSER` 指向记录 URL 的替身） | 真实阅读器标签注册→navigate 第 3 页成功（回执页码 3，阅读位置/时间未写）→layout 打开右栏+图表+125% 成功→有笔记草稿时切栏变 waiting_user，编辑器三选与提示条同时出现，点“取消AI请求”得 cancelled 且草稿保留；再请求后点“放弃修改”→成功；刷新标签使等待中命令得 UI_UNAVAILABLE；open_reader 生成 `…?page=2&mcp_open=…`，在新标签打开后成功并返回新 reader_id、地址栏令牌已清；在新标签 navigate 后旧标签 context_revision 不变；rebase 后再跑 navigate/get_preferences/只读连接 update_preferences=PERMISSION_DENIED | `batch4-claude/e2e-calls.jsonl`、`opened-urls.txt`、`server8444*.log` |

实测中发现并修复：①等待提示条原在 PDF 覆盖层内，被浮动笔记编辑器遮住→改为阅读器级固定条（z-index 高于编辑器）；②页面卸载不跑 React 清理→加 pagehide 关闭；③隐藏标签不触发 requestAnimationFrame 导致命令停在 running→改用定时器等待渲染。调整的既有断言：`bridge.test` 目录清单加 7 个工具、"未来工具"示例改为仍未交付的 import_pdf；`mcp-settings.test` 改新文案与 16 读/5 阅读器/9 写。

### 未做／限制

- 真实浏览器中未能用自动拖选产生 PDF 选区，`include_selection` 只经后端与前端单测验证；未做 200%/360px/英文界面的提示条目视，未做 bfcache 返回页面后的重新注册（返回后需刷新）。
- MCP 打开新标签后，阅读器沿原规则在 PDF 就绪时把“未读”改为“在读”；是否应视为人的阅读状态待 PM 确认（本批未改）。
- 打开标签依赖本机默认浏览器；用户实际使用 `localhost` 源时，新标签为 `127.0.0.1` 源，按浏览器源隔离的本地布局偏好不共享。
- 仍未交付：`import_pdf`、`export`、`prepare/execute/retry_translation`、`cancel_operation`、`prepare_change/commit_change`、图表图像资源、PD-MCP-010 在线变更推送与“最近操作”视图、用户手册 MCP 子页、真实宿主客户端验收与独立 QA。
- 正式 8421 未更新、未配置真实 AI 客户端、无外发。恢复：回退本批提交；新表 `mcp_reader_commands` 为增量建表，回退后残留无害。

### 第四批集成与部署（2026-11-19，集成开发）

- 子任务按要求先 rebase 到 S4 尖端 `e756ce2`，cherry-pick 为 `3562cdc`、`747fddf`，无冲突；集成全量回归 `archive/qa/runs/20261119-041555-689953-full` PASS。
- 部署 8421：部署前后逐表摘要、9 个只读接口摘要及 settings.json 字节对照见 `archive/engineering/ENG-20261118-002/deploy-batch4-20261119/`。结果：原有 25 张表全部不变，仅新增空表 `mcp_reader_commands`；settings.json 未变；`/` 因前端资源更新而变、打开详情仅 `server_now` 时间戳不同；页面资源 `index-BpbJ9zxY.js` 与磁盘一致；只读打开正式页面 50 行、无错误提示、控制台无错误。正式库无 MCP 连接，未在正式页面执行阅读器命令。
- 待 PM 决定：MCP 打开的阅读器是否沿用“首次打开未读转阅读中”。

## 2026-11-19 第五批：import_pdf 与导入目录、export 产物（M6）、cancel_operation（Claude 子任务兼任开发）

接续 HOF-20261118-002，沿本编号追加。基线 `c28bacb`（批次 1–4 与 S4 后端拆分），独立 worktree 分支 `worktree-agent-a3d28d7972b280496`；未推送、未合并；正式 8421 与 `app/data` 未触碰；未改 `app/web`、`app/tests/*.mjs`。自测不是独立 QA。

### 实际改动

- **共享业务函数（同一执行路径，不复制）**：新 `backend/library/pdf_import.py`：`read_pdf` + `ingest(ctx, raw, name, folders, attach_to, demo, record)`，由 `api/library.py` 原 `ingest` 原样抽出；网页上传与 MCP 共用去重、补 PDF、文件夹校验。改进：解析在写锁外、写入在一个 `BEGIN IMMEDIATE` 事务内并重查同字节（并发同字节不再撞 UNIQUE），失败时删除已写 PDF；同字节属另一篇且带 attach_to 时不改归属。新 `backend/library/exports.py`：`paper_notes`、`annotation_report`、`paper_export(ctx,pid,kind)`（原 `api/reading.py` 的 md/html/带标注/原始/单篇 bib 原样抽出）与 `mcp_export`；`reading_exports.Export`（文件名/MIME/字节或原文件路径/实际范围 details，`.response()` 给网页）；`bilingual_pdf` 改为 `bilingual_export(...).response()`；新增 `bibtex_export`（库批量与单篇共用，计缺作者/年份/DOI 条数不造字段）；`figure_catalog.table_csv_export`。网页路由改调这些函数，响应文件名/MIME/头保持原样（既有网页导出测试全部通过）。
- **台账助手**：`mcp_writes.request_identity/prior_operation` 抽出 request_id 校验、墓碑与同键改载荷判定；写入、阅读器命令和任务三处统一调用（阅读器原有一份重复实现已删）。
- **导入目录（PD-MCP-001/004）**：连接新增 `import_roots`（真实路径列表，≤20，须为已存在的绝对目录，拒绝磁盘根）。`POST /api/mcp/connections` 可带、`PATCH` 可选带（不带=不变，现有设置页提交体仍有效）；只能经设置管理会话修改，工具参数不能扩大（未知字段 VALIDATION_ERROR）。旧 `mcp-connections.json` 缺该字段时在首次读取一次性补 `[]` 并写回。`import_pdf` 只对“整理资料”且至少一个导入目录的连接列出与可调用；`get_status.limitations.import` 告诉 AI 当前目录。
- **新模块 `backend/integrations/mcp/tasks.py`**：任务 = `mcp_operations`（status=`task`）+ 新表 `mcp_tasks`（pending→running→(cancelling)→succeeded|failed|cancelled，进度、逐项结果、错误），新表 `mcp_artifacts`；均 `CREATE TABLE IF NOT EXISTS`，由 `mcp_writes.migrate` 建。后台 2 线程执行；调用返回前在 MCP 锁外最多等 1.5 秒，短任务直接回终态，否则回 running 由 `get_operation` 轮询（返回 `progress`）。启动时未完成的任务标 failed（`APP_UNAVAILABLE`，details.reason=`INTERRUPTED`），已处理项保留、未处理项为 `not_started`。
- **import_pdf**：`paths` 1–100 个绝对路径（不收 URL/`~`），可选 `folder_ids`（预先校验，缺失整批不启动）、`attach_to`（仅单路径，目标须无 PDF）。逐文件：先按真实路径判定须位于某导入目录内，再从该目录句柄逐级 `O_NOFOLLOW` 打开（符号链接逃逸、`..`、目录链接均 PERMISSION_DENIED），只收 `.pdf` 普通文件、≤80 MB；每个文件的论文写入与该项报告在同一事务提交。逐项状态 imported/attached/duplicate/needs_user（同字节已属另一篇，未绑定，reason=`SAME_BYTES_OTHER_PAPER`）/failed（带错误码）/not_started。每个文件前复核：取消请求、连接撤销/MCP 关闭/降为只读即停止其余文件（cancelled）；导入目录收窄对尚未读取的文件立即生效。报告只存序号与文件名，不存绝对路径。
- **export（PD-MCP-007）**：kind 为 PRD 八种；`ris` 返回 `UNSUPPORTED_CAPABILITY`（PaperDesk 尚无 RIS 导出，不以他格式顶替）；bibtex 1–100 篇按给定顺序，其他仅 1 篇（多篇 LIMIT_EXCEEDED，不只导第一篇）；`batch` 仅且必须用于 bilingual_pdf，`figure_id` 仅且必须用于 table_csv；无 PDF 的论文导出原始/带标注/对照为 NOT_FOUND。产物写入 PaperDesk 数据目录下 `mcp-exports/{artifact_id}/`（0700，不在普通备份内，调用方不能指定路径），返回 artifact_id、URI、part_uris、文件名、MIME、字节、sha256、scope（实际范围/完整性：带标注的 exported/simplified/skipped、笔记数及未纳入的非整理笔记、对照的 partial/source/skipped/missing 页、BibTeX 待完善数）和 24 小时过期时间。资源 `paperdesk://artifacts/{id}`（≤8 MiB）与 `/parts/{n}`（8 MiB 分片）只给所属连接（他连接 NOT_FOUND），过期 `ARTIFACT_EXPIRED` 并清理文件；导出期间撤销/取消则不保留产物。同 request_id 返回同一产物，不重新生成。读取权限连接也可导出（只写 PaperDesk 自管目录，不改资料库）。
- **cancel_operation（PD-MCP-008 取消部分）**：只认本连接操作。未开始任务直接 cancelled；运行中任务标 cancelling 并在下一单元前停止，在途文件完成并保留；阅读器命令仅在页面获准开始前可取消（新增 `ReaderHub.cancel`），running/execution_unknown 如实返回不可撤回；同步写入返回已提交不可撤回。两种权限均可用。
- **协议变化**：工具新增 `paperdesk_import_pdf/export/cancel_operation`（注解均非只读、非破坏、幂等、openWorld=false）；`get_operation` 输出加可选 `progress`；资源模板加两项 artifacts 模板（按 export 授权过滤），侧车 `resources/read` 支持 blob（产物自身 MIME），桥接接受 `paperdesk://artifacts/` 前缀；`get_status.limitations` 增 `exports/import/tasks`，`unimplemented` 去掉 import_pdf/exports、加 `ris_export`。

### 验证

| 检查 | 结果 | 证据 |
|---|---|---|
| 新增 `tests/test_mcp_tasks.py` | 10 PASS：导入目录仅设置可改且控制发现（相对/不存在/根/文件/超 20 拒绝，去重，PATCH 不带保持，降为读取不列出）；旧连接文件一次升级；九文件导入（新增+文件夹、同字节重复、坏 PDF、非 PDF、目录外、文件符号链接逃逸、目录链接逃逸、`..` 逃逸、缺失）及记录无绝对路径、重放同操作、同键改载荷冲突、URL 拒绝；attach 补 PDF 与同字节他篇 needs_user 零改动；取消在下一文件前停止并保留首项；收窄目录与撤销连接对未读文件生效；笔记 Markdown/原始 PDF 产物与网页下载 sha256 相同、跨连接不可读/不可取消、过期与清理；kind 规则与大产物分片拼接校验；取消同步写入/阅读器命令；重启后未完成任务标中断 | 随共同回归 |
| 侧车 `npm test` | 29 PASS（新增 `tasks.test.mjs` 3 项：官方 SDK stdio 发现三工具与 artifacts 模板、blob 资源读回字节、schema 层拒绝缺 batch/多余 figure_id/未知 kind/自带输出路径/attach 多路径/伪造 import_roots 且不到后端；`bridge.test` 目录与注解断言） | 随共同回归 |
| 共同回归 `20261119-073042-150351-full` | assets/build/python(747)/javascript(480)/mcp(29) 全 PASS | `archive/engineering/ENG-20261118-002/batch5-claude/20261119-073042-150351-full/` |
| 隔离真实服务 8447 + 设置“测试连接”探针 + 官方 SDK stdio + 真实侧车（`mcp/tests/realTaskBackend.mjs`，合成 demo 库） | 探针协商 2026-07-28、33 工具含 import_pdf；以 `/tmp/...` 拼写（macOS 实为 `/private/tmp`）调用：新增/重复/目录外/符号链接逃逸 = imported/duplicate/PERMISSION_DENIED×2，网页库列出新论文，重放同 operation；original_pdf/notes_markdown/annotated_pdf 产物经资源读回 sha256 与声明一致，original 与 notes 和网页下载逐字节相同，24 小时过期；ris=UNSUPPORTED_CAPABILITY；取消已完成导入如实回 succeeded 不可撤回；服务日志无错误 | `batch5-claude/e2e-result.json`、`server.log` |

调整的既有断言：`bridge.test` 的“未来工具”示例由 import_pdf 改为仍未交付的 prepare_change，目录清单加三个任务工具。未放宽安全断言。

### 未做／限制（HOF-20261118-002 剩余）

- **翻译任务工具未交付**：`prepare_translation/execute_translation/retry_translation` 与“允许发起翻译任务”开关本批不做。PD-MCP-008/009 要求远程执行前在 PaperDesk 本机预览中由人点 Send（模型自报批准无效），该预览与确认界面属 `app/web`，本批按约束不得改前端（HOF-012 S3 并行重构中）；只做后端会让远程任务永久停在 waiting_user，或诱使以 API 字符串代替人的批准，二者都不满足 PRD。建议集成后另批：后端预览令牌 + 同源管理会话批准端点 + 设置/阅读器预览 UI 一起交付，测试全部用本机替身提供方。
- **待集成的 UI**：设置“AI连接（MCP）”的新建/编辑需加“允许导入的本机目录”输入（后端字段 `import_roots`，返回 400 中文提示）；设置页已交付工具清单需加 import_pdf/export/cancel_operation（当前前端写死旧清单，相关 `mcp-settings.test.mjs` 未改）。
- notes_markdown 沿网页现有实现为单个 .md（截图为内嵌 data URL），PD-EXP-002 要求的 md+images ZIP 包尚未实现，scope 中 `packaging: single_file` 如实标明。RIS 未实现。
- 任务在本进程线程执行；PaperDesk 退出时在途任务以中断结束（不自动续跑）。导出在后台生成，不持写锁；生成期间如源数据被改，产物反映生成时刻内容。
- `mcp_tasks`/`mcp_artifacts` 随 `library.sqlite3` 进入普通备份（含导出范围摘要、带标注报告的 80 字摘录，不含路径与秘密）；产物文件不进备份。
- 仍未交付：翻译任务工具、`prepare_change/commit_change`（M7）、图表图像资源、PD-MCP-010 在线变更推送与“最近操作”视图、用户手册 MCP 子页、真实宿主客户端验收与独立 QA。
- 正式 8421 未更新、未配置真实 AI 客户端、无外发。恢复：回退本批提交；新表为增量建表，回退后残留无害；`mcp-connections.json` 多出的 `import_roots` 键在旧版本只是被忽略（旧校验只查缺失字段），无需处理。

### 第五批集成与部署（2026-11-19，集成开发）

- cherry-pick 为 `b5fe9b0`、`9c72149`，无冲突；集成全量回归 `archive/qa/runs/20261119-073425-357754-full` PASS。
- 部署 8421（仅后端，前端未变）：部署前后逐表摘要、只读接口摘要与 settings.json 字节对照见 `archive/engineering/ENG-20261118-002/deploy-batch5-20261119/`。原有表全部不变，仅新增空表 `mcp_tasks`、`mcp_artifacts`；settings.json 未变；接口仅打开详情 `server_now` 时间戳不同。正式库无 MCP 连接，未执行导入/导出任务。
- 待前端集成（等 S3 前端归组完成后做）：设置页 MCP 连接的“允许导入的目录”输入（`import_roots`），以及已交付工具列表补 `import_pdf`、`export`、`cancel_operation`。

## 第五批前端：设置页导入目录与工具清单（2026-11-19，Claude 兼任开发）

- 改动（`929ad45`）：`app/web/src/app/McpSettings.jsx` 连接“编辑”在“整理资料”权限下显示“允许导入的目录”多行框（每行一个本机绝对路径，留空即不能导入），与名称、权限同一次带 `expected_revision` 的 PATCH 保存 `import_roots`；选“读取”时不发送目录（服务端保留原值但不开放 import_pdf）。服务端四条目录校验文案加入可显示白名单。连接卡在整理权限下显示已允许目录或“未设置（不能导入PDF）”。工具清单新增任务工具（export、cancel_operation，两种权限）与导入工具（import_pdf）；顶部交付说明与权限说明改为当前状态（删去“阅读器控制尚未交付”等过时句）。`mcp-settings.css` 加目录框/目录列表样式，`en.json` 同步英文。`tests/mcp-settings.test.mjs` 更新清单数、文案、目录显示和 PATCH 正文，并加 `importRootsFromText` 解析测试。
- 隔离浏览器自测（S3 后源码临时工作树 + 空 `PAPERDESK_DATA`，127.0.0.1:8436）：启用 MCP、新建整理连接后卡片显示“未设置”；填相对路径保存得到“导入目录必须是本机绝对路径”且表单保留；改为隔离目录后保存，卡片显示该目录，协议测试通过并列出 33 个工具含 `paperdesk_import_pdf`；改为“读取”保存后再测，`paperdesk_import_pdf` 与写入工具消失、`paperdesk_export` 仍在，目录行隐藏；再编辑切回整理时框内回显原目录。证据（服务日志、去密钥的连接文件、回归日志）在 `archive/engineering/ENG-20261118-002/settings-ui-20261119/`。未经该界面在隔离库实际导入 PDF（导入流程已由第五批集成脚本覆盖）。
- 回归 `20261119-130832-810367-full` PASS（747 Python／481 JS／MCP）；随 S3 一并部署 8421，部署证据见 ENG-20261117-018“S3 集成与部署”。正式库仍无 MCP 连接，未在正式设置中创建或修改连接。
- 仍未做：翻译任务、批准变更（prepare/commit）、图表图片资源、页面推送与最近操作视图、MCP 手册页；未在真实 AI 客户端验收，未独立 QA。

## 2026-11-19 第六批：AI发起翻译任务（prepare/execute/retry_translation）（Claude 子任务兼任开发）

接续 HOF-20261118-002 及其 2026-11-19 补充（PD-MCP-008/009 按 PM 当日纠正：用户已向 AI 明确要求翻译且连接允许翻译任务时，本机与远程服务均在 prepare 后直接 execute，不需 PaperDesk 预览/Send，不依赖阅读器页面在线）。基线 `118c6f4`，独立 worktree 分支 `worktree-agent-aa399d1cd25590f7c`，源码指纹见本节提交；未推送、未合并；正式 8421 与 `app/data` 未触碰；未改 `SettingsPanel.jsx`、扩展目录与共享文档（角色通信入口、功能状态、工程索引、PRD、手册）。自测不是独立 QA。

### 回执 MSG-20261119-ENG-008（回复 MSG-20261119-PM-005）

MSG-20261119-ENG-008 回复 MSG-20261119-PM-005：ENG 接收 HOF-20261118-002 补充“翻译工具不再等待 PaperDesk Send”，第五批记录中“翻译任务未交付”的阻塞原因已由该纠正解除，本批按修正后的 PD-MCP-008/009 交付 prepare/execute/retry_translation 及连接的“允许AI发起翻译任务”开关；自测结果见下。状态：**未发送，仅共享文件落盘**；未登记到角色通信入口（本子任务不改共享文档，由集成方登记）。

### 实际改动

- **网页翻译执行抽为单一路径（`api/translation.py`，提交 `2396415`）**：原先写在路由闭包里的预览与执行拆成模块函数：`effective_settings`（本次请求的服务/目标语言覆盖与设置指纹）、`translation_plan`（词典/选区/本页/全文的审阅快照，含文字清理、分块、20 万字符等限制）、`plan_units`（快照的每个提供方请求即一个单元）、`send_unit`（唯一的发送/解析，凭据只在此注入）、`save_result`（按快照写入翻译历史）、`record_coverage`、`record_chat`、`remember`。网页 `/api/translation/preview|run`、`/api/ai/preview|run` 改为调用它们，提示文案、HTTP 状态和保存的来源字段不变（既有网页翻译测试全部通过）。`reader_features.save_translation` 新增 `result_id`、`c`（可在调用方事务内以给定结果 ID 写入）。
- **新模块 `backend/integrations/mcp/translations.py`（提交 `826cd22`、`e42e25f`）**：
  - `prepare_translation`：mode 仅 dictionary/translate_selection/translate_page/translate_full。dictionary 与 translate_selection 只收 `source_refs`（经 MCP 写入同一 `_sources` 校验快照，过期 ref 为 CONFLICT）；dictionary 须恰一个 ref、≤8 词且 ≤200 字符；translate_page 只收 `page_range` 且 start=end、在页数内；translate_full 不收任何客户端范围，由服务端展开并回 `source_pages/skipped_pages`。可选 `service`（词典限 microsoft/youdao_dict，其它限翻译服务）与 `target_language`（同设置页格式）。所选服务按本机设置不可用时 `SERVICE_UNAVAILABLE`，不换服务。调用网页同一 `translation_plan` 生成快照，返回实际服务（id/名称/host/本机或远程/模型）、目标语言、来源页、每个请求的完整待发文字（模型另回固定指令）与 15 分钟 `snapshot_token`；不调用任何服务、不写台账。快照只在内存（含密钥，同网页预览），绑定连接。
  - `execute_translation(request_id, snapshot_token)`：同 request_id 重放只读该操作；快照未知/过期/他连接 `SNAPSHOT_EXPIRED`；同一快照仅可执行一次（再用新 request_id 为 CONFLICT `SNAPSHOT_ALREADY_EXECUTED`）；设置在 prepare 后变化为 CONFLICT `SERVICE_CHANGED` 且零外发。通过后建任务（`mcp_operations` status=task + `mcp_tasks` kind=translation + 新表），后台按单元顺序调用网页 `send_unit`，每个单元的结果行（确定性 result_id）与单元状态、批次完成度在同一事务提交；结束时写与网页相同的 chats 记录。本机与远程服务都直接执行，无 Send、不需要阅读器页面。
  - 单元状态 pending→running→succeeded|failed|unknown，另有 reused、not_started。错误分类：401/403 `AUTH_FAILED`、429 `RATE_LIMITED`（可重试）、其它 HTTP `PROVIDER_ERROR`、连接被拒/连接超时 `PROVIDER_UNREACHABLE`（未送达，含本机模型未开）、空/不兼容回包 `INVALID_RESPONSE`、模型截断 `TRUNCATED`（本页/全文的截断段不保存；选区截断沿网页保留不完整译文并标 partial，单元仍记失败）；读超时、写超时、连接中断等可能已送达的情形记 unknown。与网页一致，首个失败即停止，其余单元 not_started。
  - 任务终态：全部成功 succeeded；有失败 failed（error 带首个失败单元，details 含部分结果与 revision）；取消/权限收窄 cancelled；任一单元 unknown 则 `execution_unknown`（ok=true，data.unknown 说明原因，error.details.unknown_units/cause），不自动补发。
  - `retry_translation(request_id, operation_id, expected_revision, scope)`：只对本连接已结束的翻译操作；进行中 CONFLICT `OPERATION_ACTIVE`；revision 不符 CONFLICT 并回 latest_revision。服务/语言/来源继承旧快照（参数不能改），重试时按当前设置重新解析且 endpoint/模型/服务/目标语言须与快照一致，否则 CONFLICT `SERVICE_CHANGED`，不可用则 `SERVICE_UNAVAILABLE`。`failed_units` 只发送 failed/not_started 单元，成功单元以 reused 复用原 result_id 并写入同一批次（批次完成度随之补全）；仅剩 unknown 时 `EXECUTION_UNKNOWN`，全成功时 CONFLICT `NOTHING_TO_RETRY`；已被重试过的操作再 failed_units 为 CONFLICT `ALREADY_RETRIED`（指向较新操作）。`whole_request` 整批重译到新批次；旧操作存在 unknown 单元时拒绝 `CONFIRMATION_REQUIRED`（PRD 要求用户在本机确认可能重复，现无该界面）。返回新 operation_id，结果含 `retry_of`；旧操作结果记 `retried_by`。
  - 取消（沿用 `cancel_operation`）：未开始的任务直接 cancelled 且单元全为 not_started；运行中标 cancelling/cancel_requested，在途单元结束并保留后转 cancelled；在途单元无确认回执则为 execution_unknown。每个单元开始前复核：取消、连接撤销、MCP 关闭、权限降为读取或取消勾选翻译许可，均停止其余单元。PaperDesk 重启时在途单元记 unknown（任务 execution_unknown，reason=INTERRUPTED），未开始单元 not_started。客户端断开不取消任务，重连后按 operation_id 查询。
- **任务通用（`mcp_tasks.py`）**：`TASK_TOOLS` 加三工具、`translation_allowed`；终态加 `execution_unknown`；任务结果与 `get_operation` 增加 `revision`（任务状态内容的哈希，retry 的 expected_revision）；`_stop_reason` 改为按谓词判断连接权限（导入/导出行为不变）。`get_status.limitations` 增 `translation` 段，tasks.statuses 补 cancelling/execution_unknown，`unimplemented` 去掉 translation_execution。
- **连接设置（`mcp_access.py`）**：连接新增布尔 `allow_translation`；POST 可带（默认 false），PATCH 可带（不带=不变，与名称/权限/导入目录同一次 expected_revision 保存），非布尔 400“允许翻译任务的设置不正确”。翻译三工具只对“整理资料”且 `allow_translation=true` 的连接列出与可调用。
- **侧车（`mcp/catalog.mjs`）**：三工具 schema 在调用前拒绝非法组合（dictionary/selection 须 source_refs 且无 page_range、dictionary 恰一 ref、translate_page start=end、translate_full 无范围、retry scope 枚举、伪造 approved/confirmation 字段）；注解 prepare 只读不外联，execute/retry 非只读、幂等、`openWorldHint=true`；task schema kind 加 translation 与 revision；get_operation 输出加 revision；README 更新。新增 `mcp/tests/translations.test.mjs`（npm test）与显式集成脚本 `mcp/tests/realTranslationBackend.mjs`（提交 `3ea6021`，不在 npm test）。`bridge.test`/`stdio.test` 原把 execute_translation 当“未交付名称”示例，改为仍未交付的 commit_change。
- **设置页（`McpSettings.jsx`，提交 `f128927`）**：“编辑”在整理权限下加复选框“允许AI发起翻译任务（…远程服务会收到原文）”，默认不勾，随同一 PATCH 发送 `allow_translation`；选“读取”时不显示也不发送。连接卡在整理权限下显示“翻译任务：已允许AI发起/未允许”；工具清单加“翻译任务工具”；顶部交付说明与权限说明改为当前状态；`en.json`、`mcp-settings.css`、`tests/mcp-settings.test.mjs` 同步。

### 数据与恢复

- 新表 `mcp_translation_tasks`（操作↔批次、无密钥的计划 JSON、retry_of/retried_by）与 `mcp_translation_units`（每单元原文、请求 JSON、状态、result_id、错误），均 `CREATE TABLE IF NOT EXISTS`，外键随论文删除级联；未改任何既有表结构。单元原文与网页翻译记录同类，随 `library.sqlite3` 进入普通备份；对应操作过期（30 天）后在启动时删除。
- `mcp-connections.json` 一次性升级：缺 `allow_translation`（或旧缺 `import_roots`）的连接补 false/[]，写回前先把原文件逐字节保存为 `mcp-connections.before-upgrade-<时间>.json`（0600，与原文件一样含配对密钥）。恢复：停止 PaperDesk，用该副本覆盖 `mcp-connections.json`。旧版本读取新文件时多出的键被忽略（旧校验只查缺失字段）。回退代码：撤销本批提交；新表为增量，残留无害。
- 本批未执行正式数据操作、未部署 8421、未调用任何真实翻译服务。

### 验证

| 检查 | 结果 | 证据 |
|---|---|---|
| 新增 `tests/test_mcp_translations.py`（provider 全为 httpx.MockTransport 进程内替身，计数每次请求；按用户要求测试保持适度） | 19 PASS：权限关闭/读取连接/非布尔设置拒绝且零调用，PATCH 不带保持；旧连接文件一次升级并留 0600 副本；prepare 回完整文字、本机/远程与跳页且零调用、零台账；9 种非法 mode/范围/服务/语言参数；dictionary 短语边界；选区换行清理后经本机模型发送；全文执行一次、无阅读器/Send、写入网页历史；同 request_id、二次执行同快照、list/get_translation 均不增调用；prepare 后设置变化零外发；部分失败（HTTP 500）后 failed_units 只发未成功单元并补全同批次、whole_request 新批次；读超时→execution_unknown 且不补发；在途取消保留已完成结果；取消勾选许可停止其余单元 | 随共同回归 |
| 侧车 `npm test` | 32 PASS（新增 `translations.test.mjs` 3 项：按授权发现、schema 层拒绝 14 种非法参数且不到后端、execution_unknown 作为正常协议结果、重启侧车按 operation_id 轮询） | 随共同回归 |
| `tests/mcp-settings.test.mjs` | 7 PASS（工具清单与说明、卡片翻译状态、复选框默认不勾并随 PATCH 发送、读取权限不显示不发送） | 随共同回归 |
| 共同回归 `20261119-134348-856923-full` | assets/build/python(766)/javascript(481)/mcp(32) 全 PASS，快照一致 | `archive/engineering/ENG-20261118-002/batch6/20261119-134348-856923-full/`（worktree 内 archive） |
| 隔离真实服务 127.0.0.1:8466 + 设置“测试连接”探针 + 官方 SDK stdio + 真实侧车（合成 demo 库；本机模型与 LibreTranslate 兼容服务均为回环替身） | 新建整理连接默认未允许，PATCH 勾选后探针协商 2026-07-28、35 工具含三翻译工具；无阅读器页面（list_readers=0）：选区经本机模型 prepare 零调用、execute 1 次、重放不增；全文经 LibreTranslate 替身第 2 单元 500 → failed [succeeded,failed,not_started] → failed_units → [reused,succeeded,succeeded] 同批次；本机模型全文首单元慢 3 秒时取消 → cancelled [succeeded,not_started,not_started]；关闭并重启侧车后三操作按 ID 查得 succeeded/succeeded/cancelled 且不增调用；网页 `/api/papers/{id}/translations` 列出三批结果；替身共收到 6 次请求；输出不含配对密钥；服务日志无错误 | `batch6/e2e-result.json`、`server.log`、`mcp-connections.redacted.json`、`e2e_harness.py` |

### 未做／限制

- `whole_request` 遇 unknown 单元需“用户在本机确认可能重复”，PaperDesk 尚无该确认界面（属 PD-MCP-010 操作视图范围），目前一律 `CONFIRMATION_REQUIRED`；用户可在网页自行翻译。`get_operation refresh=true` 只重读：结果与单元状态同事务提交，unknown 单元在本地没有可对账的迟到结果。
- 翻译任务不产生 `waiting_user`（按纠正后需求无 Send）；无进度推送，轮询为唯一途径。
- 超时沿用网页的 90 秒（翻译服务）/180 秒（模型）。按用户缩小测试范围的指示，401/429/连接拒绝/截断/重启中断/未开始即取消的分类与处理已实现但未逐项写自动化测试（仅超时与 HTTP 500 有测试）；未真实等待 60 秒超时。
- 远程服务只在 pytest 进程内替身中验证（含 https 固定地址的微软/有道词典）；集成脚本只用回环替身（本机模型与 LibreTranslate 兼容接口）。未调用任何真实提供方。
- execute/retry 若在调用内（1.5 秒）即以 failed/cancelled 结束，按既有侧车约定返回 ok=false，operation_id 在 `error.details.operation_id`。
- 任务与导入/导出共用进程内 2 个工作线程；长翻译占用其一。MCP 翻译与网页一样写 chats 记录。
- 设置页复选框只做了 SSR 与处理函数单测，按用户指示未做浏览器测试；用户手册 MCP 页、FEATURE_STATUS、PRD、工程索引与角色通信入口未改（交集成方）。
- 未部署 8421、未配置真实 AI 客户端、未独立 QA。仍未交付：`prepare_change/commit_change`、图表图片资源、PD-MCP-010 推送与最近操作视图。

- 部署（2026-11-19，集成者 Claude）：与浏览器扩展第一批一并合并到 `codex/paperdesk-layout-structure`，全量回归 `20261119-134636-031600-full` PASS；构建并重启 8421，JS `index-BVvwYA-S.js` 与磁盘一致。部署前后原 28 表指纹与设置文件不变，新增空表 `extension_imports`、`mcp_translation_tasks`、`mcp_translation_units`；正式库无 MCP/扩展连接文件，未发生连接文件升级。备份与指纹在 `archive/engineering/ENG-20261119-006/deploy-20261119/`。
