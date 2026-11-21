# ENG-20261121-007：扩展临时 Referer 与 403 文案、弹窗 320px、导入识别发表载体、查词与翻译合一、文献列表标题就地编辑与五位作者

- 2026-11-21（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出四个子代理并行实施（扩展；文献列表；发表载体；选区入口），本人补扩展发送发表载体、扩展权限说明和架构页一行，统一全量 QA、部署与浏览器抽查。均为开发自测，不是独立 QA。
- 交接：
  - [HOF-20261121-006 r1+r2](../product/2026-11-19-001-browser-pdf-import.md#hof-20261121-006-r2)（已授权 PDF 直接保存、Cell 403、临时 Referer）
  - [HOF-20261119-001 r20](../product/2026-11-19-001-browser-pdf-import.md#hof-20261119-001-r20)（弹窗 320px）
  - [HOF-20261121-003 r1+r2](../product/2026-11-19-001-browser-pdf-import.md#hof-20261121-003-r1)（导入与替换识别发表载体）
  - [HOF-20261121-005 r1](../product/2026-11-17-014-dictionary-interactions.md#hof-20261121-005-r1)（合并查词与翻译入口）
  - [HOF-20261118-007 r29–r32](../product/2026-11-18-004-library-direct-actions.md#hof-20261118-007-r29)（标签按钮、标题就地编辑、作者五位）
  - [HOF-20261121-004 r1](../product/2026-11-19-005-product-self-review.md#hof-20261121-004-r1)（核心能力防退化基线）：作为工作规则接收；本批对核心能力的影响见下文，标题就地编辑已加防退化测试。

## 扩展（HOF-20261121-006、r20）

- **临时 Referer**：新增 `extension/lib/referer.js`。每次为保存而获取 PDF 时，用 `chrome.declarativeNetRequest` 会话规则为这一次请求设置 Referer：规则 ID 唯一，只匹配该地址（`|url|`，去掉片段）、`xmlhttprequest/other`、发起方为本扩展、`tabIds [-1]`（只作用于后台发起的请求，不影响网页），只设置 Referer。收到响应头时移除（与 ReadPaper 相同），网络错误、HTTP 错误、取消和 60 秒超时也移除；后台启动时清除遗留规则，新规则等待清理完成。并发请求各自一条规则。浏览器拒绝规则时仍照常请求并标记 `refererApplied:false`。不记录任何请求内容。
  - 取值：已知所在页面时，同源发送去掉片段的完整页面地址，跨源只发送页面的源加“/”（与浏览器默认策略一致，避免向其他站点发送完整文章地址），https 页面请求 http PDF 时发送 PDF 地址；不知道所在页面（下载）时发送 PDF 地址本身；打开的 PDF 页即 PDF 地址。**与 PM 文字的差异**：跨源时只发送源而非完整页面地址；如需完整地址，`refererFor` 改一行即可。Referer 不作为来源。
  - 权限：新增 `declarativeNetRequestWithHostAccess`（修改请求头本就需要该站点的访问权限，而 PDF 所在站点在获取前已授权；它不产生新的安装警告，`declarativeNetRequest` 会增加“阻止任何网页内容”的警告并在更新时停用扩展直至用户重新同意）。网页端扩展设置的权限说明补了这一项（本人添加）。
  - 重定向：规则只匹配第一个地址；跳转到其他主机后失败时，提示只写出该主机名（不含签名链接），并说明临时来源页只用于原地址。Chrome 在重定向中是否保留修改后的请求头未验证。
- **403 文案**：401 归为需要登录；403 新增 `forbidden`，提示“无法从此页面获取 PDF，不一定是未登录”，建议在浏览器中打开 PDF 或确认访问权限后重试；404/410 为未找到；60 秒内无响应头为 `timeout`。原有 HTML 登录页识别不变。
- **弹窗 320px**：`popup.css` 宽度由 360 改为 320；顶部品牌与状态可两行；任务行标题至少保留 140px，否则操作换到下一行（覆盖待保存候选与结果行）；长按钮内部换行；文件夹选择底部和设置站点行可换行；任务列表网格 `minmax(0,1fr)`，修正主机名把“失败”标记挤出边界的溢出。子代理在内置浏览器中用模拟 chrome 接口加载真实 `popup.js`/`popup.css`，中英文多种状态下均无超出 320px。
- **未能验证**：没有访问真实出版商站点，Cell 403 的原因未排查，不能声称 Referer 解决了该问题；Chrome 是否接受此规则写法、重定向时的请求头、真实后台重启后的清理、真实 320px 弹窗外观均需真实 Chrome 验证。

## 发表载体识别（HOF-20261121-003）

- **共用规则**（`library/rules.py`，纯函数）：`import_venue(page_venue, pdf_venue)` 供本地上传、扩展和 MCP 导入共用，页面值优先，其次 PDF 自身证据，否则为空。页面值只在该页标题与 PDF 可信标题一致时使用（`page_venue_matches`）。
  - `pdf_venue` 依次取：XMP `prism:publicationName`；形如引文的 Subject；第 1 页页眉（上 20%）和页脚（下 25%）中的“Published in / as a … paper at X”“Proceedings of …”、Elsevier、Nature、IEEE、ACS 等版式（正文引文不读）；bioRxiv/medRxiv 页眉；arXiv 编号页边戳或 `10.48550/arXiv.` DOI 记为“arXiv”（正式载体优先于页边戳）。
  - 不猜测：仅凭 DOI 前缀不判断；`clean_venue` 拒绝出版商、数据库和网站名、网址、DOI 和纯数字；arXiv 各种写法统一为“arXiv”。
- **来源标记**：`papers` 新增 `journal_provenance`（auto / manual / 空）和 `journal_candidate`，由 `records.migrate_venue_columns` 在启动时加列，不改写任何行。已有发表载体标记为空，与 manual 同样受保护——此前从未记录哪些值是自动识别的，没有可证明为自动的旧值，全部保护也不需要批量修改。
- **替换 PDF**（`venue_change`）：未识别不变；相同值不变；原值为空或为自动值时更新并标为自动；原值为人工或未标记时保留原值，新值存为候选。替换结果附 `venue:{outcome, value}`，不会因发表载体拒绝替换。“添加 PDF”同样适用。
- **接口**：扩展导入新增可选字段 `page_venue`（超过 1000 字或不可用、不匹配时忽略，导入照常）；论文数据新增 `journal_provenance`、`journal_candidate`；`PATCH /api/papers/{id}` 写 `journal` 时标为人工并清除候选，`journal_candidate` 只接受空字符串（忽略候选）。手动创建、元数据修复写入的发表载体标为人工。
- **扩展发送**（本人添加）：“检查此页”读取页面的 `citation_journal_title`、`citation_conference_title`、`prism.publicationName`、非网址的 `DC.source`，有 `citation_arxiv_id` 时为“arXiv”，经任务传给 `submit` 的 `page_venue`；直接打开的 PDF 和下载不发送。扩展不显示任何关于空发表载体的内容（r2）。
- **阅读器资料**：新增 `reader/ReaderVenueRow.jsx`。发表载体行始终显示：空时“＋添加 / Add”，有值时悬停或聚焦显示铅笔；行内输入，Enter 保存、Esc 和“取消”不写入并回到该行；冲突时保留草稿并提示。有候选时显示“识别到：X · 使用 · 忽略”。

## 查词与翻译合一（HOF-20261121-005）

- 浮条顺序为：复制、高亮、摘录、查词与翻译、提问、翻译设置、关闭（7 个图标）。新增 `translation/SelectionLookupButton.jsx`，删除 `DictionaryLookupButton.jsx`。
- **本地判定**（`shared/selectionActions.js` 的 `selectionIntent`，不联网）：先合并空白和换行（跨页与追加选区视为一段）；无字母数字时按钮禁用。长选区（PD-STC-001：超过 8 词、200 字符或 24 个以上汉字）→ 翻译；含句号类标点且至少 4 个汉字 → 翻译；内部有句子边界（. ! ? … 后接大写或数字）→ 翻译；两词以上且以 . ! ? 结尾 → 翻译；其余（单词、短语、无标点、不确定如“In this paper, we propose”）→ 查词。et al.、e.g.、i.e.、Fig.、Eq.、vs.、cf.、单字母缩写和 U.S. 形式不算句末。
- 每次点击只调用对应任务的默认服务一次；该服务不可用时按钮禁用并显示真实原因，不改用另一服务。
- 结果卡片底部有“翻译此内容 / 改为查词”切换：先保护已编辑的草稿，再以另一模式的默认服务对同一选区发起一次新任务；卡片宽度随模式（查词 320、翻译 360），用户保存过尺寸时除外；长选区不能切换为查词。切回已显示过的模式会重新请求，不恢复之前的结果（之前的结果在历史中）。历史、存为笔记、选区来源、长选区自动打开偏好和设置齿轮不变。
- 英文切换按钮使用新文案“Look up”（原“查词”键译为“Dictionary”，也用作历史中的任务类型）。架构页 `02-module-boundaries.md` 对应一行已改为新文件和新规则（本人修改）。

## 文献列表（HOF-20261118-007 r29–r32）

- **r29**：搜索旁标签按钮最小高 28px（原 34）、左右内边距 8px、间距 4px、字号 12px，图标 13px；清除按钮仍为 24×24。
- **r30/r32**：表格标题单元格恢复就地编辑：悬停或键盘聚焦显示铅笔（触屏常显），与年份、发表载体共用同一行内编辑与保存规则（Enter、点击外部、Esc、输入法、未改不写、冲突面板、最多三行），保存与菜单“重命名”同走 `onSaveFields`（带 `expected_fields`）。点标题文字仍在新标签打开，点铅笔不打开论文；菜单“重命名”保留。新增防退化测试：标题铅笔、编辑框、新标签链接、共用保存、菜单重命名或相关 CSS 任一被移除都会失败。
- **r31**：作者摘要按顺序最多显示五位，列宽不足时按实际测得宽度显示能完整放下的人数，+N 始终为总数减去显示人数，存储的作者列表不变；列宽变化时重新测量；只读表格同样规则并以提示列出全部作者。**开发取舍**：一位也放不下时仍显示第一位（以“…”截断），+N 计其余作者，不计这位被截断的作者，待 PM/QA 确认。

## 验证

- 新增测试：`tests/extension/fetch-referer.test.mjs`（9 项）、`tests/backend/test_venue_recognition.py`（14 项）、`tests/web/selection-lookup-entry.test.mjs`（14 项）；扩展 `worker`、`tasks`（含本人新增的 `page_venue` 发送测试）、`settings` 测试，网页 `author-list-and-density`（19 项）、`reader-details-model`（22 项）、`action-hint`、`reader-tidy`、`selection-toolbar-css`、`selection-window` 等更新。
- 全量 QA `20261121-151454-939060-full` PASS（6 步）；扩展测试 78/78。
- 构建并重启 8421 `index-BfSVAVAr.js`。正式库部署前后均为 1172 篇、4026 条笔记、1161 篇有发表载体；升级后 `journal_provenance` 全部为空（受保护），数据未改写。
- 内置浏览器：文献库 50 个标题铅笔、标签按钮高 28px；论文 lcmejk 资料面板显示发表载体“Medical Image Analysis”、来源“已上传”、文件夹“MIA、HER2、Pathology、AAAI2024”；控制台无错误。
- 未测：真实 Chrome 与 Cell（Referer、403、320px 弹窗、页面发表载体）、选区查词与翻译的实际调用与切换、标题就地编辑保存、作者列宽变化、发表载体编辑与候选、窄窗、英文、深色；独立 QA。扩展需在 `chrome://extensions` 重新加载。
- 没有正式数据操作；两个新列随启动自动加入，数据行不变。

## Cell 403 排查（2026-11-21，用户截图后）

- 用户截图中的弹窗文案仍是旧版“网站要求登录（HTTP 403）”，说明当时 Chrome 中加载的仍是本批之前的扩展，临时 Referer 和新 403 文案都未生效（扩展版本号仍为 0.1.0，扩展页无法区分版本）。
- 经用户同意，用 Claude in Chrome 在用户真实 Chrome 中打开该文章页（`cell.com/cancer-cell/fulltext/S1535-6108(26)00471-X`），在页面上下文请求 `action/showPdf?pii=S1535-6108%2826%2900471-X` 三次，只读，未保存任何内容：
  - 带 Cookie：200，`%PDF-1.7`，约 10.5 MB；
  - 带 Cookie 但不发送 Referer：同样 200；
  - 不带 Cookie：403，`cf-mitigated: challenge`，`server: cloudflare`，返回 HTML 验证页。
- 结论：该站点由 Cloudflare 防护，决定成败的是浏览器中该站点的 Cookie（验证通过记录），不是 Referer。扩展后台请求虽设 `credentials:'include'`，仍得到 403，推测后台请求未带上或未被接受这些 Cookie（例如被视为第三方请求，或 Cloudflare 拒绝扩展来源的请求）。后台上下文本身未能测试（Claude in Chrome 不能在扩展后台执行），需在 `chrome://extensions` 的 service worker 控制台复核。
- 可行方向（未实施，待用户/PM 决定）：后台请求返回 403 时，改为在该文章所在标签页内（`chrome.scripting.executeScript`，扩展已有 `scripting` 权限，不新增权限）用页面身份获取 PDF，再交给后台上传。
- **用户重新加载扩展后重试成功**（2026-11-21）：正式库新增论文 `tjpmob`“Decoding neutrophil spatial heterogeneity and clinical implications in breast cancer”，扩展导入记录状态 `imported`，发表载体自动识别为“Cancer Cell”（`journal_provenance=auto`），当前来源为该 `showPdf` 地址，论文数 1172 → 1173。即本批的临时 Referer 足以让该 Cell PDF 从扩展后台保存；上文页内获取的方向不再需要，草稿文件已删除，未提交。仍未验证的是 Referer 规则在其他出版商、重定向和后台重启清理中的表现。
- 附带发现：该论文作者只解析出第一位（“Yu-Zheng Xu”），PDF 首页列有多位作者；属于作者元数据解析，另见其他聊天的 ENG-20261121-005，本批未处理。
