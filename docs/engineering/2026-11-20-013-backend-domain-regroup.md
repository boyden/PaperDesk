# ENG-20261120-013：后端其余模块按领域分包（机械迁移）

- 2026-11-20（America/New_York）；开发工程师（Claude 开发聊天）。关联 [HOF-20261120-002](2026-11-17-018-file-structure-plan.md#hof-20261120-002)、[架构第7节](../architecture/04-review-and-roadmap.md#backend-design-20261119)；接续 [ENG-20261120-004](2026-11-20-004-backend-analysis-package.md)（analysis 第一批）。仅开发自测，非独立 QA。
- 来源：用户看到 GitHub 上 `app/backend/` 仍平铺 `mcp_*`、`paper_*` 等按功能命名的文件，问“之前不是说整理一下吗”。我说明第7节要求逐批迁移（每批同时去全局依赖、两实例隔离验证），给出“现在一次性机械迁移”与“逐批完整重构”两个选项，用户选择 **Move all now**。因此本次偏离第7节“逐批报告后再安排下一批”的节奏，由用户直接决定；架构师需复核。

<a id="receipt"></a>
## 改动

按第7节归属表 `git mv`（保留历史），文件名去掉领域前缀；`api/` 五个路由文件整体并入各领域 `routes.py` 后删除 `api/`。

| 原路径（`app/backend/`） | 新路径 |
|---|---|
| `paper_records`、`paper_ids`、`paper_authors`、`paper_terms`、`library_folders`、`sidebar_order`、`paper_import`、`metadata_repair`、`paper_exports`、`api/library` | `library/records`、`ids`、`authors`、`terms`、`folders`、`sidebar_order`、`pdf_import`、`metadata_repair`、`exports`、`routes` |
| `opening_position`、`reading_positions`、`pdf_pages`、`pdf_coordinates`、`selection_text`、`api/reading` | `reading/opening_position`、`positions`、`pdf_pages`、`pdf_coordinates`、`selection_text`、`routes` |
| `reading_exports` | `notes/exports` |
| `translations`、`translation_jobs`、`translation_history`、`api/translation` | `translation/transports`、`jobs`、`history`、`routes` |
| `mcp_access`、`mcp_preferences`、`mcp_readers`、`mcp_reads`、`mcp_tasks`、`mcp_translations`、`mcp_writes` | `integrations/mcp/access`、`preferences`、`readers`、`reads`、`tasks`、`translations`、`writes` |
| `extension_access`、`api/extension` | `integrations/extension/access`、`routes` |
| `readpaper_annotations`、`readpaper_import`、`readpaper_report` | `integrations/readpaper/annotations`、`importer`、`report` |
| `settings_admin`、`api/settings` | `settings/admin`、`routes` |
| `schema_upgrades` | `storage/schema_upgrades` |

- `paper_import` 改名 `pdf_import`、`readpaper_import` 改名 `importer`，因为 `import` 是 Python 关键字。
- 每个新包有一行说明的 `__init__.py`。
- 导入改写：所有 `from backend import x` / `from backend.x import …` / `import backend.x as y` 改为新路径，并用 `as 原名` 保留模块内的局部名，所以函数体没有改动。
- 测试里的 `patch('backend.mcp_access…')` 等字符串、`test_app_assembly` 的导入清单，以及文档中的 `app/backend/<旧>.py` 链接，都随同改写。架构文档正文里的旧模块名（作为归属表）保持原样。
- 根目录仅剩 `app.py`、`context.py` 与 `reader_features.py`。按与用户的约定，`reader_features.py`（笔记、历史、标注、译文混合）需要先拆分，留待后续。
- 一次性脚本保存在会话草稿区，未入库。

## 未做（与第7节的差距）

- 模块级依赖字典未解除：`reader_features`、`notes/exports`、`translation/jobs`、`integrations/readpaper/report`。两实例隔离未验证。
- 混合路由文件未按端点拆分：`reading/routes.py` 即原 `api/reading.py` 整体。
- 迁移入口未统一：`paper_terms`、`sidebar_order` 的升级仍由原调用点调度。
- `reader_features.py` 尚未拆分。

## 验证

- 完整 QA `20261120-124704-627544-full`：PASS，Python 816 项（与迁移前 `20261120-123031-267493` 的 816 项相同）、JS、MCP 全部通过。
- 路由表对比：迁移前（干净检出 `c89e89b`）与迁移后的 FastAPI 路由（方法与路径）一致，共 100 条。唯一差异是两条 `/papers/{pid}` 页面路由，它们只在 `dist/` 存在时注册，而干净检出没有构建产物。
- 部署：`run.py stop/start` 重启 8421；`/`、`/api/library`、`/api/settings`、参考文献分析接口返回 200。
- 浏览器与独立 QA 未做。无数据操作，未改 schema、接口或数据。

## 回退

`git revert` 本提交即可恢复原平铺结构；无数据变化。
