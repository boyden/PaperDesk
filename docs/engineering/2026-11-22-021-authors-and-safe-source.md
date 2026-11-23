# ENG-20261122-021：导入读取完整作者、用户核对作者、来源未知与安全网址

- 2026-11-22（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的子代理实施，本人统一全量 QA、部署与文档。开发自测，不是独立 QA。
- 交接：[HOF-20261122-023 r1](../product/2026-11-19-001-browser-pdf-import.md#hof-20261122-023-r1)（PD-LIB-016、PD-EXT-001、PD-RDR-002）。

## 原因（正式库只读）

- PH2ST 论文已不在库中：`server.log` 显示从扩展保存两次、删除两次（`ba30001a…`、`1e9645cc…`），`extension_imports` 两条为 `imported`，其 `paper_sources` 随删除移除，日志从不记录 `page_url`。以下原因由代码与库内其他论文推断，未能用该篇本身文件核对。
- **作者**：Elsevier PDF 的 Author 字段只有第一作者；`rules.pdf_authors` 只在首页作者行以 and/& 结尾时才用，Elsevier 作者行无 and，且用字母上标与 `∗`（U+2217），旧标记规则不识别，于是回落到一个名字；导入也未读 XMP `dc:creator`（Elsevier 中为完整有序列表）。全库 1173 个 PDF（只计数）：旧方法 ≤1 位作者 896 篇，新方法 494 篇；418 篇变长，1 篇变短（旧结果把机构词当作人名）。
- **来源**：打开 PDF 时其自身地址成为扩展的 `page_url`；ScienceDirect 为带 `X-Amz-*` 参数的签名 S3 链接，扩展与 `library_service.web_url` 都丢弃超过 2048 字符的地址，于是未记录、来源未知；`readerDetailsModel.readerSource` 把未知映射为“已上传 / Uploaded”。短于 2048 的签名链接则会连签名一起保存并显示——此泄露一并修复。无法确定 PH2ST 属哪种情况。
- 导入时没有联网查询，本次也未新增；唯一的 Crossref 请求在下述用户发起的核对中，经现有 Send 步骤。

## 改动

- **导入作者**（`backend/library/rules.py`、`pdf_import.py`）依次取：① XMP `dc:creator`（≥2 项且首项即 Author 字段的名字或该字段为空；去掉学位与 Prof/Dr）；② Author 字段拆分（同前）；③ 以 and 结尾的首页作者行（同前，标记新增字母与 `∗`）；④ 新增 Elsevier 式逗号列表（除末行外每行以逗号结尾，末行无逗号且其后为空行、机构或邮箱）。不确定时（省略号、列表未明确结束、非人名）保留单个名字；单作者结果不再视为必然完整，可由下述核对补全。
- **核对作者**：复用已有元数据修复流程（预览 → Send → 审阅 → 应用）。后端 `metadata_repair.py` 预览新增 `check_authors: true`，只查作者：有 DOI 时按 DOI 查一次 Crossref，无 DOI 时用现有 arXiv／DBLP／预印本线索；候选仍须 DOI、标题（≥0.92）匹配且有作者。`rules.author_completion` 判为：complete（已存名字按序都在，补入缺少的、保留已存拼写，唯一可保存）、same（无可补）、conflict（已存名字缺失或顺序不同，可能为人工编辑，只显示不写入）。应用带 `only_authors: true`，且仅当已存作者自预览后未变才写，否则提示已过期。批量修复也纳入有 DOI 的单作者论文。阅读器 `ReaderAuthorCheck.jsx`：资料中作者名后的“核对作者”，对话框显示将发送的内容 → Send → 有序列表（标出新增）→“保存作者”。
- **来源安全网址**（`rules.safe_source_url`，用于 `service.record_source`、`service.paper_source`、`integrations/extension/access.py`；扩展 `lib/paperdesk.js` 的 `safeSourceUrl` 同规则）：总是去掉片段与用户名密码；含签名参数（`X-Amz-*`、`X-Goog-*`、CloudFront Signature/Key-Pair-Id/Policy、Azure SAS）的链接整体不保存、来源保持未知；其他疑似密钥参数（token、session、key、code、password、hash、md5、sid、tid 等）删除后保留其余地址；在 2048 长度检查前清理，待导入暂存只含安全形式。已有行按安全形式显示、不改写；替换时新链接无安全形式则来源未知、旧行保留为历史。同文件去重与现有来源保护不变。无用户手动更正来源的字段（待 PM）。
- **显示**：只有本机上传显示“已上传 / Uploaded”，未知或不可用显示“来源未知 / Source unknown”；en.json 中“来源未知”的英文由 “Unknown source” 改为 “Source unknown”（该键也用作 `SelectionTranslation.jsx` 中翻译服务的兜底名称，一并变化）。

## 改动文件

- 后端：`library/rules.py`、`pdf_import.py`、`service.py`、`metadata_repair.py`，`integrations/extension/access.py`。扩展：`lib/paperdesk.js`。网页：`reader/readerDetailsModel.js`、`ReaderTools.jsx`（3 处小改）、`reader-info.css`、新增 `ReaderAuthorCheck.jsx`，`library/MetadataRepair.jsx`，en.json。
- 测试：`test_pdf_import_authors.py`（+7）、`test_paper_sources.py`（改 1 项、+4）、新增 `test_author_check.py`（6 项）、`reader-details-model.test.mjs`（+2）、`tests/extension/tasks.test.mjs`（+4）。

## 验证

- 子代理：后端 1238 项通过（1 跳过）、网页与扩展 988/988、`lint-imports` 4 项契约、`git diff --check` 无问题。
- 全量 QA `20261122-193836-363443-full` PASS 后部署 8421 `index-CTnjq84f.js`；论文 1176、笔记 4026、聊天 259 部署前后不变。**扩展需在 Chrome 重新加载**后才使用新的来源清理。
- 正式库只读计数：1176 篇中 1172 篇无当前来源行，部署后显示由“已上传”变为“来源未知”（仅显示变化，未改数据；记录来源之前的本机上传无法与未知区分）；无论文有 `local` 来源行；4 个网页来源已安全、显示不变。12 篇有 DOI 的单作者论文进入批量修复的作者核对；22 篇无作者。
- 未测：浏览器、真实 Chrome、真实 Crossref；独立 QA。没有正式数据写入。
- 另见（未改）：论文 `ffccd686` 所有作者存为一个分号字符串；PDF Author 字段含人名加机构时（如 `476da997`）现有拆分产生错误人名。

## 待用户／PM

1. 1172 篇由“已上传”改显示“来源未知”是否可接受。
2. 签名链接一律记为未知（仅路径无法打开），其他密钥参数删除后保留地址。
3. 是否增加手动更正来源的字段。
4. PH2ST 已删除，重新导入后新代码应能从 XMP 或首页读到完整作者，否则可点“核对作者”补全（用户操作）。

## 追加（2026-11-23）：阅读器“核对作者”已移除

- 用户决定移除阅读器资料中的“核对作者”入口及其专用参数，见 [ENG-20261123-006](2026-11-23-006-remove-reader-author-check.md)。批量元数据补全中对单作者且有 DOI 的论文的作者补全保留。
