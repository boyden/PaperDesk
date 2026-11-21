# ENG-20261121-009：扩展条目同排与英文 Save、已在库论文检查更新、空状态精简

- 2026-11-21（America/New_York）；开发工程师（Claude 开发聊天）。由本聊天派出的子代理实施，本人统一全量 QA 与部署。均为开发自测，不是独立 QA。
- 交接：
  - [HOF-20261119-001 r24](../product/2026-11-19-001-browser-pdf-import.md#hof-20261119-001-r24)（条目排版与语言）
  - [HOF-20261119-001 r25](../product/2026-11-19-001-browser-pdf-import.md#hof-20261119-001-r25)（已在库时检查同网址新版本）
  - [HOF-20261119-001 r26](../product/2026-11-19-001-browser-pdf-import.md#hof-20261119-001-r26)（空状态）
- 前序：[ENG-20261121-008](2026-11-21-008-popup-list-and-pdf-authors.md)（统一列表、文件夹弹出框、紧凑条目）。

## 用户报告的弹窗报错

- 用户截图中 `chrome://extensions` 错误页的三条错误（`M.recentTasks is not a function`、`replaceChildren`/`contains` of null）与当前源码不符：当前 `popup.js` 已无 `recentTasks`，`popup.html` 已有 `#pop-layer`，报错指向的第 846 行现为注释。判断为开发中途文件半更新时打开弹窗留下的旧错误（未打包扩展每次打开弹窗都从磁盘读取文件）。已请用户清除后重新加载复核；未能本人在真实 Chrome 确认。

## r24 条目排版与语言

- **英文“保存”**：`i18n.js` 已有 `'保存': 'Save'`，但映射与按钮都在 96ae5e6 才加入，晚于交接时间，截图应对应中间状态。新增测试：任一中文界面文案缺少英文即失败。
- **拆行**：`body{width:320px;max-width:100%}` 在视口偏窄时会收缩，按旧 CSS 在 0 宽视口实测出名称宽 0、“Save”逐字竖排、图标独占一行，与截图相符；Chrome 弹窗尺寸是否真会造成该窄视口未在真实 Chrome 验证（推测）。
- 修改：`popup.css` 中 body 固定 320px（去掉 `max-width:100%`），右侧操作区 `flex:0 0 auto` 不再被压缩。标题下只显示状态与站点，发现方式和网址移入悬停提示；无内容时不显示第二行。
- **取舍待 PM/QA**：视口确实窄于 320px 时改为横向滚动而非自适应，与 r20“自适应”的字面不同。
- 实测（真实 Chromium 渲染真实弹窗文件、模拟 chrome 接口，视口 320×600，无横向滚动）：`showPdf.pdf` 图标 23–37、名称 43–176、文件夹 184–212、Save 216–265、✕ 269–297，同在一行；`PIIS153561082600471X.pdf` 名称在 133px 处省略；中文“保存”218–265；已在库行名称 43–229、文件夹 237–265、检查更新图标 269–297。

## r25 已在库时检查更新

- **原因排查**：`lib/tasks.js` 的 `addCandidate` 对已列出的同网址任务（任何状态）直接复用，再次打开或下载同一 Cell 网址不会生成候选，也不会重新获取，所以只会显示原来的“已在文献库”，无法比较网址上是否已有新版 PDF。另一途径是字节完全相同时后端返回 `existing`。截图无哈希或任务编号，用户当时属于哪种情况无法从源码判定。
- **扩展**：已在库的行增加图标按钮“检查更新 / Check for update”（28×28，含提示和无障碍名称）。点击后用新的请求编号重新获取该网址，携带同一 `page_url`、标题和发表载体，不带文件夹，替换原行；进行中可“取消检查”；重复点击不会开始第二次。结果：
  - 字节相同且是本行论文：显示“文件相同 / Same file”；相同字节属于另一篇论文时显示其“已在文献库”。
  - 字节不同：进入原 r15/r16 的“替换 PDF / 不替换”决定，只针对本行论文；标题不同或无法读取时附说明并显示 PDF 自身标题。确认前不替换。
  - “不替换”、取消或失败后关闭会恢复原行（可再次检查）。检查不会走“确认标题”步骤，也不提供“作为新文献导入”，因此不会新建论文。
  - 没有站点权限时沿用“允许并重试”。
- **接口**：`POST /api/extension/v1/imports` 新增可选表单字段 `update_of`（论文 ID，最长 128 字）。
  - 已记录的请求编号照常重放。
  - 该论文必须出现在本安装（同一扩展来源的所有连接）的导入记录中且仍存在，否则 404“找不到要检查更新的文献，可能已在PaperDesk中删除；未写入任何内容”，不读写任何内容；本地上传或其他扩展安装的论文同样拒绝；格式不符 400。
  - `update_of` 与非空 `folder_ids` 同时出现时 400“检查更新不改变文件夹”。
  - 相同字节：返回拥有该字节的论文的 `existing`。
  - 不同字节：一律 `pending`，`kind:'same_title'`、`papers:[该论文]`，附 `update_of` 与 `title_match`（same / differs / unknown）；替换、补 PDF、不替换沿用原有在库锁内的复核；`import` 返回 409 `UPDATE_NO_IMPORT`；等待期间论文被删除则候选为空，只能不替换。替换时按原有替换代码把 `page_url` 记为当前来源。
- 后端改动：`library/records.py`（`candidate`）、`library/pending_imports.py`（`submit(update_of=)`、`_hold_update`、`_candidates`，仅检查更新时输出 `update_of`/`title_match`）、`integrations/extension/access.py` 与 `routes.py`（字段与归属校验）。网页端待处理视图在未设 `update_of` 时不变。

## r26 空状态

- 空列表只显示“暂无最近的 PDF / No recent PDFs”，删除原长句；检查结果、连接与权限错误仍各自显示，空状态不表示文献库为空。

## 验证

- 新增测试：`tests/backend/test_extension_update_check.py`（4 项）、`tests/extension/update-check.test.mjs`（6 项）；更新 `popup-task-list.test.mjs`、`worker.test.mjs`（模拟服务端支持 `update_of`，新增复用同网址任务的子测试）。扩展测试 98/98；`test_extension_same_title.py` + `test_browser_extension.py` 43 项、`test_local_import_same_title.py` 14 项通过。
- 全量 QA `20261121-183127-054670-full` PASS（6 步）。
- 重启 8421（网页包未变）。部署前后论文 1173 篇、笔记 4026 条。
- 子代理在模拟页面中点击验证：文件夹弹出框即时显示读取中、勾选后保存发送所选文件夹、✕ 发送取消、检查更新图标发送 `checkUpdate`。
- 未测：真实 Chrome 弹窗（包括旧 CSS 是否真会被压窄）、真实 Cell 或已授权站点的检查更新、深色模式、新图标的键盘焦点顺序；独立 QA。扩展需在 `chrome://extensions` 重新加载。
- 没有正式数据操作。
