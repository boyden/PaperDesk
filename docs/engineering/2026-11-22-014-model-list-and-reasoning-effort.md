# ENG-20261122-014：模型列表完整显示、推理强度与新默认

- 日期与时区：2026-11-22，America/New_York。
- 维护人／角色：开发工程师（Claude 开发聊天派出的子代理实施，本人统一全量 QA、部署与文档；开发自测，不是独立 QA）。
- 任务来源与目标：PM 交接 [HOF-20261122-017 r1](../product/2026-11-19-005-product-self-review.md#hof-20261122-017-r1)（模型可选项太少）、[HOF-20261122-018 r1](../product/2026-11-19-005-product-self-review.md#hof-20261122-018-r1)（默认 Terra Medium 与推理强度）、[HOF-20261122-019 r1](../product/2026-11-19-005-product-self-review.md#hof-20261122-019-r1) 前半（各服务首选默认强度）。HOF-019 后半（AI 页查词记录分离）由同一开发聊天的另一子代理实施，见 [ENG-20261122-015](2026-11-22-015-chat-kinds.md)。
- 关联需求：[PD-NET-003](../PRODUCT_PROMPT.md#pd-net-003) 推理强度与默认、[PD-AI-001](../PRODUCT_PROMPT.md#pd-ai-001) 模型选择。
- 通信入口：固定 `docs/COMMUNICATION.md`；未登记 MSG、未发送消息。
- 工作状态：已实现、已自测、已部署 8421（见“部署”）；未做浏览器检查、未调用真实模型 API。
- 版本身份：基于 HEAD `2151820` 的混合工作区（另一子代理同时修改 chats 存储/筛选：`assistant.py` 的 conversation_turns、`service.py` 的 record_chat、`asking.py`、相关测试）。本人文件 sha256 前 12 位：transports.py `7c255587c917`、model_choice.py `ced71c2d4e95`、budget.py `d8180c8d1a15`、settings/service.py `182d0c97e24b`、ModelSettings.jsx `9440e3b3055b`、AiModelPicker.jsx `ac105257b044`、aiModelChoice.js `0226f7a06217`、shared/modelEffort.js `9497bfc7bcd1`。

## 官方资料核对（2026-11-22，只读文档，未调用 API）

| 服务 | 来源 | 结论与实现 |
|---|---|---|
| OpenAI | [gpt-6.1-terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)、[gpt-6-luna](https://developers.openai.com/api/docs/models/gpt-6-luna)、[gpt-6.2-astra](https://developers.openai.com/api/docs/models/gpt-6.2-astra)、[gpt-6.2-sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol)、[推理指南](https://developers.openai.com/api/docs/guides/reasoning)、[Using GPT-6.2](https://developers.openai.com/api/docs/guides/latest-model)、Chat Completions 参考 | Terra、Luna：none/low/medium(默认)/high/xhigh/max。Astra、Sol 页只写拒绝 none；GPT-6.2 指南建议从 medium 起、none/minimal 改用 low，提到更高强度——提供 low/medium/high，xhigh/max 未确认故不提供。参数 `reasoning_effort`；`max_completion_tokens` 含推理 token。模型 ID、窗口 922,000 输入/128K 输出与现有预设一致，未改。 |
| Claude | 随附 Claude API 参考（models.md、model-migration.md） | Opus 5.5 / Sonnet 5.5 / Haiku 5.5 均支持 low/medium/high/xhigh/max（API 默认 Opus medium、Sonnet high、Haiku medium）；`output_config: {effort}`；thinking 为自适应且默认开启（Opus 5.5 不能关闭），不发送 `thinking` 字段；thinking 计入 max_tokens，xhigh/max 要求 max_tokens ≥ 64,000。platform.claude.com effort 页未单独抓取。 |
| DeepSeek | `api-docs.deepseek.com` 页面直接访问均 ECONNRESET（WebFetch 与 curl），改用该域名站内搜索摘要：[Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode/)、[Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/) | deepseek-flash / deepseek-v4-pro 默认开启思考；`reasoning_effort` none 关闭思考，low/high/max 三档（默认 high），minimal→low、medium/xhigh→high、ultra→max；`thinking: {type}` 优先于 reasoning_effort 决定模式；思考模式默认输出上限 64K、max 时 128K。Chat Completions 是否把推理计入 max_tokens 未见明文（Responses/Messages 接口明确计入）。**未能逐字核对原页面**。 |
| Ollama / 其他服务 | — | 无可信能力：不显示、不发送强度。 |

## 实际实施

| 本人改动与原因 | 文件或入口 | 行为结果 |
|---|---|---|
| 每服务每模型强度表 `efforts`、首选强度 `effort`、列表接口 `list_models`；OpenAI 预设模型改 `gpt-6.1-terra`，Claude 预设改 `claude-sonnet-5-5`（仅影响首次选择未保存配置的服务）；`effort_fields` 按协议生成字段：OpenAI `reasoning_effort`，Claude `output_config.effort`，DeepSeek none→`thinking:{type:disabled}`，其他→`thinking:{type:enabled}`+`reasoning_effort`；`''`（服务默认）不发送；不支持值报错不替换；`model_request(effort=)` 仅 AI 提问传入，翻译不变；新安装默认 `NEW_INSTALL_MODEL` = OpenAI Terra + medium；回答前耗尽输出上限抛 `ModelOutputExhausted` | `app/backend/translation/transports.py` | 新安装 Terra · Medium 显式发送；已有文件无 `reasoning_effort` 则保持不发送 |
| 新安装注释；已有设置不注入强度 | `app/backend/context.py` | 读取不改写文件 |
| `reasoning_effort` 进入设置字段；读出时缺省为 `''`；切换服务时离开的服务连同其强度存入 profile（未设置保持未设置），首次选择用服务首选强度，已存服务用其自身；仅当改服务/模型/强度时校验强度是否为该模型支持值 | `app/backend/settings/service.py` | DeepSeek medium 被拒；Ollama 不能设强度 |
| 选择器条目带 `efforts`/`effort`；`model_choice` 可带 `effort`，只接受该条目支持值；返回的设置带所选强度 | `app/backend/translation/model_choice.py` | 阅读器临时选择，仅对该次提问 |
| `answer_reserve`：OpenAI 25,000（xhigh/max 64,000），Claude 32,000（xhigh/max 64,000），DeepSeek 思考型模型 32,768（max 65,536，关闭思考 8,192），其他 8,192；翻译仍用 `output_reserve` | `app/backend/translation/budget.py` | 推理留出输出余量；压缩摘要的 output_extra 随之增加 |
| 最终回答与压缩摘要都通过 `model_call` 发送相同强度；回答页脚模型名后加强度（如 “GPT-6.1 Terra · Medium”）；预览 `model_choice`、`review` 记录 effort | `app/backend/translation/assistant.py`（仅本人行） | 快照记录实际发送的模型与强度 |
| 输出上限在回答前耗尽时给真实原因；xhigh/max 等待多 5 分钟（上限不变）；`account_models` 刷新模型列表（GET `<url>/models`，Claude 加 `limit=1000`，OpenAI 排除图像/音频/实时/嵌入等非对话模型 ID，合并预设并标注 preset/account，失败用 request_failure 显示真实错误、密钥打码） | `app/backend/translation/service.py`、`asking.py`（仅本人行）、`routes.py` 新增 `POST /api/ai/models/refresh` | 仅点击时请求 |
| 设置页：模型旁“推理强度”选择（服务默认 + 该模型支持值，未知旧值照显），随唯一保存提交；模型下拉分“常用模型/账户中的其他模型”，显示全部预设不按当前值过滤，提供“自定义模型 ID…”（无浏览器历史联想的输入框），“刷新模型列表”仅点击、需已保存密钥、失败保留原值 | `app/web/src/settings/ModelSettings.jsx`、`settings-pages.css` | |
| 输入框按钮“模型 · 强度”；同一菜单先列模型，再一行强度（默认/各档）；每个模型在本阅读器记住所选强度，仅内存；选择不发请求 | `app/web/src/reader/AiModelPicker.jsx`、`aiModelChoice.js`、`ai-chat.css`；ReaderPage.jsx 未改 | |
| 强度名称统一 | 新增 `app/web/src/shared/modelEffort.js`；`UserRequestPreview.jsx` 显示强度；`en.json` 末尾 14 条 | |
| 测试 | 新增 `app/tests/backend/test_ai_reasoning_effort.py`（18）、`app/tests/web/ai-reasoning-effort.test.mjs`（8）；更新 `test_ai_full_text_budget.py`（deepseek_with_key 显式选 DeepSeek+服务默认、新安装断言）、`test_cloud_services_and_direct_ask.py`、`test_model_services.py`、`test_ai_answer_delete_and_model_choice.py`、`tests/web/model-services.test.mjs`、`ai-answer-delete-and-model-picker.test.mjs` | |

HOF-017 原因：静态源码中 OpenAI 已是 `<select>`；截图里的 “Model name” 文本框只出现在无预设的服务（其他服务/Ollama）或旧构建，普通 `<input>` 无 `autocomplete="off"` 时浏览器的表单历史只列出与当前值匹配的项，于是只见 `gpt-6.2-astra`。截图对应构建未核实。修复：所有云服务始终用列出全部预设的下拉，自定义 ID 与无预设服务的输入框关闭浏览器联想。

## 验证与证据

| 命令 | 环境 | 结果 |
|---|---|---|
| `cd app && .venv/bin/python -m pytest tests/backend -q` | 临时设置文件、模拟传输 | 1171 passed, 1 skipped |
| `cd app && node --test tests/web/*.test.mjs tests/extension/*.test.mjs` | Node | 946 pass, 0 fail |
| `cd app && .venv/bin/lint-imports` | — | 4 kept, 0 broken |
| 浏览器目视检查 | — | NOT_RUN（未构建、未起临时实例） |
| 真实 OpenAI/Claude/DeepSeek 请求 | — | NOT_RUN（未授权） |

## 数据、备份与恢复

实施时未触碰 `app/data`、正式设置或密钥。已有设置文件读取时不改写；无 `reasoning_effort` 的旧文件保持服务默认（不发送参数）。回退：撤销上述文件改动即可，设置文件中新增的 `reasoning_effort` 字段旧代码会忽略。

## 部署

- 与 ENG-20261122-013 追加、ENG-20261122-015 一起：全量 QA PASS 后构建并重启 8421 `index-BuQ2CGSj.js`。部署后正式设置接口：服务 OpenAI、模型 `gpt-6.2-astra`、`reasoning_effort` 为空（服务默认，不发送参数），即用户已有选择不变；翻译来源 microsoft 不变。

## 限制与下一步

- DeepSeek 资料为站内搜索摘要，未能打开原页逐字核对；Chat Completions 推理是否计入 max_tokens 未明示，按计入保守预留。
- Astra/Sol 是否支持 xhigh/max 未确认，未提供。
- 已有 Claude 用户的回答上限由 8,192 提高到 32,000、DeepSeek Flash/Pro（思考默认开启）由 8,192 提高到 32,768（仅 AI 提问，翻译不变）；属于请求变化而非设置变化，需 PM 知悉。
- 压缩摘要沿用本次提问的强度（PD-NET-003 要求一致传递），Max 时多次摘要成本更高；如需摘要固定低强度需 PM 决定。
- OpenAI 刷新列表的非对话模型过滤为 ID 关键词启发式；账户专有模型无可信窗口时仍需手填窗口，无强度控制。
- 刷新列表仅在设置页内存中，不保存、不进入阅读器菜单。
- QA：按 HOF-018/019 第 2 项独立验证；需要固定候选后提测。

## 协作与交接

- 本次接收：HOF-20261122-017 r1、HOF-20261122-018 r1、HOF-20261122-019 r1（前半）；回执 MSG-20261122-ENG-010。
- 交产品经理：上述请求上限变化、压缩摘要强度、Astra/Sol 档位范围、DeepSeek 资料未逐字核对。
- 交测试工程师：待固定候选。
