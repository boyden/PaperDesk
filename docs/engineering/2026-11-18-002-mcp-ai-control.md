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

- **新模块 `backend/mcp_readers.py`（ReaderHub）**：阅读器页面（本源同源 Fetch Metadata + Origin 校验、禁带 Authorization）`POST /api/mcp/readers` 注册得 `reader_id` 与本标签令牌（`X-PaperDesk-Reader`），`/state` 上报视口、`/poll` 异步长轮询（25 秒，MCP 关闭时立即返回 `enabled:false`，页面 30 秒后再问）、`/commands/{operation_id}` 提交 `waiting|start|receipt`、`/close`（pagehide 时 keepalive）。阅读器只在内存，在线 = 正在轮询或 35 秒内有联系；一个 Reader 挂载 = 一个 reader_id，换篇/刷新即新 ID。路由由 `mcp_access.install` 注册，app.py 未加路由。
- **命令与台账**：`open_reader/navigate_reader/set_reader_layout` 必带 request_id，写入同一 `mcp_operations`（status=`command`，30 天墓碑规则不变）并在同一事务写新表 `mcp_reader_commands`（`CREATE TABLE IF NOT EXISTS`，由 `mcp_writes.migrate` 建）。状态：`pending`（30 秒内须被页面领取，领取记 `claimed_at`，之后 60 秒内须获准开始）→ `waiting_user`（编辑器有未存草稿，最长 10 分钟）→ `running`（服务端复核连接仍有效、上下文未变后批准开始）→ `succeeded`（仅凭页面回执）| `failed`（`COMMAND_EXPIRED`/`CONTEXT_CHANGED`/`UI_UNAVAILABLE` 标签关闭/`UI_FAILED`/`UI_OPEN_BLOCKED`）| `cancelled`（用户取消或连接撤销/MCP 关闭）| `execution_unknown`（开始后 60 秒无回执；迟到回执更新同一操作为成功并标 `late_receipt`；`get_operation(refresh=true)` 只按页面最新上报状态对账，不重派）。同键重试只读该操作当前状态，同键改载荷 `REQUEST_ID_REUSED`。工具调用即返回 `status:pending/operation_id/expires_at`，AI 轮询 `get_operation`。
- **context_revision** = 哈希(reader_id、paper_id、页码、缩放、左右栏开关、左右宽度、右栏标签)。navigate/layout 须带 `expected_context_revision`，创建时不符即 `CONTEXT_CHANGED`（不入台账）；命令携带 expected 状态，页面应用前再比一次，服务端 start 时第三次比对。用户在途翻页/缩放会使命令失败而不是覆盖用户位置。
- **工具**（两种权限均可用，"读取与阅读器控制"即含）：`list_readers`（注册顺序，无默认目标，不含选区）、`get_reader`（视口/布局/context_revision；仅 `include_selection=true` 返回选区快照：selection_revision、原文、每段在已存页文中按原样或空白宽松匹配出的 `page-text` source_ref——可直接给 create_note，匹配不到为 null 且 `complete:false`，同页多处取第一处并给 `occurrences_on_page`）、`open_reader`（paper_id + page|source_ref；服务器只用操作系统默认浏览器打开本源 `/papers/{短号}[?page=N]` 并附一次性 `mcp_open` 令牌，新标签注册时认领、页面立即从地址栏删除令牌；打不开返回 `UI_OPEN_BLOCKED` 与 reader_url/open_url；不给页码走原 30 天打开策略）、`navigate_reader`（page 或 source_ref 二选一，source_ref 复用 create_note 的同一来源解析，note-source 有区域时定位并闪烁该区域，否则页级）、`set_reader_layout`（patch 白名单 zoom 40–400 或 fit_width=true、left_open/right_open、left_width 180–360、right_width 280–480、right_tab 六选一）。
- **前端**：`web/src/mcpReaderLink.js`（注册/上报/长轮询/逐条串行处理/超时）、`web/src/McpReaderControl.jsx`（hook 与等待提示条），Reader 内仅加 host 适配（复用 `jumpTo`、布局偏好与 `guardEditors`）、`readerReady` 一处调用与一个提示条。MCP 跳页不调用 `markReading`，不写阅读位置/时长/30 天起点（真实浏览器核对 page/read_offset/last_read_at 均未变）；页面以“AI连接已将阅读器移到第 N 页/已调整阅读器布局”提示来源。切换或关闭右栏时走原草稿保护：编辑器三选一给“保存并离开/放弃修改/继续编辑”，同时固定提示条提供“继续执行/取消AI请求”；用户选继续编辑则命令保持 waiting_user，直到再点继续、取消或 10 分钟过期。设置页新增阅读器控制工具组与更新后的交付说明（含英文）。
- **偏好（PD-MCP-004 余项）**：新模块 `backend/mcp_preferences.py`。`get_preferences`（两种权限）只回 translation_provider/translation_target/dictionary_provider/selection_action、可选服务名称与可用性及 revision，不含地址/密钥/模型/数据目录；`update_preferences`（整理权限，带 request_id 与 expected_revision）只收这四字段，经网页同一设置事务校验保存，不触发查询。为此把 `api/settings.py` 中路由内闭包 `settings_read/settings_save_transaction` 提为模块级 `read_settings(ctx)`/`save_settings(ctx, body)`，路由改调它们；app.py 只在 `mcp_access.install` 依赖字典加 `get_settings`/`save_settings` 两个键。设置写在 settings.json，台账行随后在 SQLite 提交，二者不是同一事务（极端情况下设置已存而台账未写，重试会以 CONFLICT 提示重读）。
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
