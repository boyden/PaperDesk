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
