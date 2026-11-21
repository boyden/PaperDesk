# ENG-20261121-006：单一当前来源、扩展由用户保存并选文件夹、连接区精简、阅读器资料直接管理文件夹

- 2026-11-21（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出两个子代理并行实施（后端与扩展；阅读器资料），本人部署核对。均为开发自测，不是独立 QA。
- 交接：
  - [HOF-20261121-002 r1+r2](../product/2026-11-19-005-product-self-review.md#hof-20261121-002-r2)（来源记录；r2 取代 r1 的多来源呈现）
  - [HOF-20261119-001 r17、r18、r19](../product/2026-11-19-001-browser-pdf-import.md#hof-20261119-001-r18)（扩展连接信息、用户决定保存及选文件夹、连接区）
  - [HOF-20261120-008 r2](../product/2026-11-19-005-product-self-review.md#hof-20261120-008-r2)（阅读器资料文件夹）
- 关联：[ENG-20261121-001](2026-11-21-001-seven-product-decisions.md)（原 `article_url`）、[ENG-20261121-003](2026-11-21-003-extension-same-title.md)（同标题待处理）。

## 来源（HOF-20261121-002 r2）

- **协议**：扩展上传字段 `article_url` 改为 `page_url`，内容为用户导入时所在页面：“检查此页”时为文章页，打开 PDF 时为该 PDF 页，网页内嵌 PDF 时为标签页地址；下载不发送（只知道文件地址，来源页常被截成站点根）。旧客户端发送的 `article_url` 被忽略。
- **每篇一个当前来源**：`paper_sources` 新增 `pdf_sha256`，当前来源是 `pdf_sha256` 等于 `papers.sha256` 的那一行；旧 PDF 的行保留为历史，不删除。`library_service.paper_source` 和 `record_source` 取代 `paper_sources`、`add_source`；`metadata_repair` 只用当前来源。
- **记录时机**：`pdf_import.ingest` 只在写入 PDF（新论文或补 PDF）时记录，相同字节不记录；`replace_pdf(..., source=)` 在替换的同一事务内记录。本地同标题替换和阅读器“替换 PDF”记为本地上传，扩展替换记为其 `page_url`。不替换、取消、相同文件、写入失败都不改来源（有注入 `os.replace` 失败的测试）。
- **返回给前端**：论文数据去掉 `sources`，改为 `source`：`{"kind":"web","url":…}`、`{"kind":"local"}` 或 `null`（未知）。阅读器资料中网页来源显示为链接（新标签打开，`rel="noopener noreferrer"`），本地上传、未知或不可用的网址显示“已上传 / Uploaded”。
- **一次性升级**（`library_service.migrate_sources`，在 `context.initialize` 中，仅在缺少该列时执行，保留所有行）：只有恰好一行的创建时间不早于论文的 `updated` 时才标为当前（每次 PDF 变化都会更新 `updated`，因此那一行必然对应当前 PDF）；零行或多行时来源为未知，不按顺序或 DOI 猜测。之后编辑过题录的旧论文也会显示“已上传”。
- **备份恢复**：随行恢复该列；会让某个 PDF 出现第二个当前来源的行作为历史插入；旧格式备份按同一规则判断。

## 扩展（HOF-20261119-001 r17–r19）

- **r18 用户决定保存**：检测到的 PDF 只生成“已发现”候选，弹窗每行显示名称、文件夹选择、“保存到文献库 / Save to library”和忽略（✕）。删除自动导入开关及 `setAutoImport`，已存的 `autoImport` 在下次启动时清除，已有任务保留。保存失败保留所选文件夹可重试。图标把已发现候选计为待处理。网页端设置文案不再提“自动导入”。
  - 新字段 `folder_ids`（JSON 列表）：新论文在同一事务中加入这些文件夹；相同字节为已有论文添加归属；替换和不替换不改文件夹；所选文件夹已被删除时整次保存失败（400“文件夹不存在”），不写入。
  - 新接口 `POST /api/extension/v1/folders` 返回文件夹树，已配对连接可用，不需要论文。
  - **文件夹读取失败的原因**：服务端按连接 ID 记录每次导入结果，文件夹读取（`membership`、`add_to_folders`）只查当前连接 ID。“更换连接”或重新配对会为同一扩展生成新 ID，而扩展保留原任务列表，于是此后所有旧任务的文件夹读取都返回 404。新测试复现了这一点。修复：按同一扩展来源的所有连接查找结果（`_owners`），同时避免重试在新连接下重复导入；其他扩展安装仍为 404。另外，保存前的选择器原来没有论文可查，现在改用新的文件夹接口。
  - **未确认**：404 通常显示服务端的中文说明，而截图中的“Could not read folders”出现在离线、服务端错误或后台无响应时，截图当时也可能是服务重启等情况；未核对截图时刻的服务日志。
  - 选择器状态：读取中、失败（重试，并提示可保存到未分类）、无文件夹、之前所选文件夹已被删除。
- **r17**：当前标签页是 PaperDesk 时去掉整个站点行；“已连接”可聚焦，悬停或键盘聚焦时显示实际连接的服务地址（CSS 提示，`aria-describedby` 指向隐藏的“服务地址 …”文本）。
- **r19**：连接区一行：状态、“管理 / Manage”、“⋯”菜单（更换连接、断开连接，断开仍需确认）；Enter/Space/下方向键打开，方向键移动，Esc/Tab 关闭并回到“⋯”，点击外部关闭；去掉原“更多”展开行，窄时换行。
- 顺带修复确认标题区一个多余的“false”文本节点。
- 文件夹校验提示改为中文（“文件夹选择无效 / 文件夹不存在”）并补英文。

## 阅读器资料文件夹（HOF-20261120-008 r2）

- 新增 `reader/ReaderFolderRow.jsx`；`readerDetailsModel.js` 新增 `readerFolderRow`、`folderTreeOrder`、`folderMembershipPatch`、`saveReaderFolders`、`readerSource`，`presentReaderDetails` 始终保留 `folder_ids`。
- 资料摘要始终显示文件夹行：无归属时为“＋添加 / Add”；有归属时文件夹名为一个按钮，悬停显示完整路径；未知文件夹显示“文件夹信息暂不可用”，不显示 ID。
- 点击后同时读取最新论文和文件夹，读取中显示状态，失败显示真实错误及“重试 / 取消”。行下方展开对话框，按树顺序列出全部文件夹（完整路径），当前归属已勾选（复用文献库的 `FolderMemberships` 和 `moveTreeRows` 排序）。
- “完成”以一次 PATCH 提交 `folder_ids` 及 `expected_fields`，经原 `onUpdate` 刷新文献库；未改动不写入；移出最后一个文件夹时提示“已移出，文献现在在未分类”。“取消”或 Esc 不写入。保存失败保留选择并显示真实错误；409 时重新读取论文、显示当前归属并提示“文献归属已变化，已刷新，请重试”。焦点进入第一个复选框，Tab 限制在对话框内，关闭后回到行按钮。PDF 和笔记不变。

## 验证

- 后端：`test_paper_sources.py` 重写（20 项）；`test_browser_extension.py` +4（文件夹接口、保存时 0/1/多个文件夹及已删除文件夹、相同字节带文件夹、重新配对的根因）；`test_extension_same_title.py`、`test_mcp_tasks.py`、`test_model_preview_and_write_limits.py` 随 `source`、`page_url` 更新。
- 扩展：`worker.test.mjs` 改为不自动导入（带文件夹保存、忽略、文件夹读取失败后重试、文章页/PDF 页/内嵌页的 `page_url`、`autoImport` 清除）；`tasks`、`popup-model`、`folder-picker`、`detect` 测试更新。子代理还在模拟 `chrome` 接口的临时页面中以 360px 加载了真实弹窗（不是真实 Chrome）检查文件夹失败重试、勾选后保存、PaperDesk 标签页无站点行、悬停提示和菜单键盘操作。
- 网页：`reader-details-model.test.mjs`（16 项）、`library-settings-simplicity`、`author-list-and-density` 更新。
- 全量 QA `20261121-135208-203438-full` PASS（后端 948、JS 774 含扩展、MCP、导入契约）。
- 构建并重启 8421 `index-BpD1ing_.js`。正式库 `paper_sources` 升级前后均为 0 行，新列 `pdf_sha256` 已加入；`GET /api/papers/lcmejk` 返回 `source: null`，不再有 `sources`。论文 1172 篇、笔记 4026 条，部署前后一致。
- 未测：真实 Chrome 中打开/下载 PDF 不入库、带文件夹保存、离线重试、三种页面的 `page_url`、重新配对后旧任务的文件夹、键盘聚焦提示、200% 与最窄弹窗、阅读器资料文件夹的实际操作和窄栏；独立 QA。扩展需在 `chrome://extensions` 重新加载。
- 未更新 FEATURE_STATUS 与使用手册（交接要求按实际结果更新，待 QA 后处理）。
- **正式库数量变化（非本人操作）**：上一批部署时为 1173 篇，此后服务日志有两次浏览器发起的删除（`fceaa52a…`、`eea4d3d3…`，第 65677、66144 行），现为 1172 篇（期间另有一次新增）。本人未在该时段操作浏览器，测试只用临时库。用户已确认这两次删除是本人操作（“Yes, that was me”），无需恢复。
- 没有本人执行的正式数据操作；表结构升级随启动自动执行，未改动数据行。
