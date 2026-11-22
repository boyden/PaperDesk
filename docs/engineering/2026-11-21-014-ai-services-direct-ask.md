# ENG-20261121-014：AI 服务（DeepSeek / OpenAI / Claude / Ollama / 其他服务）、模型菜单单行向下、普通提问直接发送

- 2026-11-21（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的子代理实施，本人统一全量 QA、部署和文档。均为开发自测，不是独立 QA。
- 交接：
  - [HOF-20261121-011 r4](../product/2026-11-19-005-product-self-review.md#hof-20261121-011-r4)（模型菜单向下与单行选项）
  - [HOF-20261121-012 r1–r3](../product/2026-11-19-005-product-self-review.md#hof-20261121-012-r1)（服务名称、DeepSeek 多模型、OpenAI 与 Claude）
  - [HOF-20261121-013 r1](../product/2026-11-19-005-product-self-review.md#hof-20261121-013-r1)（普通提问简化发送与快捷键）
- 用户在本聊天中的决定：Claude 以纯 HTTP（现有 httpx）接入，不引入 Anthropic SDK（PaperDesk 使用 Python 3.9，SDK 1.x 需 3.10+）。
- 前序：[ENG-20261121-012](2026-11-21-012-ai-full-text-and-date-column.md)、[ENG-20261121-013](2026-11-21-013-ai-answer-delete-model-picker.md)。

## 服务与设置（HOF-012）

- 服务顺序与名称：DeepSeek、OpenAI、Claude、Ollama、其他服务（原兼容接口，存储 ID 仍为 `compatible`，地址、模型、密钥、窗口不变）。OpenAI 与 Claude 使用固定官方地址、模型下拉和 `model_profiles` 中各自的密钥；切换服务不发请求（有测试）。无迁移代码，已有值按原样读取；测试覆盖用户实际的 Ollama `qwen3-vl:4b`（含 `context_chars`）读回不变且不改写文件，以及指向 api.openai.com 的“其他服务”保持不变。新安装默认 DeepSeek `deepseek-flash`。设置页云服务模型下拉如“Claude Opus 5.5 · claude-opus-5-5”，不在列表中的已保存模型仍可选。
- **Claude**：纯 httpx `POST https://api.anthropic.com/v1/messages`，头部 `x-api-key`、`anthropic-version: 2026-10-21`、`content-type`；正文 `{model, max_tokens: 8192, system, messages:[一条 user]}`，不发送 temperature/top_p/top_k、不预填；图表时图片块在文字块前。响应只取 `type=="text"` 块（忽略 thinking 块）；`stop_reason: max_tokens` 标为截断；`refusal` 显示“Claude 拒绝了这个请求（类别：…）；未自动重试…”；错误显示服务原文（密钥打码）并按 401/403/413/429/5xx/529 提示，不重发。模型 `claude-opus-5-5`（默认）、`claude-sonnet-5-5`、`claude-haiku-5-5`，窗口均 1,000,000（来源：Anthropic 官方 API 参考）。不调用 count_tokens（发送前不把论文发给 Anthropic）；估算对 Claude 乘 1.25，预览方法说明注明 Claude 分词不同。翻译选“当前 AI 服务”且服务为 Claude 时同样走 Messages API（有测试）。
- **OpenAI**：子代理于 2026-11-21 用 WebFetch 读取官方页面 `developers.openai.com/api/docs/models`（platform.openai.com 跳转至此）、四个模型页、Chat Completions 参考与推理指南：模型 `gpt-6.2-astra`（页面建议不确定时使用）、`gpt-6.2-sol`、`gpt-6.1-terra`、`gpt-6-luna`，上下文 1,050,000、最大输入 922,000、最大输出 128,000，均支持 `v1/chat/completions` 与图片输入。默认 `gpt-6.2-astra`；窗口预设取最大输入 922,000；使用 `max_completion_tokens`（`max_tokens` 已弃用），不发送 temperature 与 `reasoning_effort`；回答预留 25,000（推理指南建议至少 25,000）。未能核实：astra/sol 是否接受 temperature 或 effort “low”；Chat Completions base64 图片的确切写法（按文档使用 `data:image/png;base64,…`，未验证）。
- DeepSeek 官方文档仍连接被重置（WebFetch 两次 ECONNRESET；内置浏览器导航被拒绝或失败），DeepSeek 预设沿用 ENG-012，未直接核实。
- **远程等待时间**：远程提问 300 秒 + 每 1,000 输入 token 1 秒，最多 1,200 秒，不自动重发；本机 Ollama 规则不变。

## 模型菜单（HOF-011 r4）

- 每项一行（30px）简称：“DeepSeek Flash/Pro”“GPT-6.2 Astra”“Claude Opus 5.5”“Ollama”“其他服务”；当前项打勾，不可用项带提示图标；服务、模型 ID、地址只在悬停/聚焦和无障碍名称中，无常驻副行；简称冲突时两项都加服务名。修复一次 Esc 在悬停提示显示时不能关闭菜单的问题（窗口级捕获监听）。
- 位置规则：整个菜单放得下时向下；否则上方放得下时向上；都放不下时取空间较大一侧并在框内滚动。**待用户/PM 确认**：有聊天记录时输入框靠下，菜单常会向上打开（浏览器 800px 高、按钮底部 619px 时下方仅 170px，菜单 252px）；如要求始终向下（菜单需滚动且“管理模型…”可能被遮住），`modelMenuPosition` 改一行即可。

## 普通提问直接发送（HOF-013）

- 发送按钮或 Enter：先预览、随即 `/api/ai/run {action:'ask'}`，无弹窗；运行使用规划好的范围、模型和预算。后端把非图表提问标为 `direct`，必须带 `action:'ask'`，只带 token 或 `approval:'Send'` 返回 403；图表提问仍须预览并 Send、拒绝 `ask`；翻译不变。
- Shift+Enter 换行；输入法组合中的 Enter（`isComposing` / keyCode 229）与按键自动重复不发送；以引用防止重复发送；输入为空、请求进行中或所选模型未配置时不能发送。
- 超出容量：输入框上方内联 `AiScopePrompt`，一行提示“全文超出当前模型的容量，请选择章节或页码范围后发送。”、章节复选框、页码范围、“将发送 x/N 页”与“按此范围发送”；不显示 token 或窗口。`UserRequestPreview` 中原范围选择与历史勾选移除。
- **待用户/PM 确认**：此前每次默认附带最近 6 轮对话（预览中可取消）；预览移除后按 PD-AI-001“历史只在用户选择时发送”，输入框底部新增“附带最近的对话”开关（`aria-pressed`，有消息后显示），默认关闭，关闭时发送 `history_ids: []`。因此追问默认不带上文，需要时打开开关。
- 文案：输入框占位“就全文提问；Enter 发送，Shift+Enter 换行”（有选区时“就所选内容提问…”）；设置隐私行“AI 提问点发送或按 Enter 即发出，远程服务按用量计费；密钥只保存在本机。”；超限提示改为“…后再发送”；`LABELS['compatible']` 改为“其他服务”（回答末尾和历史标签中可见）。

## 改动文件

- 后端 `translation/{transports,budget,assistant,plans,service,model_choice}.py`；网页 `reader/{AiModelPicker.jsx,ReaderPage.jsx,ai-chat.css}`、新增 `reader/AiScopePrompt.jsx`、`reader/questionKeys.js`，`settings/ModelSettings.jsx`，`shared/{requestPreviewActions.js,apiErrorMessage.js,locales/en.json}`，`translation/{UserRequestPreview.jsx,assistantPreviewModel.js,request-preview.css}`。
- 测试：新增 `tests/backend/test_cloud_services_and_direct_ask.py`（22 项）、`tests/web/ai-direct-ask.test.mjs`（6 项），并更新相关测试。

## 验证

- 后端 1033 项、网页 761/761、`lint-imports` 4 项契约（子代理）；全量 QA `20261121-231627-866093-full` PASS（6 步）。
- 构建并重启 8421 `index-BztO2fMO.js`。部署前后论文 1174 篇、笔记 4026 条。
- 子代理临时实例浏览器检查（合成 8 页 PDF、合成非密钥、未调用任何远程 API 或真实 Ollama）：设置页服务恰为五项；Claude 三个模型与 1,000,000 窗口；右栏 280px 时菜单在按钮下方打开（180×252，8 项各 30px，焦点在当前项）；Shift+Enter 换行、输入法 Enter 与重复按键 0 请求、Enter 恰好 1 次预览 + 1 次运行、同时两次 Enter 加一次点击仍只多一对；超限内联提示列出 4 章与 1–4 页并按所选范围发送；本机模拟模型无弹窗、回答末尾显示回答模型与“已发送全文 8/8 页”。
- **正式库与设置的变化（非本人操作）**：部署时发现正式设置已在 22:24:42 由浏览器经 `PUT /api/settings` 改为 DeepSeek `deepseek-flash` 并保存了 API 密钥，原 Ollama 设置保留在 `model_profiles.ollama`、翻译仍为微软；另有一次浏览器发起的 `DELETE /api/papers/cf4cdcb8…/chats/8f42f69a…`（Cell 论文的一条回答），聊天由 166 条变为 165 条。本人和子代理未在该时段保存设置或删除回答（子代理均用临时数据目录，本人浏览器操作只读）。用户已确认两者均为本人操作（“Yes, that was me”），无需恢复。
- 未测：真实 OpenAI/Claude/DeepSeek 调用、真实输入法、触屏、读屏、英文界面浏览器检查、极小视口菜单；独立 QA。
