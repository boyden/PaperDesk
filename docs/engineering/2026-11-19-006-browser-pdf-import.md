# ENG-20261119-006：浏览器扩展自动识别并导入PDF（首批）

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（ENG），Claude 开发子聊天，worktree 分支 `worktree-agent-afe5df09c399cfe57`（起点 `118c6f4`）。本记录只含开发自测，不是独立 QA。
- 任务来源：用户要求实现；[HOF-20261119-001 / r1](../product/2026-11-19-001-browser-pdf-import.md#hof-20261119-001)（MSG-20261119-PM-007）。需求 PD-EXT-001～003、PD-LIB-001（读取主 checkout 未提交的最新 PRD 副本）。
- 通信入口：固定 `docs/COMMUNICATION.md`；本人未改 COMMUNICATION、FEATURE_STATUS、工程索引、PRD 及使用说明。
- 版本身份：`da9df50`（后端）、`1644602`（扩展）、`61fe6db`（设置界面）及本记录提交。

## 实际实施

| 改动 | 文件 | 结果 |
|---|---|---|
| 设置页管理会话（同源 Fetch Metadata＋HttpOnly cookie＋内存 CSRF，拒绝带 Authorization） | `app/backend/settings/admin.py`（新） | 供扩展配对使用；MCP 仍用 `mcp_access` 内同等检查（本次禁止改 MCP 文件），待后续迁到此模块 |
| 配对与导入：设置生成一次性配对码（8位、10分钟、5次错码作废、只存内存）；扩展从 `chrome-extension://<id>` 来源兑换，服务端绑定该来源并只回一次密钥（仅存 SHA-256，`extension-connections.json` 0600，不入备份）；同来源重配撤销旧连接；撤销后 403 | `app/backend/integrations/extension/access.py`（新）、`app/backend/integrations/extension/routes.py`（新） | 新数据表 `extension_imports(connection_id,request_id→paper_id,status)`，随 `context.initialize` 建表 |
| 导入走同一 `paper_import.ingest`（80 MB/1500页/哈希去重/无文件夹/不改已有论文）；先验 `%PDF-` 签名；request_id 结果在导入事务内记账，回包丢失可 `imports/lookup` 对账或原 id 重发而不重复导入；论文删除后记账级联消失 | 同上 | 返回 imported/existing＋id/short_id/title；失败返回原因 |
| 文件夹：仅本连接导入过的论文、用户显式“加入”（只增不替换） | `POST /api/extension/v1/folders`、`/imports/folder` | — |
| 中间件：仅 `/api/extension/v1/*` 且来源为合法扩展 ID 时免跨站拒绝；不发 CORS 头；扩展 API 响应 no-store | `app/backend/app.py` | 普通网页、其他路径不受影响 |
| Chrome MV3 扩展“PaperDesk 导入助手”：识别 frame 内 PDF 响应、用户下载、已允许站点论文页的 `citation_pdf_url`（无时才用 `link rel=alternate type=application/pdf`）；扩展上下文带浏览器自身站点凭据获取字节，不向 PaperDesk 发 cookie；`%PDF-`/80 MB 前置检查；持久有界任务表（100条）与状态机，重启/回包丢失先对账；PaperDesk 离线 alarm 重试；角标；自动导入开关默认开；面板：配对、站点权限、任务、重试/取消、打开确切论文/文献库、加入文件夹 | `app/extension/`（新） | 图标由 `scripts/build_brand_assets.py` 从现有品牌 SVG 生成 |
| 设置卡片：安装步骤与目录、实际权限及用途、生成/作废配对码、连接列表与撤销 | `app/web/src/app/ExtensionSettings.jsx`、`extension-settings.css`、`SettingsPanel.jsx`、`locales/en.json` | — |
| `run_qa.py` 暂存 `extension/` 目录，使扩展单测进入 full | `app/scripts/run_qa.py` | — |

实际权限：`permissions` = storage、webRequest、downloads、scripting、alarms、activeTab；`host_permissions` = `http://127.0.0.1/*`、`http://localhost/*`（连接本机 PaperDesk，亦使本机网页默认可读）；`optional_host_permissions` = `http://*/*`、`https://*/*`（面板中按站点或“允许所有网站”运行时请求）。无 content_scripts、key、远程代码。

## 验证与证据

| 命令／操作 | 环境 | 结果 | 证据 |
|---|---|---|---|
| `cd app && .venv/bin/python scripts/run_qa.py full`，运行 ID `20261119-134139-223857-full`（与三个代码提交同一源码） | 临时库、网络守卫 | PASS：assets、build、Python 764 passed、JS 510/510、MCP 29/29 | worktree `archive/qa/runs/20261119-134139-223857-full/` |
| 新增 `test_browser_extension.py`（17项：配对/错码/过期、管理会话、来源与密钥拒绝、撤销、幂等与对账、跨URL去重、既有论文不变、无文件夹与显式加入、HTML/损坏/加密、大小/页数、损坏配置文件）；`extension-*.test.mjs`（识别、签名、状态机、获取、客户端、假 chrome 驱动的 worker、设置客户端与清单） | 同上 | PASS | `app/tests/` |
| 真实浏览器：Chrome 157.0.8103.79 headless，CDP pipe `Extensions.loadUnpacked`；隔离 PaperDesk 8456＋本机替身站点（localhost:8457 已允许、papers.test 未允许） | 临时库（scratchpad），无外网 | 22/22 PASS（含直链、论文页、下载、HTML冒充、重定向、损坏、加密、同字节不同URL、两标签、需登录、无权限、自身、关闭自动导入、PaperDesk停启、浏览器重启、撤销） | `archive/engineering/ENG-20261119-006/browser/`（截图、`browser-results.json`、日志）；脚本 `…/harness/` |
| 运行时站点授权弹窗、真实出版商网站、`file://`/内置受限页、超 80 MB 真文件、Chrome 非 headless 工具栏点击 | — | NOT_RUN | — |

注：浏览器矩阵在协调方要求收窄测试前已运行；本记录如实保留，不扩展。

## 数据、备份与恢复

未访问 `app/data` 或 8421，未外发。新增数据：数据目录 `extension-connections.json`（密钥哈希）与表 `extension_imports`；回退＝还原本人提交，删除该 JSON 及表不影响论文。

## 限制与下一步

- MCP 管理会话尚未改用 `settings_admin.py`（同职责两份实现，需在 MCP 并行工作结束后统一）；前端管理客户端同理。
- 未打包扩展的 ID 由目录路径决定，移动目录需重新配对；重配后旧连接的 request_id 记账不可跨连接对账，回退为哈希去重报“已存在”。
- 获取中可取消，已提交（导入中）不能撤回，界面如实显示。
- 授予“允许所有网站”后，访问任何带 `citation_pdf_url` 的论文页都会自动导入一次（按 PD-EXT-001 文字实施），可能需产品确认是否只对用户打开的 PDF 自动导入。
- 待 QA：PD-EXT-003 所列真实公开论文页、权限拒绝/授予、安装文档与独立验收。

## 协作与交接

- 本次接收：HOF-20261119-001 / r1。回执 MSG-20261119-ENG-007（回复 MSG-20261119-PM-007）：已按首批范围实现并开发自测，待 QA；未发送，仅共享文件落盘。
- 交产品经理：上节论文页自动导入范围；“加入文件夹”为只增。
- 交测试工程师：入口为设置“浏览器扩展”卡片、`app/extension/` 未打包安装、`/api/extension/*`；固定身份为上列提交及 QA 运行 ID。

## 集成与部署

- 合并提交 `eab1fbf`、`e59624b`、`36215e7`、`7e20969`（en.json 冲突按键并集解决，无重复键）。
- 部署（2026-11-19，集成者 Claude）：与浏览器扩展第一批一并合并到 `codex/paperdesk-layout-structure`，全量回归 `20261119-134636-031600-full` PASS；构建并重启 8421，JS `index-BVvwYA-S.js` 与磁盘一致。部署前后原 28 表指纹与设置文件不变，新增空表 `extension_imports`、`mcp_translation_tasks`、`mcp_translation_units`；正式库无 MCP/扩展连接文件，未发生连接文件升级。备份与指纹在 `archive/engineering/ENG-20261119-006/deploy-20261119/`。
- 待决：PM 确认“允许所有网站”时论文页 citation_pdf_url 是否自动导入；架构师确认设置管理会话统一到 `settings_admin.py`（MCP 设置仍用 `mcp_access` 内检查）。

## 用户决定：只自动导入打开或下载的PDF（2026-11-19）

- 用户原话：“Only opened PDFs or downloaded PDF”。提交 `3e5ea36`：删除页面加载即读取论文页的监听；自动导入只来自浏览器实际打开的PDF响应和用户发起的下载。论文页写明的PDF地址（citation_pdf_url）只在用户点“检查此页”时读取，并列为“已发现”待逐条“导入”，即使自动导入开启也不自动导入；当前标签本身是PDF时仍按已打开PDF处理。扩展面板与设置卡片说明同步改写。
- 测试：更新扩展工作进程测试（检查此页路径）并新增“无页面加载监听、检查此页只列出不获取”断言；全量回归 `20261119-135000-366728-full` PASS。前端重新构建，8421 JS `index-BR4k9k_N.js` 与磁盘一致，数据表指纹不变；已安装的扩展需在 `chrome://extensions` 点重新加载才生效。
- 待 PM：PD-EXT-001 “论文详情页如含明确的论文PDF地址，可识别该候选并尝试取得一次”与此决定不一致，需原位更新需求；本记录不改需求正文。

- 2026-11-19 用户要求改名：扩展名称统一为“PaperDesk Importer”（manifest、面板、设置卡片，中英文相同；`8698234`），回归 `20261119-135321-332935-full` PASS，前端已部署8421，数据表指纹不变。

- 2026-11-19 用户要求状态角标移入图标正方形右下角：Chrome 自带角标位置不可调，改为 `setIcon` 在图标内右下角画圆点（蓝=进行中，红=有失败，白边），数量与失败写入工具栏提示文字；提交 `abeb8df`，回归 `20261119-135602-384567-full` PASS；预览 `archive/engineering/ENG-20261119-006/icon-dot-preview.png`。未在真实 Chrome 工具栏查看。仅扩展改动，8421 无需部署。

## HOF-20261119-001 / r2–r4：弹窗与设置重构、常用站点清单（2026-11-19）

- 回执 MSG-20261119-ENG-010（回复 MSG-20261119-PM-012、MSG-20261119-PM-013、MSG-20261119-PM-014）：已按 PD-EXT-002、PD-EXT-004 实现并开发自测，待 QA；未发送，仅共享文件落盘。角色：开发工程师（本聊天为子代理，自测不是独立 QA）。
- 提交：`fbfaf29`（站点表与弹窗状态逻辑及测试）、`f5bb5a6`（弹窗、任务列表、设置页、i18n、worker `probe`、网页设置卡片文案）。

### 本人实际改动
- 弹窗 `popup.html/css/js` 重写：360 px，44 px 标题栏（左品牌图标+名称，右连接状态+设置齿轮）；首页为当前站点（单行）+ 按状态变化的一个按钮（“允许此站点”/“已允许”）、“检查此页”、最近 3 条任务（标题最多 2 行、状态、成功项点标题打开论文、失败重试、排队/获取中取消、清除已完成不删论文）、“查看全部”、底部“打开文献库”；无任务显示规定空状态文案；未配对/已撤销显示连接入口，离线显示原因与“重试”。首页不再有说明段落、站点按钮组、配对按钮组。检查此页发现的候选在“此页发现的PDF”中逐条“导入”。
- 扩展设置页（齿轮进入，返回键回首页，再次打开默认首页）：导入（自动开关+“自动导入实际打开或下载的PDF”）、站点（搜索、可折叠分组、逐站“允许”/“移除授权”确认、“添加当前站点”）、连接与关于（状态、打开PaperDesk配对=`/?view=settings`、重新配对、断开需确认、实际本机地址、扩展版本、站点表版本）。
- 新增 `lib/sites.js`：随版本发布的站点表（`SITES_VERSION` 2026-11-19.1）。每项：稳定 `id`、展示名 `name`、`publisher`、`group`（综合出版商/医学与生命科学/论文仓储与预印本/计算机与工程/会议论文平台）、精确 `host` 与 `match`（`https://<host>/*`，无子域或全站）、`maintained`、`evidence`（站点官方根地址，仅证明平台存在）、`status`（全部为 `unverified`）、`aliases`（会议简称，不含年份）。共 32 项：10/9/4/2/7；CVPR/ICCV→CVF+IEEE Xplore，ECCV→CVF+Springer，MICCAI→Springer，ICML/AISTATS/MIDL→PMLR，ICLR→OpenReview，NeurIPS→NeurIPS+OpenReview，ACL/EMNLP/NAACL→ACL Anthology，AAAI、IJCAI 各一项，每域名只一项。
- 权限：每项“允许”只对该站点调用 `chrome.permissions.request`；状态每次由 `chrome.permissions.contains/getAll` 读取（设置打开、窗口聚焦、`permissions.onAdded/onRemoved` 时刷新）；表外已授权来源（含旧版“所有网站”授权）列入“其他已允许站点”可移除；回环地址不显示。用户添加的 HTTPS 站点存 `chrome.storage.local.userSites`（只存 host/时间），worker 只写 connection/tasks，表升级不触碰用户授权、添加站点、连接、任务和自动开关；表中后来新增同一域名时只显示一次且视为内置。扩展不自行申请任何权限，manifest 未改。
- 跨域 PDF 目标未授权：任务失败原因改为“文件位于 {host}，尚未允许访问该站点。授权后可重试。”，行内按钮“允许 {host} 并重试”仅请求该主机，同意后记入用户站点并重试。
- worker 新增 `probe`（弹窗“重试”）：询问一次 PaperDesk，成功则状态置为正常并解除等待。未改变导入、去重、仅打开/下载自动导入、检查此页后逐条导入的行为。
- 网页设置卡片安装步骤第 4 条原写“允许此网站（或允许所有网站）”，已不符，改为“允许此站点…逐个允许常用站点…不提供一次允许所有网站”，en.json 同步。`lib/i18n.js` 增删对应中英文条目，已核对界面所有文案均有英文。

### 验证
- 新增 `tests/extension-sites.test.mjs`（表结构/无重复域名/全部未验证、搜索与别名、分组、用户站点去重、权限状态刷新且只读、表外授权）与 `tests/extension-popup-model.test.mjs`（最近 3 条、操作按钮、跨域授权目标、连接与站点状态）；`extension-worker.test.mjs` 增“允许 PDF 主机后重试、probe、userSites 不被 worker 覆盖”。`node --test tests/extension-*.test.mjs` 42 项通过。
- 全量回归：`cd app && .venv/bin/python scripts/run_qa.py full` 一次，运行 ID `20261119-145058-482451-full`，Result: PASS（assets/build/python/javascript/mcp 均 PASS）。日志在本工作树 `archive/qa/runs/`（忽略目录）。
- 源码指纹：分支 `worktree-agent-ac5e3f735fe3586cc` 提交 `f5bb5a6`（本记录提交前）。

### NOT_RUN / 限制
- 未做任何真实浏览器或无头 Chrome 运行：弹窗/设置页实际布局（360 px、最窄宽度、深色/浅色、中英文截图）、`chrome.permissions.request` 弹窗在弹窗页内的实际行为（Chrome 可能在授权提示时关闭弹窗，授权结果仍由重开后读取浏览器状态体现）、外部撤权后刷新均 NOT_RUN。
- 32 个站点全部未实测（授权允许/拒绝/撤销、PDF 直链/下载/检查此页/登录/跨域、不同年份、浏览器与扩展版本记录）：全部显示“未验证”，NOT_RUN；Nature、ScienceDirect、SpringerLink、Wiley、PMC、arXiv、CVF、PMLR、NeurIPS、OpenReview 的优先验证待 QA。
- 表中 `evidence` 为站点根地址，不是该站点可导入的证据；会议别名按 PM 清单及 CVPR/ICCV（IEEE）、ECCV（Springer）、NeurIPS（OpenReview）三处平台事实补充，需 PM 复核。
- 工作树未触及 8421 与主检出 `app/data`；未推送；依赖符号链接已在收尾移除。

## HOF-20261119-001 / r5–r7：扩展多选文件夹、实时归属与✓回显（2026-11-19）

- 回执 MSG-20261119-ENG-015（回复 MSG-20261119-PM-015、MSG-20261119-PM-016、MSG-20261119-PM-018）：**未发送，仅共享文件落盘**。角色：开发工程师（子代理，自测不是独立 QA）。已实现并自测，待 QA。
- 提交：`5265943`（后端）、`def618a`（弹窗、选择模型、测试）。

### 本人实际改动
- 后端（`extension_access.py`、`api/extension.py`）：新增 `POST /api/extension/v1/imports/membership` `{request_id}` → `{request_id, paper:{id,short_id,title}, folders:[{id,name,parent_id}], folder_ids}`（每次读 `paper_folders` 与 `folders`，目录按 `folder_order`）；新增 `POST /api/extension/v1/imports/folders` `{request_id, folder_ids:[…≤200]}`，同一事务（`BEGIN IMMEDIATE`+`ctx.lock`）校验全部目标后 `INSERT OR IGNORE`，只增不删，返回写后的同一读取结果。同样的来源绑定与 bearer 校验，`request_id` 必须是本连接导入的论文（否则 404，含已删除论文）。任一目标已删除/不存在返回 409“未加入任何文件夹”且不写入；空/类型错误 400。重复提交幂等；并发添加不丢他人归属。论文由未分类首次入夹时清除其未分类手动顺序（与 `library_folders.replace` 一致）。旧的单目标 `imports/folder` 与 `folders` 路由、worker 的 `folders/addToFolder`、任务上的 `folderIds` 缓存已一并删除，无兼容层。
- 扩展：新增 `lib/folder-picker.js`（纯函数：树行与完整路径、搜索、展开、已确认/待加入/失败、按 paper_id 忽略他人回答）；`popup.js` 在“全部任务”视图为成功/已存在任务提供“加入文件夹”，展开多选树（复选框行；已确认行为禁用的复选框，不能取消；新勾选显示“待加入”；成功后各行变为单个绿色✓；失败不显示✓，保留勾选，按钮变“重试加入 N 个文件夹”，显示原因；Esc/取消放弃未提交勾选；无文件夹/读取失败给出说明与重试）。每次打开都向 PaperDesk 读取；任务行✓由进入任务列表时的实时读取决定，只显示✓。**r7**：不显示“已加入”文字和数量，✓ 带 `aria-label`/`title`“已加入”；浮层内保留“已在 N 个文件夹”一行（EXT-002 要求）。`i18n.js` 补中英文条目。未改变自动导入范围，未加任何默认文件夹。
- 说明：交接单 r5/r6 原文含“已加入”文字与数量，与 EXT-002 现行文字及 r7 不同，已按 r7 实现。

### 验证
- `tests/test_browser_extension.py`：实时读取（含另一入口修改后重读）、A+B+C 原子添加且保留其他入口新增、重复提交、失效目标整体失败且无写入、非本连接论文/其他来源/无密钥/多余字段拒绝、4 线程并发不丢归属；`tests/extension-folder-picker.test.mjs`：已确认只读、待加入、失败保留、两任务不串 paper_id、同名路径。`node --test tests/extension-*.test.mjs` 47 项通过。
- 全量回归一次：`cd app && .venv/bin/python scripts/run_qa.py full`，运行 ID `20261119-150034-273418-full`，Result: PASS。

### NOT_RUN / 限制
- 无任何真实浏览器或无头运行：360 px 下浮层布局、深浅色、中英文、键盘/读屏、Esc 行为、悬停提示均 NOT_RUN；断网/连接撤销时的界面提示未实机验证。
- 未部署 8421，未触及主检出 `app/data`；未推送；依赖符号链接收尾已移除。

<a id="receipt-r8-r9"></a>
## MSG-20261119-ENG-024 接收回执与结果：r8 常用站点默认启用、r9 连接命名（回复 MSG-20261119-PM-028/029）

- 接收 HOF-20261119-001 r8、r9，提交 `a6542af`（子代理实施，本人合入核对）。
- r8：内置站点默认启用，仅把用户“关闭”按站点 ID 存于 `chrome.storage.local.siteOff`，升级/重载保留，新版本新增站点默认启用待授权；每站状态每次读取 `chrome.permissions.contains`：已允许／已关闭／未授权／受浏览器限制；关闭不撤销 Chrome 权限，重新开启时若无权限在同一次点击内请求单站。“允许常用站点”一次 `permissions.request` 申请所有已启用且未授权内置站点的精确 `https://host/*`，排除关闭、已授权、受限及用户添加站点，不含通配；拒绝/关闭对话框如实提示并可重试。首页在已连接且有未授权站点时显示“N 个常用站点尚未授权”及同一按钮。已关闭站点的自动打开/下载候选不处理，排队任务以 `site_off` 原因失败。`optional_host_permissions` 未变。
- r9：设置分“导入／站点／PaperDesk 连接／关于”；删除“连接与关于”“打开PaperDesk配对”“重新配对”。状态四种：已连接／未连接／暂时无法连接／连接已撤销（暂时无法连接按仍连接处理）。已连接只显示“管理连接”（新标签打开 `/?view=settings&section=extension`），“更多”内“更换连接”（新配对成功前不替换旧连接，取消/失败保留）与“断开连接”（文案说明仅停止本扩展、需到PaperDesk撤销）。未连接/已撤销显示“连接 PaperDesk”，流程内“获取配对码”、配对码、高级中的本机地址、取消/连接。版本在“关于”。
- 解释点（请 PM 确认）：授权状态用“已允许”以区别按钮“允许”；内置站点行不再有单独“允许”按钮（批量按钮与重新开启覆盖）；已撤销状态不提供“断开连接”；首页授权提示无“忽略”。
- 测试：扩展单测 52/52；全量回归 `20261119-181437-927999-full` PASS（子代理 worktree，同一基线，报告已复制到 `archive/qa/runs/`）。浏览器真实安装、Chrome 授权对话框、升级场景 NOT_RUN；未独立 QA。
- 部署：扩展为本地未打包加载，用户需在 chrome://extensions 重新加载 PaperDesk Importer；PaperDesk 服务与数据未改。

<a id="receipt-r10-r12"></a>
## MSG-20261119-ENG-028 接收回执与结果：r10 底部操作栏、r11 检查结果精简、r12 首页文件夹入口（回复 MSG-20261119-PM-030/031/032）

- 子代理实施、本人合入（`d0e296b`）。
- r10：首页底部栏并排等宽“检查此页／打开文献库”，约 300 px 以下上下两行；顶栏与底栏固定，中间内容滚动（底部留 16 px），高上限 600 px；任务页与设置页无底栏。
- r11：删除“在此页找到 N 个PDF…”说明与“此页发现的PDF”标题，检查结果直接为紧凑行（名称＋导入/✕ 或状态）；已有任务按 URL 匹配显示“已在文献库”或当前状态/失败原因与重试，不再显示待导入；检查中按钮为“检查中…”并禁用；“未发现 PDF／此页面无法检查／无法读取此页，请刷新后重试。”为按钮上方一行，技术细节仅悬停标题。检查本身是 PDF 的标签页不再立即导入，改为列出等待“导入”。名称优先 `citation_title`。状态文案收敛为等待中／导入中／已在文献库／待导入，“已提交，无法撤回”改为导入中徽标的悬停说明；离线时隐藏逐条离线原因，重连失败更新同一提示。
- r12：首页与全部任务共用同一任务行；每条成功/已存在且有 paper.id 的任务常显 28×28 文件夹按钮（无归属为加号，有归属为带单个绿色 ✓ 的文件夹，提示“加入文件夹”，✓ 可访问名“已加入”），打开既有多选文件夹树（每次重读归属、原子添加）；弹窗打开及期间新完成的任务都读取归属。
- 测试：扩展单测 54/54；全量 `20261119-182500-101611-full` PASS。真实安装扩展的布局、窄宽、滚动、图标 NOT_RUN；用户需在 chrome://extensions 重新加载。

<a id="receipt-r13"></a>
## MSG-20261119-ENG-033 接收回执与结果：r13 受限页面提示（回复 MSG-20261119-PM-044）

- 本人实施。`popup.js` 的 `siteCard`：浏览器受限页（chrome:// 等）在现有站点卡内显示“此页面”＋右侧“受浏览器限制”状态（与站点“未授权”区分），下方一行完整、不截断的说明“扩展不能读取浏览器自带页面。打开论文页或PDF后再试；已下载的PDF可在PaperDesk中导入。”；不另加提示卡，其他任务与打开文献库不变。删除原粗体截断标题及仅在 title 中的长说明两个旧键，新增两个中英键。
- 测试：`tests/extension-popup-model.test.mjs` 新增断言；扩展单测 57/57。仅改扩展，未跑全量（无网页/后端改动）；真实受限页、窄宽、中英 NOT_RUN；用户需在 chrome://extensions 重新加载扩展。

<a id="receipt-r14"></a>
## MSG-20261119-ENG-034 接收回执与结果：r14 删除后重新导入（回复 MSG-20261119-PM-045）

- 子代理实施、本人合入（`98828d4` 的合入提交）。根因两处：① 扩展 `addCandidate`/`checkTab` 对已有 URL 的已完成任务只看本地状态，无删除态、无重新导入路径；② 服务端 `extension_imports.paper_id` 带 `ON DELETE CASCADE`，删除论文同时删掉台账，查询返回 `unknown`，未知回执重试会用旧请求号悄悄重新导入已删论文（PM 线索中“回放旧论文”不成立）。
- 服务端：台账去掉级联（`migrate()` 一次性重建，保留全部行；此前已被级联删掉的行无法恢复）；同请求号查询/重交对已删论文回 `status:'deleted'`，不当成功、不重新导入；文件夹归属/加入对已删请求 404；查询可带 `paper_id`，台账缺失且该论文不存在时回 `deleted`，从不据此确认存在。
- 扩展：弹窗打开、全部任务、“检查此页”及同一 PDF 再次打开/下载时核对已完成任务；仅 `deleted` 才转为“已从文献库删除”并显示“重新导入”（说明旧笔记与文件夹不恢复，无打开/文件夹按钮）；离线/错误/unknown 只显示“无法确认”与重试，不当删除。重新导入以新 `crypto.randomUUID()` 请求号新建任务，旧请求不重发；按规格，自动导入开启时再次打开/下载会自动以新请求导入，关闭时等待点击；“检查此页”从不获取或导入。未知回执重试仍查原请求，若已删除则落为删除态不重发。字节去重保留。
- 测试：后端扩展 22 passed、扩展单测 59 passed；全量 `20261119-200329-157598-full` PASS。真实浏览器、用户此前已删论文 NOT_RUN；用户需重新加载扩展。
- 部署：2026-11-19 构建并重启 8421（后端有改动），服务资源 `index-DZw2kYCV.js` 与构建一致；各数据表指纹前后一致，settings.json 不变；`extension_imports` 首次启动按一次性升级去掉级联外键并保留全部 4 行（未另留副本）。


<a id="popup-history-20261127"></a>
## 2026-11-27：弹窗每次出现跨站旧候选的原因排查

用户截图当前Nature站点、列表却含多个出版站点旧PDF，询问为什么每次打开如此。本次仅排查解释，不借此实施全产品审查或清空用户任务。

根因链：background.js load/persist从chrome.storage.local恢复全体tasks；打开弹窗沿同一view.tasks调用popup-model.homeList；该函数没有当前tab参数，且对所有status=discovered候选直接保留，不受HOME_TASKS=3限制；allTasks又将这些候选放在完成历史之前。因此关闭弹窗或换站不改变候选记录，旧条目每次重新显示。Connected是本机连接，Allowed是当前站权限，不表示下方所有候选都来自当前页。

实际执行Node ESM导入现有homeList，用9条example.org合成discovered任务、不传检查结果，返回rows=9/hidden=0，复现模型层“不限三条、不按当前站筛选”；这不是Chrome存储实测或该截图安装版本身份核对。源码指纹和观察记录：archive/engineering/ENG-20261119-006/popup-history-20261127.json。

现行EXT-002有最近3条与候选置前的组合规则，实现把所有待保存跨站候选长期置前，导致当前任务被淹没；应按当前页优先、历史按需回看的任务组织收敛，不靠删除候选或要求用户逐条清理解决。具体新呈现尚未实施，未修改业务/测试代码、浏览器授权/用户记录、正式库或部署；未外发消息。未核真实保存后状态是否也错误，不能把本次原因外推到另一条保存回执缺陷。

### 同轮追问：为什么没有一键清除

用户指出以前保存后有一键清除。回查popup.clearButton仅在M.hasFinished(view.tasks)为真时显示“清除已完成”；hasFinished只认FINAL，tasks.clearFinished也只移除FINAL。当前截图Save行是discovered，全部不属FINAL，所以没有一键清除入口。单条X调用cancel转cancelled后才进入可清除集合。用户记得的保存后清除入口仍在，实现漏了候选积累时批量清理的路径；不是断线或站点权限问题。本次仅补原因记录，没有把问因当正式清空授权，不删除扩展或文献资料。后续应将候选清理纳入清晰的列表动作，已保存论文不随清理扩展记录删除，进行中及待确认有实际工作的任务另按原状态机处理，不把“全部清除”做成无条件删除tasks。
