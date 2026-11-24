# 08 · ADR：`app/` 目录、前端分组、测试与脚本的组织

| 字段 | 内容 |
|---|---|
| 文档类型 | ADR |
| 说明范围 | ADR-08：前端、测试、脚本和接入客户端目录规则 |
| 内容状态 | 决定已实施、原架构交接已关闭；独立 QA 另验 |
| 内容依据 | [实施](../engineering/2026-11-20-020-app-layout.md)、[复核](../engineering/2026-11-20-019-app-layout-handoff.md#hof-20261120-012-closure)；[本轮一致性复核](../engineering/2026-11-24-006-architecture-consistency-review.md) |
| 最后核对 | 决定与复核 2026-11-20；格式核对 2026-11-24（America/New_York） |
| 维护角色 | 架构师 |
| 验证边界 | 本轮按当前源码复核并整理文档；业务／性能／独立 QA 结论沿原证据，未重新验收 |

格式遵循[目录编写规范](README.md#编写格式)。

## 1. 背景

本节保留 2026-11-20 决定前的观察；现行目录和依赖已按本页决定落地。下文“新建/移入/新增检查”描述该决定的动作，不是重复开工计划。2026-11-23 复核时，当前文件定位以 02 和源码为准。

2026-11-20 在 HEAD `9469f4a` 上只读检查 `app/`。后端已按 ADR-07 落地并有自动检查；其余部分的问题如下。**本节描述的是实施前的状态**，保留作为决定依据；现行结构见第 2 节各决定及其中的“落地结果”。

另需更正：下表把 `takeaway.js` 记为“只被 `library` 使用”，统计时漏了 `shared/` 内部的使用者（`TakeawayField.jsx`、`paperEditModel.js`），实际它也间接服务于 `reader`。

| 观察 | 依据 |
|---|---|
| `web/src/app/` 按 [02 页](02-module-boundaries.md#2-前端业务模块)本应只做应用装配，实际 18 个文件中有 9 个是设置页（`DataSettings`、`ModelSettings`、`McpSettings`、`SettingsPanel` 等及其 CSS），还有 ReadPaper 迁移报告和 `reader.css`。后端有 `settings` 领域，前端没有对应目录 | 目录列表 |
| 前端有两处反向依赖：`library/usePaperMenu.jsx` import `reader/AttachmentManager`；`translation/TranslationSettings.jsx` import `app/SettingsAdvanced` | import 统计 |
| 前端依赖方向只写在 02 页，没有自动检查 | — |
| `shared/` 中 `takeaway.js` 只被 `library` 使用；`settingsEditModel`、`settingsPagesModel` 属于设置 | import 统计 |
| `tests/` 平铺 150 个文件：63 个 Python、86 个前端与扩展测试，另有 `fixtures/`、`helpers/`。部分文件按项目过程命名，看不出测试对象，如 `test_pm_delivery.py`、`test_workflows.py`、`test_basic_reliability_api.py` | 目录列表 |
| `scripts/` 混放三类：构建（`build_brand_assets.py`、`copy-pdfjs-assets.mjs`）、QA（`run_qa.py`、`qa_network_guard.py`）、数据维护或一次性处理（`correct_reading_positions.py`、`review_reading_positions.py`、`upgrade_translation_history.py`、`migrate_readpaper_annotations.py`、`import_readpaper.py`，以及绑定某次交接的数据计划 `reading_position_plans/hof-20261118-005.json`） | 目录列表 |
| 脚本不受 ADR-07 检查约束：`correct_reading_positions.py` 直接写 `papers` 的阅读位置列，绕过了 D10 规定的 `reading` 唯一写入口 | [ENG-016 阶段 C](../engineering/2026-11-20-016-adr07-implementation.md#stage-c) 记录 |
| 两组同名目录分工正确但容易混淆：`app/mcp/`（Node 写的 MCP 客户端适配器，独立 npm 包）与 `backend/integrations/mcp/`（服务端接入）；`app/extension/`（浏览器扩展）与 `backend/integrations/extension/` | 目录列表 |

以下部分**合理，保持不变**：顶层按运行单元划分（`backend/`、`web/`、`extension/`、`mcp/`）；运行数据与生成物（`data/`、`dist/`、`.venv/`、`node_modules/`）不进 Git；根目录启动脚本是指向 `app/` 的符号链接；`app/qa/` 只放测试用例与运行模板（[文件结构计划 S1](04-review-and-roadmap.md#file-structure-plan) 的既有决定）；前端 CSS 与组件同目录；前端 `reader/` 与后端 `reading/` 名称不同，但对应关系明确，不改名。

## 2. 决定

### E1｜前端按功能分组，`app/` 只做装配

`web/src/` 的目录及职责：

| 目录 | 放什么 |
|---|---|
| `main.jsx` | 挂载 `AppShell` |
| `app/` | 应用外壳、路由（`usePaperRoute`、`routeMetadata`）、全局样式 `style.css`。不放任何具体功能 |
| `settings/` | 全部设置页及其样式和模型（`SettingsPanel`、`SettingsAdvanced`、`DataSettings`、`ExtensionSettings`、`LanguageSettings`、`McpSettings`、`ModelSettings`、`TranslationSettings`、`settingsPagesModel` 等）。`settingsEditModel` 不在此，见 `shared/` 一行 |
| `library/` | 文献库、文件夹、导入；ReadPaper 迁移报告（`ReadPaperMigrationReport`、`migrationReportModel`、`migration-report.css`）移入这里 |
| `notes/` | 笔记、标注与**附件**。`AttachmentManager`、`attachmentModel`、`attachment-manager.css` 从 `reader/` 移入，和后端 `notes` 领域拥有 `attachments` 表一致 |
| `translation/` | 查词、翻译、请求审核、翻译历史 |
| `reader/` | 阅读页面及阅读工具（对应后端 `reading` 与 `analysis` 的界面）；`reader.css` 从 `app/` 移入 |
| `viewer/` | PDF.js 阅读器各层，保持不变 |
| `shared/` | 被两个以上功能目录使用的通用 UI、API、i18n 和模型（计入 `shared/` 内部的间接使用）。只被一个功能使用的模块移回该功能 |

**与原计划不同的三处移动（2026-11-20 架构师确认）**：

| 原计划 | 实际 | 认定 |
|---|---|---|
| `shared/settingsEditModel.js` 移入 `settings/` | 留在 `shared/` | **认可**。`translation/SelectionSettingsMenu.jsx` 也使用它；移入 `settings/` 会形成 E2 禁止的同层依赖 `translation → settings`。它同时服务两个功能目录，符合 `shared/` 的定义 |
| `shared/takeaway.js` 移入 `library/` | 留在 `shared/` | **认可**。`shared/TakeawayField.jsx` 与 `shared/paperEditModel.js` 使用它，而这两者又被 `library` 和 `reader` 使用；移入 `library/` 会形成 `shared → library` 反向依赖。原计划的依据统计有误，见第 1 节更正 |
| 未计划 | `translation/TranslationSettings.jsx` 移入 `settings/` | **认可**。它是设置页，只被 `SettingsPanel` 使用，不依赖 `translation/` 的其他模块；移动后原来 `translation → app/SettingsAdvanced` 的反向依赖随之消失，比 E2 中列的两种做法都直接 |

### E2｜前端依赖只能单向

```text
main → app → settings、reader、library、notes、translation、shared
reader → library、notes、translation、viewer、shared
library、notes、translation、settings → shared
translation → viewer（仅坐标适配）
viewer → shared
shared → （不依赖任何功能目录）
```

- 同层功能目录（`library`、`notes`、`translation`、`settings`）之间不互相 import；需要共用的放 `shared/`，需要组合的在 `reader/` 或 `app/` 中组合。
- 现有两处反向依赖按 E1 移动文件后消除：附件组件进 `notes/` 后，`library` → `notes` 仍属同层互相 import，须改为由上层组合或把共用部分放入 `shared/`；`translation` 对 `SettingsAdvanced` 的依赖，若它是通用折叠组件则移入 `shared/`，若属于设置则由 `settings/` 组合翻译设置页。具体做法由开发决定，结果须满足上图。
- **检查**：新增一个前端源码检查测试，扫描 `web/src` 中所有相对 import，按上图的允许表判定，违反即全量 QA 失败。不引入新的 npm 依赖。
- **落地结果**：检查为 [tests/web/architecture.test.mjs](../../app/tests/web/architecture.test.mjs)，覆盖静态 import、`export from`、动态 `import()` 和 CSS `@import`。附件组件与迁移报告改为在 `AppShell` 中组合后作为参数传入，不再有同层 import。

### E3｜测试目录按被测对象分组

```text
tests/
├── backend/        Python 测试；conftest.py 放这里
├── web/            前端测试（.test.mjs）
├── extension/      浏览器扩展测试
├── fixtures/       共用测试数据（保持）
└── helpers/        共用测试工具（保持）
```

- `mcp/tests/` 属于独立 npm 包，保持原位。
- `backend/` 下是否再按领域分子目录由开发按数量决定；超过约 20 个文件的领域建议分。
- 按项目过程命名的测试文件改为按被测行为或领域命名；改名时同批更新文档中的引用。
- `run_qa.py` 的 Python 和 Node 测试发现路径同批更新。迁移前后测试发现清单必须**逐项一致**（只有改名的文件，且改名有对照表），不能只比较数量。
- `conftest.py` 中防止误用正式库的保护（未设置 `PAPERDESK_DATA` 时使用临时目录，指向 `app/data` 时拒绝运行）必须继续覆盖全部 Python 测试。
- **落地结果**：`backend/` 保持扁平（测试之间按模块名互相 import）；4 个按过程命名的 Python 测试和 1 个前端测试已按被测对象改名，扩展测试去掉了 `extension-` 前缀，对照表见 [ENG-020 阶段 3](../engineering/2026-11-20-020-app-layout.md#stage-3)。

### E4｜脚本按用途分组，维护工具受领域规则约束

```text
scripts/
├── build/          构建用：品牌资源、复制 PDF.js 资源
├── qa/             QA 运行与网络防护
└── maintenance/    仍需保留的数据维护工具
```

- **一次性处理已完成的，删除**，历史靠 Git 追溯（AGENTS.md“迭代方式”）。绑定某次交接的数据计划（如 `reading_position_plans/hof-20261118-005.json`）属于工作证据，移到本机 `archive/` 的对应工作档案，不留在源码树。
- **仍需保留的维护工具**（例如用户手册 [backup-and-migration.md](../manual/backup-and-migration.md) 中列为协助者入口的 `import_readpaper.py`、`migrate_readpaper_annotations.py`）放入 `maintenance/`，每个文件的文档字符串写明用途、默认只读还是需 `--apply`、对应的手册或记录。
- 维护工具视同入口适配器，遵守 ADR-07 的 D10、D11：业务表的写入只能调用所有者领域的公开函数，不得直接写业务表。`correct_reading_positions.py` 若保留，须改为调用 `reading` 的阅读位置写入函数；若对应的修正已完成，则按上一条删除。
- **检查**：把 `scripts/` 纳入 ADR-07 的源码检查（写入所有权、公开模块）；`package.json`、`run_qa.py` 等对脚本路径的引用同批更新。
- **落地结果**：`build/` 有 `build_brand_assets.py`、`copy-pdfjs-assets.mjs`；`qa/` 有 `run_qa.py`、`qa_network_guard.py`；`maintenance/` 有 `import_readpaper.py`、`migrate_readpaper_annotations.py`、`check_positions.py`（原名 `review_reading_positions.py`，见下文改名）。`correct_reading_positions.py`、`upgrade_translation_history.py` 已删除（对应处理已在正式库完成）；`reading_position_plans/` 已移到 `archive/engineering/ENG-20261119-002/plan/`。脚本不拥有任何表、不写 SQL、只 import 公开模块，由 `test_architecture_sql.py` 检查。
- **`review_reading_positions.py`（现名 `check_positions.py`）的去留（2026-11-20 架构师决定）：保留在 `maintenance/`。** 理由：
  1. 它不是一次性处理。它对整个库做阅读位置可信度的只读复核，ReadPaper 导入工具（`import_readpaper.py`、`migrate_readpaper_annotations.py`）仍保留，以后再导入旧库时需要它检查导入的位置。
  2. 它严格只读（`mode=ro`，没有应用模式），只调用公开的 `reading.service.impact_review`，不违反 D10、D11；已有测试覆盖。
  3. 配套的修正脚本已删除。报告只供人工核对；需要修正时，经阅读器正常保存位置，或另立经授权的操作，不恢复旧的修正脚本。

  它的文档字符串须写明这一用途：与 ReadPaper 导入配套，用于导入后的复核。
- **改名（2026-11-20 用户提出、架构师决定）**：`review_reading_positions.py` 改为 **`check_positions.py`**。原名太长，“review”也容易被理解成会修改数据；“check”表明只检查，所在目录 `maintenance/` 已说明是数据维护，不必再重复 “reading”。已按交接 [HOF-20261120-014](../engineering/2026-11-20-019-app-layout-handoff.md#hof-20261120-014-r1) 完成（提交 `e872469`），文档字符串已写明与 ReadPaper 导入配套的用途；交接已关闭。

### E5｜同名目录在 README 中说明

在 `app/README.md` 写一段目录说明：`app/extension/`、`app/mcp/` 是客户端（浏览器扩展、MCP stdio 适配器），`backend/integrations/extension|mcp/` 是服务端接入；以及前端 `reader/` 对应后端 `reading`、`analysis`。不改目录名。

### E6｜明确不做

| 不做 | 原因 |
|---|---|
| 前端引入状态管理库或改框架 | 与目录组织无关（04 第 5 节） |
| 把 `web/src` 改为按技术类型分（components/、models/、styles/） | 与 E1 按功能分组相反，改一个功能要跨多个目录 |
| 移动 `app/qa/`、改 `reader`/`mcp`/`extension` 目录名 | 收益小，E5 的说明即可 |
| 改任何界面行为、样式或接口 | 本决定只改文件位置和检查 |

## 3. 后果

**收益**：前端目录与后端领域对应，找文件不需要猜；依赖方向和脚本写入规则有自动检查；测试按对象分组，新增功能时知道测试放哪里；源码树不再留一次性脚本和交接数据。

**代价**：一次性移动较多文件（前端约 20 个、测试 150 个、脚本 10 个），需要同批更新 import、测试发现路径、文档链接；`git log --follow` 才能看到文件历史。

**迁移**：见交接 [HOF-20261120-012](../engineering/2026-11-20-019-app-layout-handoff.md#hof-20261120-012-r1)。所有移动遵循 [05 · 单一当前协议](05-protocol-and-git.md)：同批更新全部引用并删除旧路径，不留转发文件或别名。

## 4. 验证与证据

**已实施**。用户要求架构师检查 `app/` 的目录结构，随后要求“写决定和交接”。开发按交接 [HOF-20261120-012](../engineering/2026-11-20-019-app-layout-handoff.md#hof-20261120-012-r1) 实施（[ENG-20261120-020](../engineering/2026-11-20-020-app-layout.md)），架构师 2026-11-20 核对 7 条完成判据后关闭交接；与原计划不同的三处移动及 `review_reading_positions.py` 的去留已在 E1、E4 中确认。独立 QA 未做。

检查入口：E2 的前端依赖测试、E3 的发现清单比较、E4 的脚本所有权检查。当前结果沿原候选记录，不因本次格式整理重新宣称全量 PASS。

## 5. 维护

- 新增前端文件时按 E1 归入功能目录；新增目录须更新 E2 的允许表和检查。
- 本决定变化时直接修改本页并更新日期和状态。实施完成后由架构师核对并把状态改为“已实施”。
