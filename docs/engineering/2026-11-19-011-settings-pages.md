# ENG-20261119-011：设置页拆为六个子页面

- 日期与时区：2026-11-19，America/New_York。
- 维护人／角色：开发工程师（ENG），Claude 开发子聊天，worktree 分支 `worktree-agent-a02647d305f2f58c4`。本记录只含开发自测，不是独立 QA。
- 任务来源：HOF-20261119-003 r1（MSG-20261119-PM-019；交接文件 `docs/product/2026-11-19-003-settings-pages.md` 在本 worktree 基线中未提交，按任务说明实施）。需求 PD-GEN-009，关联 PD-GEN-004、PD-GEN-002。
- 通信入口：固定 `docs/COMMUNICATION.md`；本人未改 COMMUNICATION、FEATURE_STATUS、PRODUCT_PROMPT、工程索引及使用说明。
- 版本身份：提交 `5d07f17`（页面与草稿保护）、`414340b`（历史与测试）、本记录提交；QA 运行 ID `20261119-151303-126117-full`。

## 通信回执

- MSG-20261119-ENG-017，ENG → PM，回复 MSG-20261119-PM-019（HOF-20261119-003 / r1）。**未发送，仅共享文件落盘**；尚未登记到角色通信入口，由集成者登记。内容：接收 r1，已把设置拆为六个子页面并移动原控件，见下方迁移表；未做浏览器验证。

## 路由

| 子页 | 地址 |
|---|---|
| 通用（默认） | `/?view=settings`（旧入口原样保留；`section=general`、缺省或未知 section 均落到通用） |
| AI 模型 | `/?view=settings&section=model` |
| 翻译与查词 | `/?view=settings&section=translation` |
| AI 连接（MCP） | `/?view=settings&section=mcp` |
| 浏览器扩展 | `/?view=settings&section=extension` |
| 数据与备份 | `/?view=settings&section=data` |

地址只含页面 ID，不含任何设置值、密钥或草稿；页面标题不变。切换子页用 `pushState`，Back/Forward 由 `SettingsPanel` 的 `popstate` 处理；进入／离开设置由 `AppShell` 的 `popstate` 处理。

## 实际实施

- `shared/settingsPagesModel.js`：六类、地址读写、切页决定（stay／navigate／confirm）、表单是否有未保存提交的判定（复用 `settingsEditSubmission`，空密钥不算修改）。
- `app/SettingsPanel.jsx`：改为布局＋分类导航（左侧 200 px 内的链接列表，当前页 `aria-current="page"`，普通点击走守卫，修饰键点击保留浏览器行为）；<700 px 导航收成顶部带标签的下拉；内容单列，最大 800 px 左对齐（`settings-pages.css`，删除旧两栏 `.settings-layout` 规则）。
- 草稿保护（PD-GEN-004）：表单页通过 `onRegisterDraft` 报告“是否有未保存修改＋如何保存”；切换子页、Back/Forward、离开设置（侧栏、`AppShell` 历史返回）、刷新（`beforeunload`）共用同一守卫，出现“保存并离开／放弃修改／继续编辑”。保存失败留在原页保留草稿；Back/Forward 被拦时把地址推回当前页。数据页的迁移笔记编辑器守卫作为子守卫串在同一链上。此前模型与翻译表单本无草稿保护，现一并补上。
- `ModelSettings.jsx`、`DataSettings.jsx` 为新文件，承接原“AI 与翻译”卡与“数据与备份”卡及本地 AI 指引；`TranslationSettings.jsx` 仅增加草稿登记与测试用 `initial` 种子，字段、保存请求与提示不变。`McpSettings`、`ExtensionSettings`、`ReadPaperMigrationReport` 内部未改，只挂载到各自页面。
- `AppShell.jsx`：设置内再点齿轮为空操作（避免地址与页面不一致）；`popstate` 进入设置、历史返回离开设置走守卫。`usePaperRoute.js`：仅 query 变化（库→库）时保持原 route 对象，不因子页前进／后退重载文献库；文件夹树不卸载，返回文献库不重置展开与滚动。
- 文案：本地 AI 指引“填入左侧设置”改“上方设置”（原“左侧”已不成立）；`en.json` 同步。后端与各表单保存协议未改。

## 迁移表（原控件 → 新页面）

