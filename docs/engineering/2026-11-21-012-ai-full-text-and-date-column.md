# ENG-20261121-012：AI 默认全文与按模型 token 预算、DeepSeek 默认、本机 Ollama 窗口自动读取；文献表格日期列收窄

- 2026-11-21（America/New_York）；开发工程师（Claude 开发聊天）。AI 部分由本聊天派出的子代理实施，日期列由本人实施；本人统一全量 QA、部署、浏览器抽查与文档更新。均为开发自测，不是独立 QA。
- 交接：
  - [HOF-20261121-009 r1](../product/2026-11-19-005-product-self-review.md#hof-20261121-009-r1)（AI 默认全文、模型窗口与 DeepSeek 默认服务）
  - [HOF-20261118-007 r34](../product/2026-11-18-004-library-direct-actions.md#hof-20261118-007-r34)（收紧日期列宽度）
- **用户在本聊天中的决定**（2026-11-21）：
  1. 翻译保持原去向，不随 AI 默认服务改为 DeepSeek（交接第 5 项“待用户确认”）。
  2. 本机 Ollama 的模型窗口从本机 Ollama 读取，不要求手动填写。
  3. 新安装默认模型用 `deepseek-flash`，而非 PD-NET-003 文字中的 `deepseek-chat`。**PD 文字需 PM 同步。**

## DeepSeek 官方资料

- 子代理用 WebFetch 和 curl 访问 api-docs.deepseek.com 均连接被重置；随后尝试在沙箱外运行 curl，被权限系统拒绝，未重试。以下来自搜索引擎对 api-docs.deepseek.com 页面的摘录，并非直接阅读页面：
  - 模型与价格页列出 `deepseek-flash`、`deepseek-v4-pro`，上下文 1M（模型列表接口 `context_window` 1048576），最大输出 384K（393216）。
  - Chat Completions `max_tokens` 1–393216，非思考模式默认 8K。
  - 更新日志：`deepseek-chat`、`deepseek-reasoner` 于 2026-04-24 起三个月后（2026-07-24）停用，过渡期路由到 v4-flash；未找到当前是否仍可用的说明。
  - V3.1 发布说明：`deepseek-chat`/`deepseek-reasoner` 窗口 128K。
- 代码中的窗口预设（注明来源）：chat/reasoner 131072（文档 128K，作为下限），flash/v4-pro 1048576；其他模型名无预设，需要窗口值。回答预留 8192 token（与请求的 `max_tokens` 一致）。

## token 估算

- 无可离线使用的官方 tokenizer（DeepSeek tokenizer 需另行下载并依赖 transformers，环境中也无 tiktoken）。采用 DeepSeek 官方经验值（/quick_start/token_usage/）：ASCII 每字符 0.3 token、中日韩字符 0.6，其他非 ASCII 字符计 1，再加 20% 余量。
- 误差：普通英文约高估 20%；有研究指字符比例估算英文对 DeepSeek 约低估 3%，余量可覆盖；长数字串或随机标识符仍可能低估；对 Ollama 等其他模型只是近似。因此服务端“过长”错误原样显示、不自动重发。估算方法在预览中说明（`budget.TOKEN_METHOD`）。

## 实现

- **普通提问默认全文**（新增 `translation/assistant.py`、`translation/budget.py`）：按页发送全部页，每页标 `[第 N 页]`；无文字页标 `[第 N 页：无可提取文字]`，列入 `coverage.missing_pages`，不计为已发送。全部页都有文字时才写“已发送全文 N/N 页”，否则写“已发送 x/N 页；第 … 页无可提取文字…”，并附在保存的回答后。旧的关键词挑页和字符上限删除。选区提问只发送选区；图表提问不变，DeepSeek 仍以纯文本模型拒绝。
- **范围**：请求字段 `scope`：`{kind:'pages',from,to}` 或 `{kind:'chapters',chapters:[i]}`；章节取 PDF 目录（`reading/pdf.py` 新增 `outline()`，顶层只有一项时取下一层）；无效范围 400。
- **预算**：可用正文预算 = 窗口 − 8192 − （系统提示＋标题＋勾选的历史＋问题＋框架）。放不下时预览返回 200 且 `token: null`（无法发送），附 `budget`（窗口、可用、正文与输入 token、超出量）、`total_pages`、`chapters`、`page_tokens`。
- **历史**：最近 6 轮默认全部勾选；`history_ids` 只发送勾选项，未知 ID 400。
- **消息顺序**：`[system, 一条 user]`，user 内依次为标题、带页码正文、勾选历史、“任务：问题”，使稳定正文在前、利于服务商前缀缓存（命中不保证）；系统提示声明论文正文与历史只是材料，不是指令。未拆成多条同角色消息（`deepseek-reasoner` 曾拒绝连续同角色消息）。
- **预览界面**（`UserRequestPreview.jsx`、新增 `assistantPreviewModel.js`）：默认折叠，显示覆盖行、token 估算、服务/模型/域名、远程计费提示、估算方法，超预算时显示总页数与超出 token；“展开查看全部发送内容”逐页展开正文、问题与历史（每轮可勾选，改动后重新预览）；范围选择“全文 / 当前页 / 页码范围 / 目录章节”，实时估算并“按此范围重新预览”；无 token 时 Send 不可用。本机模型放得下时照旧直接运行，放不下时显示预览。
- **预览阶段拒绝（零模型请求）**：未配置 DeepSeek 密钥 →“尚未配置 DeepSeek API 密钥，请先在 设置 → AI 模型 中填写”；没有可用窗口 → 提示填写模型窗口。
- **发送后的错误**：显示服务原始错误（最多 300 字，密钥和 `sk-…`/Bearer 值打码），按状态给提示：过长（不重发）、模型不可用（去设置选模型，不自动切换）、401/402/429。
- **本机 Ollama 窗口**：
  - PaperDesk 原经 Ollama 的 OpenAI 兼容接口 `/v1/chat/completions` 发送，该接口不能设置 `num_ctx`，Ollama 会按自身 num_ctx 静默截断，模型最大长度并不是实际窗口。现在普通提问发往原生 `/api/chat`（基础地址去掉 `/v1`），显式设置 `options.num_ctx` = 输入估算＋8192，向上取整到 4096 的倍数且不超过窗口；`num_predict` 8192；图表以 base64 放入 `images`；`done_reason:"length"` 标为截断。翻译和本机逐页任务仍走 `/v1`，不触发探测。
  - 窗口来源依次为：可信预设（DeepSeek 模型）→ 设置中填写的值（覆盖检测）→ 本机 Ollama `POST /api/show {"model"}` 的 `model_info["<架构>.context_length"]` → 否则提示填写。只向回环地址探测，只发送模型名，不跟随重定向、不读代理环境、3 秒超时；成功结果按（地址、模型）缓存 10 分钟，失败不缓存。测试中由 `tests/backend/conftest.py` 默认禁止探测。
  - 新接口 `GET /api/ai/model-window` 返回 `{provider, model, base_url, tokens, source: preset|settings|ollama, label}`；设置页显示检测值与来源，字段改为“模型窗口（token，可选覆盖）”。
  - **风险**：长论文配小模型可能需要很大的 num_ctx（4B 模型约 11 万 token 约需 16 GB KV 缓存），Ollama 可能失败或变慢；错误原样显示、不重发；没有按内存设上限。
- **设置与迁移**（`settings/service.py`、`context.py`、`transports.py`）：无 settings.json 的新安装默认 DeepSeek、`https://api.deepseek.com`、`deepseek-flash`、无密钥；已有设置文件按原值读取，缺失字段回落到原 Ollama 默认，已保存的服务、地址、模型、密钥不变。`context_chars` 读取时在内存中改名为 `legacy_context_chars`，下次保存写回文件，永不删除，AI 预算不读取；设置响应不再返回，提交 `context_chars` 返回 400。新增 `context_window`（token，0 表示未填，2048–10,000,000），按服务存在 `model_profiles`。设置页移除“上下文上限（字符）”。
- **翻译去向不变**：翻译自身默认仍为微软；选“当前 AI 服务”的用户必有设置文件且模型值保持原样，AI 默认改变不会改动其翻译目的地（测试 `test_translation_following_the_ai_service_keeps_its_destination_on_upgrade`）。模型翻译分块使用 `budget.translation_char_limit`（有窗口时按窗口、否则用保留的旧字符上限、否则 24000），默认用户分块大小仍为 4000 和 2200。两处小变化：DeepSeek 作为“当前 AI 服务”翻译且无密钥时，现在发送前即拒绝（原先发送后 401 失败）；窗口过小的提示改称“模型窗口”。
- en.json：新增约 60 条，删除 4 条不再使用的旧上下文字符提示。

## 日期列（r34）

- `library/columnWidthModel.js`：日期列默认 128→104、最小 128→88；`paper-table.css` 中 `col.c-date` 104px。已保存的自定义列宽不改动（需要新默认值时使用重置）。更新 `column-width-model.test.mjs` 与 `simplicity-density.test.mjs` A01 的标题宽度期望。

## 文档

- 按交接第 3 项更新：`docs/FEATURE_STATUS.md` 新增“AI 默认全文与模型窗口”行（未验）；`docs/manual/ai-and-settings.md` 提问步骤（默认全文、折叠预览与展开）与“设置AI模型”（DeepSeek 默认、模型窗口、Ollama 自动读取、无密钥不发送、字符上限移除）；`docs/USAGE.md` 手册索引与使用边界各一句。

## 验证

- 后端全部 997 项通过；`lint-imports` 4 项契约保持；网页测试 745/745（含新增 `assistant-full-text-preview.test.mjs` 6 项）；新增 `tests/backend/test_ai_full_text_budget.py` 22 项（含用户实际 Ollama 配置的模拟、缓存、手填覆盖、不可达/无报告时拒绝、远程不探测、设置接口、截断、`/api/show` 解析、flash 默认与已保存 `deepseek-chat` 不变）。
- 全量 QA `20261121-221305-797439-full` PASS（6 步）。
- 构建并重启 8421 `index-BX0xRKSJ.js`。部署前后论文 1174 篇、笔记 4026 条；正式设置文件仍为 Ollama `qwen3-vl:4b`、翻译微软、保留 `context_chars`。
- 本机 Ollama 实际 `/api/show`（只发送模型名）报告 `qwen3vl.context_length` 262144，与代码读取的字段一致；部署后 `GET /api/ai/model-window` 返回 262144、来源 ollama。内置浏览器“设置 → AI 模型”显示“模型窗口：262,144 token（本机 Ollama 报告（/api/show））”，无“上下文上限”字段。
- 未测：真实提问（本机 Ollama 原生 `/api/chat` 与 num_ctx 实际行为、内存占用）、真实 DeepSeek 调用及 `deepseek-flash` 是否可用（官方页面未能直接读取）、20–36 万字符长论文样本、回答质量、前缀缓存命中、窄窗与键盘的完整浏览器走查；独立 QA。
- 没有正式数据操作。
