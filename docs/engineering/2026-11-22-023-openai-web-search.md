# ENG-20261122-023：OpenAI 联网搜索（Responses API）

- 2026-11-22（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的子代理实施，本人统一全量 QA、部署与文档。开发自测，不是独立 QA。
- 交接：[HOF-20261122-026 r1](../product/2026-11-19-005-product-self-review.md#hof-20261122-026-r1)（PD-AI-001）。前序：[ENG-20261122-002](2026-11-22-002-ai-web-search.md)、[-014](2026-11-22-014-model-list-and-reasoning-effort.md)、[-018](2026-11-22-018-ai-streaming.md)。

## 官方资料（2026-11-22 只读，未调用 API）

- 四个预设模型页（[gpt-6.1-terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)、[gpt-6.2-astra](https://developers.openai.com/api/docs/models/gpt-6.2-astra)、[gpt-6.2-sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol)、[gpt-6-luna](https://developers.openai.com/api/docs/models/gpt-6-luna)）都列出 `web_search` 工具“使用 Responses API 时”；Terra 页说明工具调用需 Responses API。
- [联网搜索指南](https://developers.openai.com/api/docs/guides/tools-web-search)：Chat Completions 只有专用搜索模型能搜索，这四个都不行；工具为 `{"type":"web_search"}`（`web_search_preview` 为旧版）；返回 `web_search_call`（action `search`／`open_page`／`find_in_page`）与 `message` → `output_text` 及 `url_citation` 注释；引用须可点击；**联网搜索上下文窗口限 128k**。
- [价格](https://developers.openai.com/api/docs/pricing)：联网搜索按调用次数计费，搜索内容按模型用量计费。[Responses 参考](https://developers.openai.com/api/reference/resources/responses/methods/create)：`instructions`、`input`、`max_output_tokens`（含推理）、`reasoning.effort`；状态 completed／failed／in_progress／cancelled／queued／incomplete；`output_text` 是 SDK 帮助属性，不在线上响应中。

## 实现

- **开关打开、OpenAI**：发往 `<base>/responses`：`{model, instructions: 系统提示（含联网说明）, input: [{role:user, content: 相同用户文字}], max_output_tokens: 相同预留, tools: [{type:"web_search"}], reasoning: {effort}}`；服务默认强度时不发 `reasoning`；不发 temperature、`tool_choice`、`store`、`include`，不发位置等选项。**开关关闭**：与之前完全相同的 Chat Completions 请求（测试断言）。
- **上下文**：联网提问按 `min(模型窗口, 128000)`（`web_window`）规划，长论文按现有规则压缩；摘要请求仍走 Chat Completions 且不带工具。
- **解析**：回答取 `output_text` 部分（多个 message 以空行连接）；来源取 `url_citation`，去重、仅 http(s)、最多 10 条，同一 `### 来源` 格式；无引用时列出调用返回的网址；搜索次数 = action 为 `search` 的调用（计费），`open_page` 记为“读取网页 N 次”，`find_in_page` 不计；页脚“联网搜索 N 次”（含 0）；失败调用列为“- 搜索出错：failed”。
- **错误**：200 中带 `error` 或状态 failed／cancelled →“生成回答时返回错误…”（密钥打码）；因 `max_output_tokens` 未完成 → 保留回答并注明截断，无文字时“用完了输出上限”；其他未完成原因 →“回答未完成（原因）”；拒绝 →“OpenAI 拒绝了这个请求”（`refusal_message` 按服务）；未知结构 →“…（OpenAI Responses API）”；HTTP 错误沿用分类提示。联网提问不流式（ENG-018 规则），取消与其他服务相同。
- **范围**：只有四个预设模型支持（按模型判断，`web_search_supported(provider, model)`、`model_choice` 菜单按模型显示）；账户中的其他 OpenAI 模型开启联网时被拒绝并说明“请关闭联网搜索或换用支持联网搜索的模型”。设置页费用说明已是通用句“联网搜索会使回答更慢，部分服务另按搜索次数计费；价格以服务商当前说明为准。”（HOF-20261122-009），对 OpenAI 准确，未改，新增测试确认选 OpenAI 时显示。不改变已存模型、强度与设置。

## 改动文件

- `translation/transports.py`（OpenAI 条目 `web_search` 列表、`web_api: 'responses'`、`web_window: 128000`；`responses_web`、`model_endpoint`、`model_request` 与 `web_usage` 的 Responses 分支、`web_tools`、`responses_answer`）、`service.py`（`send_web_unit`）、`assistant.py`（按模型判断、128k 上限）、`model_choice.py`；网页 `reader/aiWebSearch.js`（仅注释）。
- 测试：`test_ai_web_search.py`（改 2 项、新增 9 项，其中失败用例 7 组参数，单独 33 项通过）、`ai-web-search.test.mjs`、`model-services.test.mjs`。

## 验证

- 子代理：模拟传输与合成密钥；网页 872/872，`lint-imports` 4 项契约。全量 QA `20261122-232714-210616-full` PASS 后重启 8421；部署后设置接口四个 OpenAI 模型 `web_search: true`；用户当前设置 OpenAI `gpt-6.1-terra`、强度 medium 未变。
- 未测：真实 OpenAI 调用（账户是否有联网搜索、强度 none 与联网能否同用、128k 实际作用、`incomplete_details.reason` 取值）；浏览器；独立 QA。没有正式数据操作。

## 待 PM

1. 设置页费用句是否点名 OpenAI、Claude，或说明搜索内容也按模型用量计费。
2. Responses API 默认保存响应；是否发送 `store: false`（未加，与 Chat Completions 路径一致）。
3. 128k 按整个请求窗口理解（开启联网时长论文会压缩），是否确认或需真实接口核对。
4. 预设之外的 OpenAI 账户模型不支持联网（显示不可用）是否为预期。
