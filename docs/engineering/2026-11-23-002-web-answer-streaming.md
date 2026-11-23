# ENG-20261123-002：联网回答流式显示与提问字号一致

- 2026-11-23（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的子代理实施，本人缩短一条状态文字，统一全量 QA、部署与文档。开发自测，不是独立 QA。
- 交接：[HOF-20261123-001 r1](../product/2026-11-19-005-product-self-review.md#hof-20261123-001-r1)（PD-AI-001“联网时的流式回答”）。前序：[ENG-20261122-018](2026-11-22-018-ai-streaming.md)（流式与停止）、[ENG-20261122-023](2026-11-22-023-openai-web-search.md)（OpenAI 联网，当时明确联网不流式）。
- 基于 HEAD `58ac2bd`（含 QA 聊天兼任开发的 ENG-20261123-001，非本人改动）。

## 官方资料（2026-11-23 只读，未调用 API）

- OpenAI [Responses 流式事件](https://developers.openai.com/api/reference/resources/responses/streaming-events)：`response.output_text.delta`、`response.output_item.added`／`.done`、`response.web_search_call.in_progress`／`.searching`／`.completed`、`response.output_text.annotation.added`；结束事件 `response.completed`／`response.incomplete`／`response.failed` 带完整 Response；`error` 事件含 `code`、`message`；文档示例中 incomplete／failed 的 `output` 为空。[联网搜索指南](https://developers.openai.com/api/docs/guides/tools-web-search)示例以流式使用 web_search 工具。
- Claude [流式](https://platform.claude.com/docs/en/build-with-claude/streaming)（`web_search_tool_result` 在 `content_block_start` 整块到达，server_tool_use 输入以 `input_json_delta` 流式）、[引用](https://platform.claude.com/docs/en/build-with-claude/citations)（`citations_delta`）、[联网搜索工具](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool)（pause_turn 原样回传）。
- DeepSeek [web tools 指南](https://api-docs.deepseek.com/guides/web_tools) 所有版本连接均被重置（与 2026-11-22 相同），无法读到流式中工具调用、注释和用量的格式，因此 **DeepSeek 联网仍不流式**，并如实提示。

## 改动

- **后端** `translation/streaming.py`：`can_stream(..., web)` 对 Claude 与 OpenAI Responses 预设的联网提问返回真；新增 `ResponsesStream`、`WebMessagesStream` 从流重建与非流式相同形状的完整响应，`web_response()` 以 `stream: true` 发送；服务若返回普通 JSON 则整体读取；流在文档规定的结束事件前中断按连接中断处理，`error` 事件为 `ModelBodyError`；错误状态检查抽成 `_checked` 供新旧路径共用。`service.py`：`send_web_unit(..., sink)` 首次请求与 Claude pause_turn 续传共用一个发送函数（有 sink 时流式），之后的解析（`web_body_error`、`responses_answer`／`model_answer`、`web_usage`、续传上限、`paused`）不变，保存内容与非流式逐字节相同（测试比对）。`asking.py`：`Run` 增加 `on_search`、`searching`、`streamed`，进度接口带出这两项。
- **状态**：流报告搜索进行中时显示“正在联网搜索…”（文字之前或之间）；该回答不流式（`streamed === false`：DeepSeek 联网、其他服务、Ollama /v1）时显示“完成后整段显示…”（本人将子代理的长句缩短，遵循用户对简洁的要求）。不模拟逐字，不关闭搜索，不换模型。
- **停止与未完成**：与不联网相同；停止或中断时保留已收文字为未完成，只搜索未出字时停止则不保存。未完成的联网回答不附来源与搜索次数（与不联网的未完成一致）。
- **字号**：待处理提问原用 `<p class="chat-pending-text">`（pre-wrap），保存后经 Markdown 渲染，字号行高不同；现在待处理提问同样经 `renderText`（阅读器 Markdown）渲染，删除 `.chat-pending-text` 样式。行为变化：单个换行显示为 `<br>`、Markdown 语法在保存前即渲染（与保存后相同）。

## 改动文件

- `app/backend/translation/{streaming.py,service.py,asking.py}`；`app/web/src/reader/{AiChatMessage.jsx,ai-chat.css,aiPendingAsk.js}`、`shared/locales/en.json`。
- 测试：新增 `tests/backend/test_ai_web_streaming.py`（11 项，模拟 SSE；关闭联网流式时其中 9 项失败）、`tests/web/ai-web-streaming-and-message-font.test.mjs`（4 项）；更新 `test_ai_web_search.py`（删去断言旧行为“联网不流式”的一项）、`test_ai_compaction.py`、`ai-streaming.test.mjs`、`ai-compaction-and-bubbles.test.mjs`、`ai-send-feedback-and-footer.test.mjs`。

## 验证

- 子代理：后端 1270 通过（1 跳过）、网页 876/876、`lint-imports` 4 项契约。本人改状态文字后全量 QA `20261123-014717-840658-full` PASS，构建并重启 8421，前端包 `index-CQl_dWFQ.js`；论文 1176、笔记 4026、聊天 269 部署前后不变。没有正式数据写入。
- 未测：真实 OpenAI／Claude／DeepSeek 调用（真实事件顺序、web_search_20260209 动态过滤的代码执行块、真实 `response.incomplete` 内容）；浏览器中计算样式实测（以相同 DOM 与 CSS 扫描代替）；独立 QA。Claude 侧“搜索中”只由名为 web_search 的 server_tool_use 触发。

## 待 PM

1. “完成后整段显示…”的措辞，以及是否对所有不流式的服务显示（当前如此）。
2. DeepSeek 联网在文档可读前保持不流式，或经授权用真实接口探测。
3. 停止或中断的联网回答是否保留已找到的来源（当前不保留，与不联网一致）。

## 追加（2026-11-23）：DeepSeek 联网也流式

- 用户确认 DeepSeek 文档现可读取后要求“接着做”；并指出文档中“使用 deepseek-flash”一句有误，联网**继续对全部 DeepSeek 模型开放**，未限制。上文“DeepSeek 联网仍不流式”及待 PM 第 2 项由此作废。
- 资料：`https://api-docs.deepseek.com/guides/web_tools.md`（2026-11-23 只读；网页版地址重定向）。PaperDesk 用的 Chat Completions：正文与思考在 `delta.content`／`delta.reasoning_content` 流式；工具进度在 choice 上的 `server_tool_event`（`step_reasoning_done`、`call_started`、`call_completed`）；完整 `server_tool_calls` 与 `annotations` 在带 `finish_reason` 的最后一块一次给出；生成失败时最后一块带 `error`、`choices` 为空且无 `[DONE]`；空闲时发 `: keep-alive` 注释。
- 实现（子代理）：`streaming.py` 新增 `WebChatStream`，`can_stream(..., web=True)` 对 OpenAI、Claude、DeepSeek 为真（其他服务仍否）；从流重建与非流式相同的响应，保存内容逐字节相同（测试比对）。任一工具调用（含读取链接、打开网页）进行中显示“正在联网搜索…”。错误块 → 已收文字保存为未完成；无结束标记即断开 → 连接中断；`length` → 截断。**行为变化**：`content_filter`（正文为空）原先显示“模型返回为空或格式不符…”，现在流式与非流式都显示“DeepSeek 拒绝了这个请求；未自动重试…”（`service.web_refusal`，仅联网路径）。请求只在审阅内容上加 `stream: true`，未加 `stream_options`。“完成后整段显示…”只剩其他服务与 Ollama /v1。
- 文件：`backend/translation/{streaming.py,service.py}`、`web/src/reader/aiPendingAsk.js`（仅注释）；测试 `test_ai_web_streaming.py`（DeepSeek 7 项，替换原“不流式”一项）、`test_ai_streaming.py`（改 1 项）。
- 验证：子代理后端 1276 通过（1 跳过）、网页 876、`lint-imports` 4 项契约；全量 QA `20261123-022111-386235-full` PASS 后构建并重启 8421（前端包未变 `index-CQl_dWFQ.js`）；论文 1176、笔记 4026、聊天 277 部署前后不变。没有正式数据写入。
- 未测：真实 DeepSeek 调用；不加 `stream_options` 时流中是否带 `usage` 未见文档——若无，搜索次数按调用种类计数，深度搜索时可能与 `tool_search` 不同；`server_tool_event.call` 的确切结构按字段表推定；浏览器；独立 QA。