| 原控件（原“工作台设置”页） | 新页面 |
|---|---|
| 界面语言（通用卡，即时保存） | 通用 |
| 模型服务、API 地址、模型名称、上下文上限、API 密钥、清除已保存密钥、远程服务 Send 提示、保存模型设置 | AI 模型（标题改为“AI 模型”，原“AI 与翻译”） |
| “第一次使用本地 AI？”指引 | AI 模型 |
| 选中长段文字后、查词引擎、翻译引擎、显示高级引擎、翻译接口地址、引擎凭据与清除、目标语言、保存翻译设置 | 翻译与查词 |
| AI 连接（MCP）卡 | AI 连接（MCP） |
| 浏览器扩展卡 | 浏览器扩展 |
| 数据目录、导出完整备份、从备份合并恢复 | 数据与备份 |
| ReadPaper 迁移记录（明细在其内部展开，迁移笔记编辑弹层不变） | 数据与备份 |

无控件被删除，无重复可编辑副本。

## 验证

| 命令／操作 | 结果 |
|---|---|
| `node --test tests/settings-pages.test.mjs`（路由↔分类含旧 `view=settings`、地址不含值、切页守卫决定与草稿判定、六页各含自身控件且不含他页控件、模型页标题与密钥框数量、导航与当前页标记） | PASS（7 项） |
| `tests/language-settings.test.mjs`、`mcp-settings.test.mjs`、`extension-settings.test.mjs` | PASS |
| 全量 `cd app && .venv/bin/python scripts/run_qa.py full` | PASS，运行 ID `20261119-151303-126117-full`（build、python、javascript 560 项、mcp 全部 PASS；证据 `archive/qa/runs/20261119-151303-126117-full/`） |
| 真实浏览器：子页刷新直开、Back/Forward、有草稿时三选项、窄屏下拉、200%／320 px 无横向溢出、深色、返回文献库保留文件夹展开与滚动 | **NOT_RUN**（按要求不跑浏览器；上述行为仅由代码与单元／渲染测试覆盖） |

## 数据、备份与恢复

未访问 `app/data` 或 8421；无数据操作、无升级脚本；后端与设置协议未改。

## 限制与下一步

- 切换时的守卫、Back/Forward 地址回推、窄屏下拉、溢出均未经浏览器验证，QA 需实测；Back 被拦时用 `pushState` 推回，会截断前进历史。
- 设置内无独立面包屑；设置页内再点齿轮不动。页面标题保持“PaperDesk · 本地文献库”。
- 渲染测试为静态渲染，加载后的状态靠 `initial` 种子；点击、焦点与键盘路径未自动化。
- 未做部署。

## 集成与部署（2026-11-19，集成者 Claude）

- 与 r18/r19、续读提示移位、设置分页一起合并；全量回归 `20261119-151426-861516-full` PASS（807 Python／565 JS／MCP）。仅前端改动：构建 `app/dist` 后 8421 JS `index-CvQY_yJ6.js` 与磁盘一致，无需重启；部署前后所有表指纹与设置文件不变，旧 dist 与指纹在 `archive/engineering/ENG-20261119-011/deploy-20261119/`。无数据操作。
- 未做：浏览器实测（设置子页直开/刷新/前进后退/草稿提示/窄屏/200
<a id="receipt-r2"></a>
## MSG-20261119-ENG-022 接收回执与结果：r2 命名与 r3 拆分翻译/词典（回复 MSG-20261119-PM-026/027）

- 接收 HOF-20261119-003 r2 与 r3；r3 取代 r2 中“翻译与词典”名称，按 r3 实施。设置改为七页：通用、AI 模型、翻译、词典、AI 连接（MCP）、浏览器扩展、数据与备份。英文名放在 `settingsPagesModel.js` 的 `en` 字段，由 `categoryTitle(id,language)` 统一给导航、窄屏下拉和翻译/词典两页主标题（中文“翻译”单字在界面其他处已译为动词 Translate，故不经 locale 键）。MCP 页统一“AI 连接（MCP） / AI connections (MCP)”，删除写法不同的旧键；`docs/manual/mcp.md` 路径名同步。
- 拆分：`TranslationSettings.jsx` 的翻译表单只提交 `translation_provider/translation_url/selection_action/translation_target`，查词引擎移出；新增 `DictionarySettings`（同文件）只提交 `dictionary_provider`，有自己的“保存词典设置”、草稿登记 `dictionary` 和地址 `/?view=settings&section=dictionary`。两表单均带 `expected_fields` 字段级比对，一页保存不覆盖另一页；旧 `section=translation` 地址仍进翻译页，已存偏好不迁移不改值。选区设置菜单“管理翻译服务…”改为直达翻译页。
- 未改：后端、配置文件、密钥、草稿保护机制。`docs/manual/ai-and-settings.md` 第53行仍写“独立翻译服务”并把查词与翻译放一处，该文件有他人未提交修改，本人未动，请 PM 同步为“翻译”“词典”两页。
- 测试：`tests/settings-pages.test.mjs` 改为七页断言、新增词典页控件归属、中英名称与主标题一致、两表单各自只提交本页字段；全量回归 `20261119-180540-140531-full` PASS。浏览器逐页实测、跨页并发保存、失败/取消实测均 NOT_RUN；未独立 QA。
- 部署：2026-11-19 仅前端上线 8421（未重启），服务资源 `index-B8TiKV2v.js` 与构建一致；数据库各表及 settings.json 前后一致。证据与旧 dist 在 `archive/engineering/ENG-20261119-011/deploy-20261119-r3/`。

