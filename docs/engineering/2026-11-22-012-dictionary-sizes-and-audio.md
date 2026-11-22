# ENG-20261122-012：查词卡片紧凑字号、韦氏原声发音；Bing Dictionary 与有道原声评估

- 2026-11-22（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的子代理实施，本人统一全量 QA、部署与文档。均为开发自测，不是独立 QA。
- 交接：
  - [HOF-20261122-014 r1](../product/2026-11-19-005-product-self-review.md#hof-20261122-014-r1)（缩小查词字号并评估 Bing Dictionary，PD-STC-006、PD-NET-003）
  - [HOF-20261122-015 r1](../product/2026-11-17-014-dictionary-interactions.md#hof-20261122-015-r1)（词典原声发音，PD-STC-006）
- 前序：[ENG-20261122-011](2026-11-22-011-service-errors-and-translation-panel.md)；查词来源见另一会话的 [ENG-20261122-007](2026-11-22-007-english-dictionaries.md)、[ENG-20261122-008](2026-11-22-008-default-dictionary-youdao.md)。

## 紧凑字号（HOF-014）

- `translation/dictionary-result.css` 按 PD-STC-006：正文内边距上下 10、左右 12 px；查询词 16px / 行高 22px / 600，下距 6px；释义与词形 13px / 19px，段距 6px；英/美/韦氏标记 11px；音标 13px / 19px；喇叭图标 16px、点击区 28×28。音标为可换行的 flex 行，无底色与固定宽度。选择器用 `div.dictionary-result .markdown` 以压过侧栏同等优先级的 `.reader-side .markdown`。长结果仍在原 480px 上限内滚动；已保存的手动尺寸不变。
- `SelectionTranslation.jsx`：结果内容尺寸变化（如延迟出现的失败提示）时卡片重新适配高度。

## 韦氏原声（HOF-015）

- **后端**（`translation/transports.py`）：`merriam_webster_audio_url(audio)` 按官方规则生成 `https://media.merriam-webster.com/audio/prons/en/us/mp3/{子目录}/{audio}.mp3`（`bix`、`gg`、数字或标点开头为 `number`，否则首字母；非 `[A-Za-z0-9_-]+` 文件名或缺失返回空），已核对官方示例 `pajama02`。`merriam_webster_pronunciation(pr)` 输出 `韦氏 \…\`（韦氏格式，不再标“音标 /…/”，英文界面原先显示为 IPA）及其后的音频地址。查词结果以纯文本存于历史，地址随该行保存，无表结构变化。
- **CSP**（`backend/app.py`）：新增 `media-src 'self' https://media.merriam-webster.com`；其他远程媒体仍禁止。
- **网页**：新增 `translation/dictionaryAudio.js`（只接受韦氏地址格式，`preload='none'`，仅在点击 `play()` 时创建 `Audio`，句柄只能停止自己的播放，失败或 `play()` 被拒报错）。`DictionaryResult.jsx`：有音频的行显示一个喇叭，再点停止；切换词典、离开结果、关闭或卸载卡片时停止；卡片与历史同一时间只播一个；播放不查询、不保存。失败显示“词典原声无法播放”，有匹配本机语音时另给明确的“改用本机朗读”（仅 `localService=true`、美音），不静默切换；无原声无本机语音时不显示假按钮，音标照常显示。有道结果保留原有本机朗读按钮。
- **地址不外溢**：复制（`dictionaryCopyText`）、卡片存笔记、历史存笔记（`translationHistoryModel.historyNoteContent`）均去掉音频地址，笔记及其导出只含 `韦氏 \…\`；历史保留地址作为播放来源。生词笔记视图（`VocabularyEntry.jsx`、`vocabularyEntryModel.js`，字段 `ipa` 改名 `notation`）对韦氏行显示“韦氏音标”并隐藏地址。
- en.json 新增 6 条（韦氏音标、播放词典原声、停止播放、单击后从韦氏词典获取原声、词典原声无法播放、改用本机朗读）。

## 评估结论（未接入）

- **Bing Dictionary**：微软无官方 Bing Dictionary 接口；Bing Search 系列 API 已于 2025-08-11 停用且不含词典（[Bing Search APIs](https://learn.microsoft.com/en-us/bing/search-apis/)），抓取 cn.bing.com/dict 不是官方接口。最接近的是 Azure Translator v3 [Dictionary lookup](https://learn.microsoft.com/en-us/azure/ai-services/translator/text-translation/reference/v3/dictionary-lookup)／examples：只返回候选译词（`displayTarget`、`posTag`、`confidence`、`backTranslations`），**无音标、无释义**，需 Azure Translator 资源密钥及区域；F0 每月 200 万字符免费，词典调用计费方式页面未写明，en↔zh-Hans 支持未调用核实。按 PM 要求不能把它改名为 Bing Dictionary，故未加菜单项。
- **有道原声**：现用非公开接口 `dict.youdao.com/jsonapi`；旧样例 `archive/qa/legacy/dictionary-evidence-response.json` 的 `ec.word` 含 `ukspeech: "evidence&type=1"`、`usspeech: "evidence&type=2"`，对应同样非公开的 `dict.youdao.com/dictvoice?audio=…&type=1|2`。未找到允许此用途的公开条款，未接入。官方 [有道词典 API](https://ai.youdao.com/DOCSIRMA/html/dictionary/api/ydcd/index.html)（`openapi.youdao.com/v2/dict`）返回 `ukSpeech`／`usSpeech`，需 appKey/密钥与 v3 签名，须电话或邮件联系开通、未列价格，并“严禁缓存、再利用与转卖”——与 PaperDesk 保存查词历史和笔记相冲突。接入前需要：开通官方账户与凭据，并由用户/PM 决定历史与笔记如何满足不缓存要求。
- **韦氏品牌**：官方 [FAQ](https://www.dictionaryapi.com/info/frequently-asked-questions) 要求使用其 API 的应用展示 Merriam-Webster 标志，免费非商用每密钥每日 1,000 次。PaperDesk 只显示名称、无标志（接入时已存在的缺口，非本次引入），需 PM 决定。

## 改动文件

- 后端：`backend/app.py`、`translation/transports.py`。
- 网页：新增 `translation/dictionaryAudio.js`；修改 `translation/DictionaryResult.jsx`、`dictionary-result.css`、`SelectionTranslation.jsx`、`TranslationHistory.jsx`、`translationHistoryModel.js`、`shared/requestPreviewActions.js`（`MW_AUDIO_URL`、`dictionaryPhonetic`、`dictionaryCopyText`）、`notes/VocabularyEntry.jsx`、`notes/vocabularyEntryModel.js`、`shared/locales/en.json`。
- 测试：新增 `tests/web/dictionary-audio.test.mjs`；更新 `tests/backend/test_english_dictionaries.py`、`test_core_api.py`（CSP）、`tests/web/local-pronunciation.test.mjs`（替换旧 18/14px 测试）、`vocabulary-entry.test.mjs`。

## 验证

- 子代理：后端 1149 项通过（1 跳过）、网页 820/820、`lint-imports` 4 项契约；全部用模拟传输，未调用真实词典或音频服务。
- 子代理临时实例（后端 8437、临时数据目录、外部请求由 `httpx.MockTransport` 返回韦氏短结果、有道英美、20 义项长结果；Vite 5181；新标签 1280×800；`window.Audio` 替换为播放失败的桩）：320 与 280px 卡宽、中英文实测尺寸与上文一致；韦氏短结果卡高 199px、无空白无滚动，标记“韦氏音标 / MW notation”；点喇叭恰好一次播放 `…/mp3/i/intens05.mp3`，失败显示提示与 28px 高“改用本机朗读”；有道英美音标在 320、280 均同一行；长结果在选区上方可用高度（229px）内滚动，可滚到最后义项。
- 全量 QA `20261122-153152-487927-full` PASS（6 步）后构建并重启 8421 `index-DTolV7Jk.js`；响应头含 `media-src 'self' https://media.merriam-webster.com`。部署前后论文 1174、笔记 4026、聊天 221 不变（上次部署后用户使用中由 193 增至 221）。
- 未测：真实韦氏音频播放与浏览器中的 CSP 实效；200%、深色、拖动缩放到 280px（用内联样式代替）、英文界面下的英/美标记；独立 QA。
- 没有正式数据操作；旧的 `音标 /mw/` 历史或笔记（如有）未迁移，英文界面仍显示 IPA。

## 限制与待 PM 决定

- PD-STC-004 规定卡片最小高度 180px，代码执行此下限；内容不足约 125px 的极短结果底部仍有空白，与 PD-STC-006“短释义自然收高”冲突，需 PM 决定词典卡片是否以 PD-STC-006 为准。
- 生词笔记视图显示韦氏音标但无播放按钮。
- Free Dictionary 响应中也含音频地址，本次未使用。
- 有道原声、Bing Dictionary、韦氏标志见上节，均待用户/PM 决定。
