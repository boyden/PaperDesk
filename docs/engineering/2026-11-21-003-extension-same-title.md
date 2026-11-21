# ENG-20261121-003：扩展导入按实际标题查重并选择替换

- 2026-11-21（America/New_York）；开发工程师（Claude 开发聊天）。交接 [HOF-20261119-001 r15](../product/2026-11-19-001-browser-pdf-import.md#hof-20261119-001-r15)（PD-EXT-001 同标题冲突、冲突交互、后台及并发；PD-REF-003）。实施由本聊天派出的子代理完成；本人复核账本迁移、构建部署和正式库核对。均为开发自测，不是独立 QA。
- 关联：[ENG-20261121-001](2026-11-21-001-seven-product-decisions.md)（`article_url` 与替换不留旧 PDF）。网页端本机上传的导入规则未改。

## 协议

- `POST /api/extension/v1/imports` 新增可选字段 `page_title`（只在“检查此页”任务发送，取自 citation_title → DC.title → og:title，不用 `document.title`）。结果在原有 `imported / existing / deleted` 之外增加 `pending`：`{kind:'title'|'same_title', reason, title, suggestion, alternatives, filename, changed, papers:[{id, short_id, title, authors, more_authors, year, has_pdf, revision}]}`；重试返回同一待处理结果（`replayed:true`）。
- 新增 `POST /api/extension/v1/imports/resolve`，`{request_id, action, paper_id?, revision?, title?}`：
  - `check` 确认标题；`replace` / `attach` 需带候选论文及其 `revision`；`import` 只在已无同标题论文时允许；`keep` 放弃。
  - 返回结果、仍待处理（目标被删除、改名或换了文件时 `changed:true`）、`discarded`，或 `unknown`（暂存文件已不在，扩展重新获取）。已入账本的请求重放原结果。
- `imports/lookup` 也会返回 `pending` 及最新候选。
- 账本 `extension_imports` 的状态增加 `replaced`、`attached`；与此前去掉级联删除的升级合并为一次重建，在同一事务中复制全部行。
- 文献库：`pdf_import.ingest` 增加 `parsed=`、`title=`；`replace_pdf` 增加 `record=`（同一事务内写账本）和 `parsed=`；`read_pdf` 返回 `title_evidence`；`library/rules.py` 新增 `title_key`、`usable_title`、`page_title`、`comparison_titles`；`records.same_title`。
- 扩展：`submit(..., pageTitle)`、新增 `resolve(requestId, choice)`。

## 规则

- 先按哈希判断完全相同字节（“已在文献库”，不触发替换）；不同字节再按标题检查。
- 可信标题：“检查此页”页面的结构化标题（去掉首尾“| Author Information”之类页面附属段）、PDF 元数据标题、首页最大字号的连续标题行、导入时已存的标题。文件名、网址、DOI、“Microsoft Word …”、Author Information / Abstract / PDF / Sign in 等页面词、少于 6 个字符或少于 3 个字母的文本都不当标题。
- 比较前做 NFKC、合并空白、忽略大小写，整题匹配所有论文标题；不做局部或模糊匹配，不改写已存标题。
- 没有可用标题（`no_title`），或页面标题与 PDF 标题都不一致（`mismatch`）时，任务停在“确认论文标题”，不创建论文。没有页面标题、PDF 元数据与首页标题不一致时两者都参与比较，不判为不可靠（否则大多数自动导入都要人工确认）。确认标题后新建的论文使用确认后的标题。
- 同标题不同字节：任务显示“已存在同标题文献”、完整标题、各候选的作者、年份和“打开”入口，以及旧 PDF 将被替换、旧笔记位置可能无法定位的提示；操作为“替换 PDF / 添加 PDF / 不替换”。多个候选必须由用户选择，不预选。
  - 替换只对所选论文执行 `replace_pdf`：论文 ID、作者、文件夹、笔记保留，旧锚点标记，不新建记录。
  - 不替换不写正式库。
  - 目标被删除、改名、换了文件，或新文件已在库中时重新核对并再次显示，不静默覆盖。
- 替换或添加 PDF 时，“检查此页”的文章页同时作为该论文的网页来源加入（只增不删）。

## 暂存与恢复

- 位置：`<data>/extension-staging/<connection_id>-<sha256(request_id)前32位>.pdf` 和同名 `.json`（决定所需信息）。先写 PDF 后写 JSON，均经临时文件、fsync、替换。该目录不在 `pdfs/` 内，也不进备份包。
- `keep` 或 `check / replace / attach / import` 成功后只删除本请求的两份文件；失败时正式库和暂存文件不变，可重试。
- 启动时 `recover_staging`（在 `recover_replacements` 之后）保留完整的一对文件，删除 `.tmp`、缺一半的、无法读取的、已入账本的和超过 30 天的。
- 每个连接最多 50 个待处理任务，超过返回 409。
- 并发：重新核对与写入在 `ctx.lock` 内一起完成，同标题并发提交只创建一篇；重试和重复点击由账本重放。
- 扩展：新任务状态“待处理”，图标显示琥珀色“?”及待处理数量，优先于进行中和失败；状态存于 `chrome.storage`，打开弹窗时向 PaperDesk 刷新。自动导入不打开标签页。

## 验证

- 新增 `tests/backend/test_extension_same_title.py`（17 项）；扩展 `tasks.test.mjs` +2、`popup-model.test.mjs` +1、`worker.test.mjs` +1 组子测试。
- 子代理全量 QA `20261121-021800-926056-full` PASS（Python 909、JS 722、MCP、导入契约 4 项）。
- 本人复核账本升级代码：单事务内建新表、复制全部列、删除旧表、改名。部署前正式库账本 5 行、状态约束只含 imported/existing；构建并重启 8421 后仍为 5 行，约束已含 `replaced`；`data/extension-staging` 不存在暂存文件。前端资源未变（`index-f-fh2f5f.js`），本次改动在后端和扩展。
- 未测：真实 Chrome 中的弹窗待处理区（360 px、中英文、候选列表、标题输入）、图标标记、浏览器与 PaperDesk 重启后的恢复、真实出版商页面的 og:title / DC.title、真实 PDF 的多行标题提取。扩展需在 Chrome 中重新加载；manifest 版本未改。独立 QA 未做。
- **正式库数量变化（非本人操作）**：本次部署后核对为 1172 篇、4026 条笔记（ENG-20261121-002 记录时为 1185 篇、4028 条）。服务日志显示 01:11 部署之后，浏览器经删除流程发出 13 次 `DELETE /api/papers/…`（日志第 59315–60026 行）。本人在该时段未操作浏览器，测试只用临时库。待用户确认。
- 本人没有正式数据操作；账本表结构升级随启动自动执行，数据行不变。
