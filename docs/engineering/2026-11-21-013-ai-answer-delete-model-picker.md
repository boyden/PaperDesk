# ENG-20261121-013：删除单条阅读助手回答、AI 输入框模型选择；AI 正文去版面空格、本机 Ollama 等待时间与断连提示；本机实测

- 2026-11-21（America/New_York）；开发工程师（Claude 开发聊天）。删除与模型选择由本聊天派出的子代理实施；正文去空格由本人实测发现后交子代理实施；Ollama 等待时间与断连提示由本人实施；本人统一全量 QA、部署和本机实测。均为开发自测，不是独立 QA。
- 交接：
  - [HOF-20261121-010 r1](../product/2026-11-19-005-product-self-review.md)（删除单条阅读助手回答）
  - [HOF-20261121-011 r1–r3](../product/2026-11-19-005-product-self-review.md#hof-20261121-011-r1)（AI 输入框模型选择、简称、完整显示 DeepSeek）
- 用户要求：同时核实“AI read 是否真的可以了”。
- 前序：[ENG-20261121-012](2026-11-21-012-ai-full-text-and-date-column.md)。

## 删除单条回答（HOF-010）

- 存储为现有 `chats` 表，无结构变更。新接口 `DELETE /api/papers/{pid}/chats/{cid}`（`assistant.delete_answer`）：在库锁内只删除 `paper_id`、`id` 匹配且 `role='assistant'` 的一行；论文不存在 404，ID 不存在或属于其他论文 404“这条回答已不存在，请刷新聊天记录”，指向用户问题 400，成功返回 `{ok, id}`。
- 预览失效：删除时丢弃勾选了该回答的已记住预览（运行得到原有“预览已过期”）；另外每个预览保存 `history_ids`，`/api/ai/run` 先经 `assistant.require_history_current` 校验，其中任一条已不存在则 409“…请重新预览”，不发出请求。之后的预览从表中读取历史，自然不含已删回答。
- 界面（新文件 `reader/AiChatMessage.jsx`、`ai-chat.css`）：每条回答顶部 28×28 删除按钮，悬停或键盘聚焦显示，触屏常显，名称“删除这条回答 / Delete this answer”；确认文字“只删除这条回答？问题、其他回答和已存笔记保留。”，焦点在“取消”，Esc 取消并回到按钮；失败时保留回答并显示“删除失败，回答仍保留：<原因>”和“重试”；成功后重新读取聊天，若打开的预览勾选了该回答则清除预览并提示重新预览。

## 模型选择（HOF-011）

- **列出规则**（新文件 `translation/model_choice.py`，只依据已保存设置，不联网）：候选为当前服务及 `model_profiles` 中保存过的服务；可用条件为有模型名、有效地址（https，或仅回环地址的 http）、所需密钥（DeepSeek）及模型窗口（预设、手填或回环 Ollama）。可用服务列出其保存的模型；已保存密钥的 DeepSeek 另列当前预设 `deepseek-flash`、`deepseek-v4-pro`（新增 `MODEL_SERVICES['deepseek']['offered']`），已停用的 chat/reasoner 只在其为已保存模型时列出。默认服务总会列出，不可用时置灰并显示真实原因（如“尚未配置 API 密钥”）；其他不可用服务不列出。列出时不探测 Ollama 是否在运行。列表经 `GET /api/settings` 的 `ai_models` 提供。
- **简称**：服务简称“DeepSeek”“Ollama”“兼容 API”；同一服务提供多个模型时加后缀（预设简称 Flash/Pro/Chat/Reasoner，否则为模型 ID），因此已保存 DeepSeek 密钥时显示“DeepSeek Flash / DeepSeek Pro”，单个模型或无密钥时显示“DeepSeek”。名称不截断、不省略。**待 PM 确认**：有 DeepSeek 密钥时按钮为“DeepSeek Flash”而非 r2/r3 示例中的“DeepSeek”。
- 完整身份：菜单每项“服务 · 完整模型名 · 地址（本机）”，同为悬停提示；按钮悬停/聚焦提示与无障碍名称相同；发送预览显示 `review.provider_name`；菜单末项“管理模型…”打开 设置 → AI 模型。
- **按次传递与校验**：`/api/ai/preview` 可选 `model_choice: {provider, model}`（网页只在非默认时发送）；`model_choice.chosen_settings` 只接受这两个字符串键且须为列出的可用项，地址、密钥、窗口取自该服务保存的配置，`base_url` 等额外键 400。预算、负载、地址、Ollama num_ctx、是否远程均按所选模型；设置指纹仍取已保存设置。翻译模式带 `model_choice` 返回 400，`/api/translation/preview` 不读取它，翻译去向不变。每条回答末尾记录“回答模型：…”。
- 界面（新文件 `reader/AiModelPicker.jsx`、`aiModelChoice.js`）：选择只存在 React 状态，重开阅读器恢复默认；切换保留草稿、零请求、焦点回到按钮、清除已有提问预览；设置刷新后所选模型消失则回到默认并丢弃旧预览；键盘方向键、Home/End、Enter、Esc、Tab。移除原常驻提示“基于本文 · 可核对原文”。

## 本机实测与据此的修复

- **方法**：用 `git archive` 取已提交代码到临时目录，以临时数据目录在 8437 端口启动，设置只含 Ollama 地址与模型（不含任何密钥），导入正式库中 Cell 论文 PDF 的副本（只读源文件）。所有请求只发往本机 Ollama（`127.0.0.1:11434`），未写入正式库。临时实例已停止。
- 导入副本时作者为完整 16 位，印证 ENG-20261121-008 的作者补全。
- **第 1–3 页提问成功**：预览 3 页、约 6,000 token、num_ctx 16384，经原生 `/api/chat`，40 秒得到中文回答，引用“[第 2 页]”与第 2 页摘要相符。
- **发现版面填充空格**：全文预览 28 页 378,953 字符，其中 259,700 个为空格（页文本按版面提取，以空格对齐栏位），估算约 137,000 token、num_ctx 147,456。新增 `assistant.assistant_page_text`：只对 AI 负载把连续空格/制表符合为一个、去行尾空格、三个以上换行合为一个空行，保留换行与 `[第 N 页]`；预览、展开内容、`page_tokens` 与预算均用处理后的文字；数据库页文本、搜索与翻译不变。修复后 137,596 字符、估算 51,277 token、num_ctx 61,440。Ollama 日志显示实际处理到第 29,184 token 时进度 69%，实际约 42,000 token，估算高约 20%，符合设计余量。
- **发现等待时间过短**：本机约 260 token/秒，约 42,000 token 需约 160 秒读完才开始回答，而模型请求等待上限为 180 秒。新增 `service.local_model_timeout`：本机 Ollama 等待 = 2 分钟 + 每 40 输入 token 1 秒 + 5 分钟回答，至少 180 秒，最多 30 分钟；远程服务仍为 180 秒。预览项新增 `budget.input_tokens` 供计算。
- **发现断连为未处理错误**：Ollama 断开连接时原先返回“Internal Server Error”。现在捕获 `httpx.RemoteProtocolError`/`ReadError`，提示“模型服务在回答前断开了连接（可能已重启或内存不足）；未自动重发，可缩小范围后重试”；超时提示带等待秒数并注明未自动重发。
- **整篇实测未成功（本机 Ollama 进程退出）**：两次整篇提问分别在约 120 秒和 104 秒时 Ollama 服务进程退出（日志无错误，处理到约 26,000–29,000 token）。第一次恰逢本人重启 8421，起初怀疑为重启所致，但 `run.py stop` 只结束 PaperDesk 进程；第二次未做任何重启仍然退出。期间 Ollama 日志反复出现 macOS 启动服务拉起 Ollama 应用新实例、绑定端口失败（address already in use）的记录；系统中同时存在由 `run.py` 启动的 `ollama serve` 与 Ollama 应用的启动项。推测为 Ollama 应用的自动重启机制在长时间处理中结束了忙碌的服务，**未证实**，不判定为 PaperDesk 缺陷。截至部署后 Ollama 未在 11434 端口响应，需用户重新打开 Ollama 应用后再测整篇。

## 验证

- 测试：后端全部 1009 项（子代理）及新增 `test_local_model_timeout.py` 2 项，AI 相关 36 项复跑通过；网页 754/754；`lint-imports` 4 项契约保持。
- 全量 QA `20261121-224533-623917-full` PASS（6 步）。
- 构建并重启 8421 `index-BVdxkeD-.js`。部署前后论文 1174 篇、笔记 4026 条、聊天 166 条。
- 子代理在临时实例的内置浏览器中检查：正常右栏与 280px 窄栏、中英文下模型按钮名称不截断，菜单位置、键盘选择零请求、预览显示所选模型身份；删除流程（确认、Esc、成功后刷新仍删除、失败保留并可重试）。
- 文档：`docs/FEATURE_STATUS.md` 新增“AI 输入框模型选择与单条回答删除”行（未验）；`docs/manual/ai-and-settings.md` 补充模型选择、删除回答和本机长论文等待说明。
- 未测：整篇真实回答（见上，Ollama 退出）、真实 DeepSeek、触屏与读屏；独立 QA。
- 没有正式数据操作（本机实测只用临时实例与 PDF 副本）。
