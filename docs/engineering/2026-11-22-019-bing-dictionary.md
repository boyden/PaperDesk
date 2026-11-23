# ENG-20261122-019：必应词典（网页解析，非官方）

- 2026-11-22（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的子代理实施，本人统一全量 QA、部署与文档。开发自测，不是独立 QA。
- 交接：[HOF-20261122-014 r2](../product/2026-11-19-005-product-self-review.md#hof-20261122-014-r2)、[r3](../product/2026-11-19-005-product-self-review.md#hof-20261122-014-r3)（用户授权尝试 Bing 网页路线；PD-NET-003）。前序：[ENG-20261122-012](2026-11-22-012-dictionary-sizes-and-audio.md)（官方接口评估）、[ENG-20261122-017](2026-11-22-017-popup-density-and-dictionary-audio.md)。

## 实际请求（共 13 次，仅公开词，普通 Chrome UA，不带 Cookie；原始响应只在 scratchpad）

- **旧 JSON 接口**（creatcode 文档 `dict.bing.com.cn/api/http/v2/…`）：HTTPS 握手失败（CNAME 到 `cnbing-cn.bing.com.trafficmanager.net`，证书只覆盖 `*.azureedge.net`）；HTTP 301 到 `cn.bing.com/dict` 首页，无 JSON。不可用。
- **网页 `https://cn.bing.com/dict/search`**：

| 请求 | 状态 | 结果 |
|---|---|---|
| `q=welcome`，无 `mkt`，英文语言头 | 200 | 描述仅 `Dictionary`，“No results found”，无发音链接 |
| `q=welcome&mkt=zh-CN` | 200 | 描述含 美/英 音标与中文词性释义、网络释义；`#bigaud_us`／`#bigaud_uk` 的 `data-mp3link`（`/dict/mediamp3?blob=audio%2Ftom%2F…`、`audio%2Fgeorge%2F…`）；`div.qdef`；`div.hd_if` 词形 |
| 同上，中文语言头 | 200 | 同上，词形标签为中文 |
| `evidence` | 200 | 两种音标、两个音频、释义与词形 |
| `neutrophil` | 200 | 只有英式音标，但两个音频链接 |
| `machine learning` | 200 | 无音标，`un. 机器学习` 与网络释义，两个音频链接 |
| 无意义词 | 200 | 描述 `Dictionary`／`词典`，无结果提示，无 `qdef` |

- 音频：HEAD 返回 200 但无内容类型；GET 英式 welcome 文件 200、`audio/mpeg`、6047 字节、无重定向、主机 cn.bing.com。

## 实现

- `transports.py` 词典部分：新提供方 `bing_dict`（必应词典 Bing Dictionary，`dictionary`、`html` 标记），GET `{q, mkt:'zh-CN'}`、中文语言头、Chrome UA，无密钥、无 Cookie。标准库 `HTMLParser` 只读描述 meta、两个 `bigaud` 链接、首个 `div.hd_if`、是否有 `div.qdef` 或无结果提示（脚本内文字不解析）。输出同有道格式：`英 /…/ <地址>`、`美 /…/ <地址>`，每个词性一段，`网络释义：…`，`词形变化：`。只有页面给出该口音音标时才附该口音音频（neutrophil 无美式按钮，短语无音频）；音频路径须完全匹配 `/dict/mediamp3?blob=audio%2F[a-z]+%2Fhh%2Fhh%2F<32 位十六进制>.mp3`。无结果 →“没有找到这个词的释义。”；无法识别的页面（含验证页）→ 新错误 `BING_UNREADABLE`；有摘要无释义 → 未找到。从不编造内容。
- `service.py` `send_unit`：`html` 引擎按 `response.text` 解析（3 行）。CSP `media-src` 加入 `https://cn.bing.com/dict/mediamp3`。前端 `dictionaryAudioSource` 识别该主机与路径返回 `bing_dict`，只在英/美行接受；提示“单击后从必应词典获取原声”。设置页新增末项，能力说明“英汉释义、英美音标和原声；解析必应网页，非官方，可能失效，联网查询。”；阅读器词典菜单自动出现。微软翻译与全部默认值不变（默认查词仍为有道，测试核对）。
- 测试夹具：`tests/fixtures/bing-dict/{welcome,neutrophil,machine-learning,no-result}.html`（共约 20KB，真实页面截取描述 meta、词条块与词形，无脚本、会话 ID 或 Cookie）。

## 改动文件

- `backend/translation/transports.py`、`service.py`、`backend/app.py`；网页 `shared/requestPreviewActions.js`、`translation/DictionaryResult.jsx`、`settings/TranslationSettings.jsx`、en.json +5 条。
- 测试：新增 `tests/backend/test_bing_dictionary.py`（26 项）与上述夹具；更新 `test_core_api.py`（CSP）、`test_dictionary_interactions.py`、`dictionary-audio.test.mjs`、`settings-pages.test.mjs`、`selection-popup-density.test.mjs`。

## 验证

- 子代理：后端 1204 项（当时）、`lint-imports` 4 项契约；解析器对全部原始页面结果与上表一致。全量 QA `20261122-193836-363443-full` PASS 后部署 8421 `index-CTnjq84f.js`；响应头含 `https://cn.bing.com/dict/mediamp3`。
- 未测：浏览器中 CSP 与真实播放、汉→英查询格式；独立 QA。没有正式数据操作。

## 风险与待 PM

- 非官方网页路线，无接口与许可；页面、地区处理或反爬可能随时变化，届时显示 `BING_UNREADABLE` 而非错误内容。本网络必须加 `mkt=zh-CN`，其他网络可能不同。描述按“； ”分组，释义自身含“； ”会分成两段（文字不变）。仓库现含 4 个词的必应词典内容摘录作测试夹具。
1. 有音频但无该口音音标（短语、neutrophil）时是否显示“英 · 原声”之类的按钮。
2. 英式音标保留必应原样的 ASCII 撇号（`['welkəm]`）是否可接受。
3. 能力说明措辞，及在未获许可解析网页的情况下是否需要必应标志／署名。
4. 词形标签是否总用中文（当前发中文语言头，返回中文）。
