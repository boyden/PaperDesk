# ENG-20261121-010：扩展保存相同 PDF 时也提供替换；“检查此页”识别页面 PDF 下载链接

- 2026-11-21（America/New_York）；开发工程师（Claude 开发聊天）。用户直接决定与报告，无交接编号，按轻量流程执行。由本聊天派出两个子代理并行实施，本人排查、统一全量 QA 与部署。均为开发自测，不是独立 QA。
- 前序：[ENG-20261121-009](2026-11-21-009-popup-row-update-check.md)（检查更新、`update_of`）。
- **与现行需求的关系**：PD-EXT-001 原写“相同字节为已有论文（existing），不替换”。本记录按用户决定改为扩展导入相同字节时也给出“替换 PDF / 不替换”。`docs/PRODUCT_PROMPT.md` 由 PM 维护，本记录未修改，需 PM 同步需求文字。

## 相同 PDF 也提供替换

- **排查**：用户反馈“明明一样的 PDF，不显示替换”。正式库只读查询：该 Cell 论文的扩展导入记录连续 6 次均为 `existing`，即提交的 PDF 与库中文件 SHA-256 完全相同，当时规则不提供替换，弹窗只显示“已在文献库”。向用户说明替换相同文件不会改变内容后，用户选择“始终提供替换”。
- **规则**（仅扩展导入；文献库本地上传不变，仍为 existing）：
  - `pending_imports.submit(..., ask_same_file=False)` 新增参数，只有扩展适配器（`integrations/extension/access.py`）传 `True`。
  - 相同字节（普通保存和带 `update_of` 的检查更新）返回 `pending`：`kind:'same_title'`、`same_file:true`、`papers` 只含拥有这些字节的论文；检查更新另附 `update_of`、`title_match:'same'`。不经确认标题步骤；该论文仍拥有这些字节时不提供“作为新文献导入”“补 PDF”。
  - **替换**：不写入 PDF 字节，PDF 文件、页文本、笔记及锚点、图片区域、阅读位置和论文行都不变；同一事务内把扩展的 `page_url` 记为当前来源（旧来源行留作历史），发表载体按普通替换同一规则（`import_venue` + `records.apply_venue`：空或自动值更新，人工值保留并给候选）。导入记录为 `replaced`（核对过：网页端的 replaced 处理不读此记录，扩展中只表示已在库，设置页只统计 imported）。弹窗行下注明“与库中文件相同：PDF 内容和笔记未改动，来源已更新为此网页。”
  - **不替换**：不写入，记录 `existing`，弹窗显示“已在文献库”（检查更新时为“文件相同”）。
  - **文件夹**：等待决定期间不加入；替换或不替换时加入保存前所选文件夹（延续原 existing 加入文件夹的规则）；等待期间被删除的文件夹跳过，不阻塞决定；提交时已不存在的文件夹仍整次失败。不同字节的替换仍不改文件夹。
  - 等待期间该论文被删除或换了 PDF：不替换会丢弃暂存；普通保存的“导入”丢弃暂存并返回 unknown，由扩展重新获取后重新判断；检查更新只能不替换。等待同标题或确认标题时字节已进入文献库，则转为相同文件的等待并标 `changed`。
  - 重放：重试同一请求编号重放等待或已结束的状态。启动时 `recover` 保留相同文件的等待（其字节本就在库中），其他等待的清理规则不变；结束时若已有记录结果，顺带删除该请求遗留的暂存。
- **影响**：每次再次保存相同 PDF 都会产生一个等待决定的项目，计入每个连接 50 个待处理上限。替换时会再解析一次暂存 PDF 以读取发表载体。
- 改动：`library/pending_imports.py`（模块说明改为新规则；`submit`、`_same_file`、`_hold`、`_settle_same`、`_candidates`、`view`、`recover`、`_settle`），`integrations/extension/access.py`，扩展 `lib/tasks.js`（`pending.sameFile`、结束后 `identical:true`）、`lib/labels.js`、`lib/i18n.js`、`popup.js`。

## “检查此页”识别页面 PDF 下载链接

- **排查**：用户报告 Wiley 阅读页 `pathsocjournals.onlinelibrary.wiley.com/doi/epdf/10.1002/path.70120` 检测不到 PDF。经用户此前同意使用 Claude in Chrome，在用户 Chrome 中只读打开该页：该页是脚本加载 PDF 的阅读器（扩展只监听主框架、子框架和 object 类型的 PDF 响应），没有 `citation_pdf_url` 和 PDF alternate 链接；页面有下载按钮 `<a class="download list-button" href="/doi/pdfdirect/10.1002/path.70120?download=true">PDF • 9.9 MB</a>`。在页面中带 Cookie 请求 `/doi/pdfdirect/10.1002/path.70120`（带或不带 `download=true`）均返回 200 `application/pdf` 约 10 MB；两次下载相差 5 字节（Wiley 每次下载加印记）。只读，未保存，已关闭标签页。
- **规则**（`lib/detect.js`，只在用户点击“检查此页”时运行）：
  - 页面脚本 `readDeclaredPdfLinks` 另外返回 `links`：href 或文字/aria-label/title 含“pdf”的链接，最多 40 个，文字截至 100 字。
  - 仅当页面没有 `citation_pdf_url` 和 PDF alternate 时才使用链接；须为 http(s)、非 PaperDesk 自身、与页面同一站点（新函数 `siteOf`：主机名末两段，co.uk 等国家域名取末三段；子域名算同站，仿冒主机不算）、不是页面自身（忽略 `#` 和 `download` 参数）、路径不含 `/epdf/`、路径或文字不像补充材料（suppl、supporting、appendix、SI）。
  - 满足其一：文字恰为“PDF”“Download PDF”或带大小（如“PDF • 9.9 MB”）；或路径以 `.pdf` 结尾、含 `/pdf/`、`/pdfdirect/`、`/pdfft`、`showpdf`。
  - 文字匹配的排在仅路径匹配之前；去掉 `download` 参数后去重（同时有两种时保留无参数的那个；只有带参数的就原样使用）；仍最多 3 个候选。候选的来源页为文章页，带页面标题和发表载体；文件名如 `path.70120.pdf`。下载后仍须通过 `%PDF-` 校验。

## 验证

- 测试：后端相关四个文件 69 项、`pytest tests/backend -k "import or extension or library"` 121 项、后端全部 975 项（子代理运行）；扩展 103/103（`detect.test.mjs` 11 项，其中 4 项新增）。
- 全量 QA `20261121-194559-491857-full` PASS（6 步）。
- 重启 8421（网页包未变）。部署前后论文 1173 篇、笔记 4026 条。
- 未测：真实 Chrome 中保存相同 PDF 后的替换/不替换、Wiley 页面经扩展后台实际获取 PDF、其他出版商的链接写法；独立 QA。扩展需在 `chrome://extensions` 重新加载。
- 没有正式数据操作。
