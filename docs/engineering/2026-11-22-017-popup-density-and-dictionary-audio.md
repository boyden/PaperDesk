# ENG-20261122-017：查词与翻译浮窗精简、韦氏发音按组显示、有道原声

- 2026-11-22（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的子代理实施，本人统一全量 QA、部署与文档。开发自测，不是独立 QA。
- 交接：
  - [HOF-20261122-022 r1](../product/2026-11-17-014-dictionary-interactions.md#hof-20261122-022-r1)（浮窗精简，PD-SEL-006、PD-STC-002/004/006）
  - [HOF-20261122-015 r3](../product/2026-11-17-014-dictionary-interactions.md#hof-20261122-015-r3)（韦氏缩写音标）
  - [HOF-20261122-015 r2](../product/2026-11-17-014-dictionary-interactions.md#hof-20261122-015-r2)（有道原声）
- 前序：[ENG-20261122-012](2026-11-22-012-dictionary-sizes-and-audio.md)；同批 [ENG-20261122-016](2026-11-22-016-reader-view-rotation.md)（选区卡片锚点的旋转换算由本记录的子代理在 `SelectionTranslation.jsx` 中完成）。

## 浮窗精简（HOF-022）

- 删除查词卡的“Translate”与译文卡的“Look up”互转按钮及占位（`onSwitchMode`／`switchReason`／`initialManual` 与样式；`ReaderPage.jsx` 删除 `switchSelectionMode`、`selectionSwitchReason`、相关 3 个属性及不再使用的 `selectionService` 导入）；en.json 删除不再使用的“翻译此内容”“改为查词”“查词用于单词或短语”。
- 来源菜单：行内及来源按钮不再显示 Remote/联网、“· 联网/本机”；行高 28px、字号 12px，宽度按最长名称 160–280px；名称、勾选与不可用原因保留；微软翻译与各默认值不变。
- 字号：按现行 PD-STC-006——内边距 10/12，查询词 14/20（600），释义与词形 12/18，段距 4，标记 11，音标 12，喇叭 16 于 28×28 点击区。PD 未给译文数字，本次取卡片基准 12px、译文 12/20、段距 6、内容内边距 10/12。
- 高度：去掉 180px 下限（测量与样式），未手动调整时高度 = 标题栏 + 内容 + 2px、上限 480，长内容内部滚动；放置时按实际高度贴近选区。手动最小高度 96px（PD-STC-004 已无数字），最小宽度仍 280。只移动未缩放的卡片保留位置与宽度、高度仍随内容；切换词典不再冻结自动尺寸，只保留用户调整过的尺寸；“恢复默认”清除已存尺寸后重新适配。
- 实测（临时实例 1280×800，模拟数据；“之前”按旧 180 下限与 ENG-012 的 199px，未重测）：短查词 154px 无滚动；neutrophil 样例 172px；两词条（上方空间不足）194px 可滚动；长查词 480 上限可滚到末义项；空闲自动翻译卡 97px；短译文 101px；长译文 401px；菜单行 38→28px、宽 280→160px。

## 韦氏发音按组（HOF-015 r3）

- `transports.py`：一行一组 `韦氏 [词性] \v1<分隔> v2…\ [每个变体一个音频标记]`，按官方 JSON 文档同组共用一对反斜线，分隔取 `pun` 加空格（无则“, ”），标签 `l`／`l2` 置于读音前后；结果中有多个不同组时才加词性，相同组合并；音频标记为该变体的官方地址或 `-`，有任一音频才写。从不标为 IPA。
- 官方示例 pajama：`韦氏 \pə-ˈjä-mə, -ˈja-\ …/p/pajama02.mp3 …/p/pajama01.mp3`，显示为一行 `韦氏音标 \pə-ˈjä-mə 🔊, -ˈja- 🔊\`；复制与笔记为 `韦氏 \pə-ˈjä-mə, -ˈja-\`。neutrophil 为假定样例（未取真实返回）：`\ˈnü-trə-ˌfil 🔊, ˈnyü-\`。
- 音频映射：第 i 个标记只属于第 i 个变体，各按钮只播自己的文件；数量不符时该行不播放；片段不会拿到别的变体的音频。
- 旧历史行（每变体一行）不迁移：显示时（卡片、历史、生词笔记）没有词性且以“-”开头或结尾的片段行并入上一行；存储与复制原样（去掉音频地址）。
- 前端：`shared/requestPreviewActions.js` 的 `dictionaryPhonetic`（标签、词性、读音、纯文本、逐变体音频）、新增 `dictionaryPronunciations`、`dictionaryCopyText` 用纯文本；`MW_AUDIO_URL` 全部替换为与提供方无关的 `dictionaryAudioSource(url)`（返回 merriam_webster／youdao／空）；`DictionaryResult.jsx`、`notes/vocabularyEntryModel.js` 相应修改。

## 有道原声（HOF-015 r2）

- **用户决定（2026-11-22）**：采用有道非公开的发音地址 `dict.youdao.com/dictvoice`（与现有查词所用 jsonapi 同一来源，无公开许可条款，可能随时失效），不申请官方 API。
- 后端 `youdao_audio_url`：把 `ukspeech`／`usspeech`（如 `evidence&type=1`）转成 `https://dict.youdao.com/dictvoice?audio=<URL 编码的词>&type=1|2`，拒绝口音不符的值；缺少该字段时按词头（`return-phrase.l.i`，归档样例中字段内容即词头）生成；两者都无时该行无有道按钮、保留本机朗读。行格式 `英 /ˈevɪdəns/ <地址>`、`美 /…/ <地址>`。CSP `media-src` 加入 `https://dict.youdao.com`（保留韦氏）。
- 前端只接受该主机与路径、英行 type=1、美行 type=2；仅点击时取音频、同时只播一个、停止规则同韦氏；提示“单击后从有道词典获取原声”；失败显示提示并给出明确的同口音本机朗读选择，从不静默替换。
- 本人只读核对（经用户决定使用该地址后，单次 HEAD 请求，词 `evidence`，不含用户资料）：HTTP 200、`audio/mpeg`、无重定向，CSP 不会拦截。

## 改动文件

- 后端：`translation/transports.py`、`backend/app.py`。
- 网页：`shared/requestPreviewActions.js`、`shared/locales/en.json`（+1、−3）、`translation/SelectionTranslation.jsx`、`DictionaryMenu.jsx`、`DictionaryResult.jsx`、`dictionaryAudio.js`、`selectionWindow.js`、`selectionTranslation.js`、`selection-translation.css`、`dictionary-menu.css`、`dictionary-result.css`、`notes/vocabularyEntryModel.js`、`reader/ReaderPage.jsx`（仅上述删除）。
- 测试：新增 `tests/web/selection-popup-density.test.mjs`；更新 `dictionary-audio`、`action-hint`、`selection-lookup-entry`、`selection-window`、`test_english_dictionaries.py`、`test_dictionary_details.py`、`test_core_api.py`。

## 验证

- 子代理：后端 1178 项通过（1 跳过）、网页 851/851、`lint-imports` 4 项契约；临时实例（后端 8439 模拟传输、Vite 5183、新标签）实测上表，两个韦氏按钮分别请求各自文件，失败显示提示与“改用本机朗读”，网络记录中无点击前的韦氏或有道请求。
- 全量 QA `20261122-185121-429032-full` PASS（6 步，含 ENG-20261122-016）后构建并重启 8421 `index-KhAlQZPD.js`；响应头 `media-src 'self' https://media.merriam-webster.com https://dict.youdao.com`；已部署包含旋转与有道提示文字。部署前后论文 1177、笔记 4026、聊天 255 不变。
- 未测：真实韦氏与有道在浏览器中的播放；真实 neutrophil 返回；200%、深色、触屏；独立 QA。
- 没有正式数据操作。

## 待 PM 确认

1. 切换词典不再冻结未调整过的卡片尺寸（按 PD-STC-006“未手调随内容”理解为优先于 PD-STC-002“保持当前窗口尺寸”）。
2. 只移动过的卡片保留位置，高度仍随内容；只有缩放才固定尺寸。
3. 手动最小高度 96px。
4. `pun` 位置按官方示例取前一读音的 `pun`；标签若含“, ”或“; ”则该行不播放。
5. 有道地址为非公开接口（用户已决定），按词头生成的回退基于归档样例推断。
