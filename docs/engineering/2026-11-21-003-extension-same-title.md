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
- **正式库数量变化（非本人操作）**：本次部署后核对为 1172 篇、4026 条笔记（ENG-20261121-002 记录时为 1185 篇、4028 条）。服务日志显示 01:11 部署之后，浏览器经删除流程发出 13 次 `DELETE /api/papers/…`（日志第 59315–60026 行）。本人在该时段未操作浏览器，测试只用临时库。用户已确认这些删除是本人操作（“Yes, that was me”），无需恢复。
- 本人没有正式数据操作；账本表结构升级随启动自动执行，数据行不变。

<a id="r16"></a>
## r16：本地上传共用同一标题查重（MSG-20261121-ENG-005）

- 交接 [HOF-20261119-001 r16](../product/2026-11-19-001-browser-pdf-import.md#hof-20261119-001-r16)（PD-LIB-001 按实际标题查重、批量与恢复）。由子代理实施，本人部署核对。开发自测，非独立 QA。
- **共用规则**：新增文献库公开模块 `library/pending_imports.py`（列入 `PUBLIC_MODULES`），包含哈希优先、可信标题、整题匹配、待处理视图与 `revision`、`submit`（在 `ctx.lock` 内复核并写入）、`resolve`（check / replace / attach / import / keep 均在锁内复核）、暂存、列出、放弃与启动恢复，并为所有结果记录来源。扩展适配器中的同类代码（`_decide`、`_settle`、`_ingest`、`_pending`、暂存读写、`recover_staging` 及相关常量）删除，扩展只保留认证、请求校验、账本（经回调在同一事务中写入）、重放和响应映射。
- **接口**：
  - `POST /api/import` 新增可选 `request_id`（缺省时生成）；返回 `{status:'imported'|'existing', paper}` 或 `{status:'pending', id, pending:{…}}`，原 `duplicate` 字段删除。论文页“添加 PDF”（`attach_to`）不做标题检查。
  - 新增 `GET /api/imports/pending`（本地待处理列表）和 `POST /api/imports/pending/{id}`（`{action, paper_id?, revision?, title?}`）。
  - 扩展 `imports / resolve / lookup` 协议不变，只有“待处理过多”的文案改为通用文案。
- **暂存**：统一为 `<data>/import-staging/<owner>-<sha256(key)前32位>.pdf|.json`，`owner` 为 `local` 或扩展连接 ID；写法同 r15。每个扩展连接最多 50 个、本地最多 1000 个待处理。启动时 `pending_imports.recover` 先把 r15 的 `extension-staging/` 一次性迁入并删除旧目录，再按 r15 规则清理；“已处理”改为按文件哈希是否已属于某篇论文判断。用户磁盘上的源文件不读写以外的任何操作。
- **并发与重试**：两个入口都在锁内做最终复核与写入，本地与扩展同时导入同一标题只产生一篇。同一 `request_id` 重发：仍待处理时重放待处理状态，已导入时按字节去重返回 `existing`。本地没有结果账本，重复点击决定时返回 `unknown`（`replayed:true`），不重复写入；界面在请求进行中禁用按钮。
- **界面**：
  - `importBatch.js`：每个文件保留 `requestId`；状态为排队 / 新增 / 已在库 / 待确认 / 已替换 / 已添加 PDF / 未替换 / 失败 / 已取消；待确认和未替换不计入新增。
  - `ImportReport.jsx` 列出非普通新增的文件，统计行在非零时加上待确认、已替换、已添加 PDF、未替换，并提供“处理待确认（N）”。
  - 新增 `PendingImports.jsx` 对话框与 `pendingImportsModel.js`：同标题项显示完整标题和候选（标题、作者、年份、无 PDF、打开），“替换 PDF / 添加 PDF / 不替换”，多个候选时单选默认不选，未选不能替换；已无候选时“作为新文献导入 / 不导入”；标题待确认时可编辑并有建议标题；候选变化时显示提示。
  - `AppShell.jsx`：上传带 `request_id`；进入文献库和每批导入后读取待处理列表，关闭对话框或刷新后仍可处理；文献库工具栏显示“待确认导入（N）”；进度提示含待确认。
- **文件夹导入**：新论文和相同字节的处理不变（新论文进入该文件夹，相同字节为已有论文添加该文件夹归属，PD-LIB-002）；替换、添加 PDF、不替换都不改变文件夹归属；稍后确认导入的仍进入暂存时记录的文件夹。
- **限制**：文件夹导入先建目录文件夹，若其中文件全部未替换或待处理，可能留下空文件夹（原有行为）；暂存时记录的目标文件夹在决定前被删除，则确认导入失败，只能选择不导入。MCP `import_pdf` 仍只按字节去重，需求未涉及。
- **验证**：
  - 新增 `tests/backend/test_local_import_same_title.py`（14 项），`test_extension_same_title.py` 仅随重构调整，`import-report.test.mjs` 更新并新增 3 项。
  - 子代理全量 QA `20261121-023442-547331-full` PASS（Python 923、JS 725、MCP、导入契约 4 项）。
  - 构建并重启 8421 `index-CCNmEe9Y.js`；`GET /api/imports/pending` 返回空列表；正式库 1172 篇、4026 条笔记、扩展账本 5 行，与部署前一致；`import-staging`、`extension-staging` 均不存在。内置浏览器打开文献库正常加载。
  - 未测：真实文件选择、拖入、文件夹导入的混合批次，待处理对话框各种情形，刷新与重启后的恢复，中英文与窄窗，扩展弹窗与新后端的配合。独立 QA 未做。
- 没有正式数据操作。
