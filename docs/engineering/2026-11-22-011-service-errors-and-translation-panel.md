# ENG-20261122-011：连接失败提示按实际服务与错误类别、翻译面板单行布局

- 2026-11-22（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的两个子代理并行实施，本人统一全量 QA、部署与文档。均为开发自测，不是独立 QA。
- 交接：
  - [HOF-20261122-012 r1](../product/2026-11-19-005-product-self-review.md#hof-20261122-012-r1)（按实际服务显示模型连接失败，PD-NET-003）
  - [HOF-20261122-013 r1](../product/2026-11-19-005-product-self-review.md#hof-20261122-013-r1)（整理翻译侧栏布局，PD-AI-007）
- 前序：[ENG-20261122-010](2026-11-22-010-settings-and-title-column.md)。

## 连接失败提示（HOF-012）

- **原因**：`translation/service.py` 中 `send_answer` 与页/全文翻译批处理对所有 `httpx.ConnectError` 使用固定文案“无法连接模型。请先启动 Ollama 并下载所选模型…”，不看本次请求的实际服务；用户选 DeepSeek Flash 时也被提示启动 Ollama。截图文字与 `send_answer` 完全一致，最可能是普通提问／建议问题或压缩后的最终请求。
- **修改**：
  - 单一入口 `service.request_failure(settings, exc, seconds=None)`，按本次请求的设置（含阅读器中所选模型）与异常类别生成提示；`service_label(settings)` 给出服务名（DeepSeek / OpenAI / Claude / Ollama / 其他服务（主机））；`transports.local_ollama(settings)` 仅对回环地址上的 Ollama 为真。用于 `send_answer`、翻译批处理、`asking.py` 压缩摘要步骤、`jobs.py` 逐页任务（追加“已完成内容保留。”）和 MCP `integrations/mcp/translations.py` 的 `classify`。
  - 文案：云服务无法连接 → `无法连接 {服务}。请检查网络，并在 设置 → AI 模型 中核对该服务的地址和密钥；请求未送达，可直接重试。`；仅本机 Ollama → `无法连接本机 Ollama。请确认 Ollama 正在运行并已下载所选模型；请求未送达，可直接重试。`；超时 → `{服务} 响应超时（等待 N 秒）；可缩小范围或更换模型，未自动重发。`；回答中途断开 → `{服务} 在回答完成前断开了连接；无法确认是否已处理，未自动重发。`（不再猜“重启或内存不足”）。
  - HTTP：`模型服务返回 HTTP n[：服务原文]。` 加提示——401 检查密钥；403 无权限；402 或服务原文含额度/余额/credit/billing → 余额或额度不足（`QUOTA_WORDS`）；其余 429 → 限流，稍后手动重试、未自动重发。超长、模型不可用、过载提示不变；密钥照旧打码。
  - 连接超时（ConnectTimeout）原归为不确定的 504，现为 502 连接失败（请求未送达）。`send_answer` 去掉 `translating` 参数，选区模型翻译也得到分类后的 HTTP 提示。
  - MCP 新增错误码 `QUOTA_EXHAUSTED`（加入 `REASONS`），**MCP 契约变化**。
  - 网页 `shared/apiErrorMessage.js` 新增对应英文模板与服务名翻译，删除旧模板；en.json 相应增删。
- **建议问题与所选模型**：核对源码，建议问题与精读十问经 `ask('chat', …)`，请求体由 `modelChoiceField(aiModels, modelChoice)` 生成，即菜单所显示的模型；未改，新增网页测试固定此行为；后端测试覆盖默认 Ollama 而阅读器选 DeepSeek（及相反）时请求与提示都指向所选服务。

## 翻译面板布局（HOF-013）

- 顶部一行（可换行）：范围选择按内容收宽、28px；主按钮统一为“翻译 / Translate”（原本页/全文为“准备翻译”），点击处理不变，本页/全文仍走准备→预览→Send，选区仍一次点击；当前引擎为紧凑可点名称加小箭头，无障碍名称“翻译引擎：…”，提示沿用“切换本次翻译引擎”。点名称在下方展开原有的本次引擎选择（含“使用设置中的默认引擎”和“只影响本次翻译，不改设置。”），打开时聚焦，选择或 Esc 收起并把焦点还给名称；不写入默认设置。删除整行“引擎 · 名称”。
- 历史：标题与类型选择器同行（控件 26px）；当前筛选为空时一行“暂无翻译记录 · 查看查词（N）”（有查词时才有链接）；读取失败为单行提示加“重试”，并隐藏空态行（原先失败与空态同时出现），已显示的记录保留。
- 区块间距收紧（4/14px → 0/10px）。en.json 新增“翻译引擎：{0}”，删除不再使用的“准备翻译”“引擎”。

## 改动文件

- 后端：`translation/service.py`、`transports.py`、`asking.py`、`jobs.py`，`integrations/mcp/translations.py`。
- 网页：`shared/apiErrorMessage.js`、`shared/locales/en.json`、`translation/TranslationPanel.jsx`、`TranslationHistory.jsx`、`translation-sidebar.css`。
- 测试：新增 `tests/backend/test_model_request_failures.py`（24 项）、`tests/web/translation-panel-layout.test.mjs`（5 项）；更新 `test_ai_compaction.py`、`test_translation_jobs.py`、`api-error-message.test.mjs`、`ai-send-feedback-and-footer.test.mjs`、`ai-answer-delete-and-model-picker.test.mjs`。

## 验证

- 子代理：后端 1135 项通过（1 跳过）、网页 812/812、`lint-imports` 4 项契约。
- 翻译面板子代理临时实例（后端 8497、临时数据目录、Vite 5197、合成 3 页 PDF）：280px 栏一行 28px（范围 71 + 按钮 48 + 引擎 99px）；长引擎名（本机模型 / 当前 AI 服务及英文）换到第二行，行高 62px、无横向溢出；420px 中英文均一行；行到历史标题 10px；切换到 DeepL 后名称更新、已存默认仍为 `microsoft`。
- 全量 QA `20261122-143529-680148-full` PASS（6 步，含 mcp）后构建并重启 8421 `index-DMNzL4ES.js`；已部署包含“翻译引擎：”。部署前后论文 1174、笔记 4026、聊天 193 不变。
- 未测：真实 DeepSeek/OpenAI/Claude/Ollama 的连接失败（未调用真实服务）；浏览器中点击本页/全文“翻译”、历史失败与“查看查词（N）”只在组件渲染中检查；触屏、深色、200%；MCP 客户端对新错误码的处理；独立 QA。
- 没有正式数据操作。

## 限制与待 PM 决定

- 用户实际网络原因未复现。可能原因之一：`provider_client` 使用 `trust_env=False`，忽略系统代理；若用户网络需代理访问 api.deepseek.com，则每次都会连接失败。未改。
- 重试失败问题时按当前菜单所选模型重建请求（请求与显示一致）；用户在重试前切换模型则发往新模型。是否符合“重试不静默切换服务”待 PM 确认。
- 504 时网页仍追加“服务可能已收到这个问题；未自动重发。”，与新文案重复“未自动重发”（旧文案已有此重复）。
- 带页/请求或压缩步骤前缀的错误在英文界面仍为中文（同前）。
- PD-AI-010 仍写本页/全文点击“准备翻译”，需改为“翻译”；历史类型选项“翻译”在英文中显示为动词“Translate”（早于本次）。

## 编号更正

- 本人 `a39caf0` 的两份记录与另一会话先入库的 ENG-20261122-006、007 重号；本次改为 [ENG-20261122-009](2026-11-22-009-figures-caption-anchored.md)、[ENG-20261122-010](2026-11-22-010-settings-and-title-column.md)，同步更新索引、角色通信入口引用及证据目录 `archive/engineering/2026-11-22-009-figures-2/`；已推送提交信息中的旧编号无法更改。