<a id="receipt-hof-006"></a>
## MSG-20261119-ENG-026 接收回执与结果：HOF-20261119-006 词典选项精简（回复 MSG-20261119-PM-033）

- 子代理实施、本人合入（`0d91788`）。词典页选项只显示名称“有道词典／微软翻译”（Youdao Dictionary／Microsoft Translator），与查词卡片来源菜单同名；选项值 `youdao_dict`/`microsoft` 与只提交 `dictionary_provider` 不变。原两引擎合写说明改为只说明当前所选引擎的一行（随选择即时变化，`aria-describedby` 关联）：有道“提供音标和释义，联网查询。”，微软“提供译文，不保证音标或词典释义，联网查询。”；下拉宽度按内容（最小 200 px）。页首说明英文按钮名改为 “Dictionary”。
- 测试：词典页断言更新并新增一条；全量 `20261119-182500-101611-full` PASS；键盘、窄屏实测 NOT_RUN。部署：2026-11-19 前端上线 8421（未重启），服务资源 `index-D39tSD39.js` 与构建一致；数据库各表及 settings.json 前后一致；证据与旧 dist 在 `archive/engineering/ENG-20261119-014/deploy-20261119/`。

<a id="receipt-r4-r5"></a>
## r4–r5 接收与结果（MSG-20261120-ENG-005，回复 MSG-20261120-PM-003）

- 2026-11-20；开发工程师（Claude 开发聊天）接收 HOF-20261119-003 r4–r5（PD-GEN-009）。分类名改为“AI 连接 / AI connections”（标题不带 MCP）、“数据管理 / Data management”；改动 `settingsPagesModel.js`、`McpSettings.jsx`（标题与区域名）、`DataSettings.jsx`、`locales/en.json`（替换旧键，不留旧名）、`tests/settings-pages.test.mjs`，以及使用手册中的入口名（USAGE、backup-and-migration、mcp、reading、troubleshooting）。分类顺序、地址 `section=mcp/data`、连接、权限与数据不变；说明文字中的 MCP 保留。
- 验证：前端 654 项通过；构建部署 8421 `index-Cn18qmoj.js`（共享工作区构建）。浏览器与独立 QA 未做。无数据操作。

<a id="receipt-r6"></a>
## r6 接收与结果（MSG-20261121-ENG-003）

- 2026-11-21；开发工程师（Claude 开发聊天）接收 HOF-20261119-003 r6（PD-GEN-009 文案与信息密度）。
- 已随 [ENG-20261121-002](2026-11-21-002-simplicity-and-keyboard.md) 完成：三个表单按钮统一为“保存 / Save”并去掉勾号图标；已撤销的 AI 连接收入折叠历史、不显示按钮；词典使用说明和本地模型安装步骤改为按需展开；浏览器扩展页首缩为一句并在未连接时给出下一步。
- 本次补齐：
  - AI 模型：配置完整时不再显示“保存后，AI 提问和模型翻译使用此服务。”（`modelNextStep` 返回空，不渲染）；缺地址、缺密钥、Ollama 和将清除密钥时的提示保留。
  - AI 模型密钥：已保存时输入框提示由“已保存密钥；留空保留现有密钥”改为“留空保留现有密钥”，“已保存 API 密钥”只在状态行出现一次。
  - 翻译：配置完整时的提示改为“整页和全文翻译会先展示发送预览。”，去掉重复的“保存后使用此服务”，保留发送前预览这一确认规则。
  - 英文文案同步替换，旧键删除。
- 验证：全量 QA `20261121-012934-406562-full` PASS；构建部署 8421 `index-f-fh2f5f.js`。浏览器、窄窗、英文界面与独立 QA 未做。无数据操作。
