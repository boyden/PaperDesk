# ENG-20261123-003：所有支持联网的模型、阅读器强度菜单去掉 Default

- 2026-11-23（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的子代理实施，本人统一全量 QA、部署与文档。开发自测，不是独立 QA。
- 交接：[HOF-20261123-002 r1](../product/2026-11-19-005-product-self-review.md#hof-20261123-002-r1)（所有支持联网的模型）、[HOF-20261123-003 r1](../product/2026-11-19-005-product-self-review.md#hof-20261123-003-r1)（移除强度菜单 Default）；PD-AI-001、PD-NET-003。前序：[ENG-20261122-023](2026-11-22-023-openai-web-search.md)、[ENG-20261123-002](2026-11-23-002-web-answer-streaming.md)、[ENG-20261122-014](2026-11-22-014-model-list-and-reasoning-effort.md)。

## 能力依据（官方文档 2026-11-23 只读，未调用 API）

- **OpenAI**（Responses API `web_search`）：逐个模型页 `developers.openai.com/api/docs/models/<id>.md` 的“Responses API 支持的工具”、`/api/docs/models/all`、`/api/docs/guides/tools-web-search.md`。支持：gpt-6.2-astra／sol、gpt-6.1-terra／sol、gpt-6-luna／astra／sol、gpt-5.6（及 sol／terra／luna）、gpt-5.5（含 pro）、gpt-5.4（含 pro／mini）、gpt-5.2（含 pro）、chat-latest、gpt-6-cyber、gpt-5.6-cyber、gpt-oss-120b／20b；仍在服务的已弃用模型 gpt-5.4-nano、gpt-5.3-codex、gpt-5.1、gpt-5（含 mini／nano／pro）、o3、o3-pro、gpt-4.1（含 mini）、gpt-4o（含 mini）。日期快照只在模型页逐字列出时纳入，不按前缀推断。不支持：gpt-4.1-nano，及已停用的 o4-mini、gpt-5.1-codex、gpt-4o-2024-05-13。
- **Claude**（Messages API 服务器工具；`platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool.md` 的支持模型表）：Fable 5／5.1／5.2、Mythos（含 preview）、Opus 5.5／5／4.8／4.7／4.6、Sonnet 5.5／5／4.6、Haiku 5.5、4.5 系列日期版及其短别名（`model-ids-and-versions.md`）。工具版本：4.6 及以后与 Mythos 用 `web_search_20260209`（动态过滤，文档要求 Claude 4.6+），4.5 系列与 Haiku 5.5 用 `web_search_20250305`。**行为变化**：旧规则“名称含 haiku 用基础版，否则动态”会给 4.5 系列发动态过滤，现在按表决定。
- **DeepSeek**（Chat Completions `deepseek_web_search`／`deepseek_read_url`）：全部模型（含 Pro 及账户中的其他模型）保持开放。`guides/web_tools.md` 写“Use the deepseek-flash model”，用户 2026-11-23 明确表示该句有误，代码注释记明依据为用户说明；未混用另一套 Responses API `web_search` 工具。PM 交接中“Web Tools 要求 Flash”的前提因此不采用。
- **Ollama、其他服务**：不提供联网。

## 改动

- `translation/transports.py`：去掉服务级 `web_search` 标记，新增 `WEB_SEARCH_MODELS`（支持／不支持名单及来源）、`CLAUDE_WEB_DYNAMIC`、`WEB_SEARCH_ALL_MODELS={'deepseek'}`、`web_search_capability()`（supported／unsupported／unknown）与 `web_search_reason()`；`web_search_supported()` 查表；`web_tools` 按表选 Claude 工具版本。不在表中的账户模型为“未确认此模型支持联网搜索”，不虚称支持；确认不支持为“当前模型不支持联网搜索”。开启联网发送时拒绝并说明“…，请关闭联网搜索或换用支持联网搜索的模型”（`assistant.py`）；不换模型、不改已存设置。
- `model_choice.py`：菜单每项带 `web_search` 与 `web_search_reason`，与请求检查同一函数；网页 `aiWebSearch.js` 显示该原因。新启用的 OpenAI／Claude 模型沿用 ENG-20261123-002 的联网流式。
- **强度菜单**（`AiModelPicker.jsx`、`aiModelChoice.js`）：删去“默认／Default”项，只列模型实际支持的档位，“不推理”为独立档位；已存空值或未知值不打勾，按钮只显示模型名（原为“· 默认”）；请求语义不变（空值不发送强度）；模型设置页与 `effortLabel` 未改。
- 测试：新增 `tests/backend/test_ai_web_capability.py`；更新 `test_ai_web_search.py`（gpt-5-mini 现为支持，不支持用例改用 gpt-4.1-nano）、`tests/web/ai-reasoning-effort.test.mjs`、`tests/web/ai-web-search.test.mjs`；en.json 新增原因英文。

## 验证

- 子代理：后端 1286 通过（1 跳过）、网页 877、`lint-imports` 4 项契约。全量 QA `20261123-025409-939699-full` PASS 后构建并重启 8421，前端包 `index-B1mXSxcA.js`；论文 1176、笔记 4026、聊天 277 部署前后不变；用户设置仍为 OpenAI `gpt-6.1-terra`、强度 medium。没有正式数据写入。
- 未测：真实账户（能力表未经真实接口确认）；浏览器中菜单的键盘、窄栏、重新打开；独立 QA。

## 待 PM

1. Pro 系列、gpt-5.6-cyber、gpt-5.3-codex、gpt-oss-* 只支持 Responses：开联网可用，关联网时普通提问仍走 Chat Completions 并显示服务的真实错误；普通提问是否也改走 Responses。
2. Haiku 5.5 是否改用动态过滤版 `web_search_20260209`（目前保持基础版，避免未经要求的变化）。
3. 用户点“刷新模型列表”时是否记录 Anthropic Models API 返回的 `capabilities.server_tools.web_search.supported`，使未知的 Claude 账户模型无需试探即可判断。
4. 已停用的 OpenAI 模型目前显示“当前模型不支持联网搜索”，是否需要单独的“已停用”提示。
5. gpt-5 仅在强度高于 `minimal` 时搜索；账户模型无强度控制，不发送强度。
