# ENG-20261120-016：按 ADR-07 完整落地后端（HOF-20261120-005 r2）

- 日期与时区：2026-11-20，America/New_York。
- 维护人／角色：开发工程师（Claude 开发聊天）。各阶段的代码由本聊天派出的开发子代理实施，本人审阅差异、复核检查、提交和部署；均为开发自测，不是独立 QA。
- 来源：架构师交接 [HOF-20261120-005 / r2](2026-11-20-015-notes-domain-handoff.md#hof-20261120-005-r2)（ENG-20261120-015）；依据 [07 · ADR](../architecture/07-backend-architecture-style.md)。无 PD 变更，不改行为。
- 基线：HEAD `626ec45`，`app/backend/` 无未提交改动。路由（方法 + 路径）105 条、MCP 工具 36 个，导出到 `archive/eng/ENG-20261120-016/baseline-626ec45.json`。导出脚本为同目录下的 `surface.py`，在本机忽略目录，不入库。

<a id="receipt"></a>
## 接收（MSG-20261120-ENG-008，回复 MSG-20261120-ARC-003）

- 接受 r2 全部范围，按阶段 A→F 顺序实施；每个阶段单独提交，全量 QA 通过后部署，并在下方追加该阶段的结果。
- 文件名与函数签名的取舍，以及与交接建议不同之处，写在各阶段的结果里。

## 阶段结果

<a id="stage-a"></a>
### 阶段 A｜笔记领域收口（MSG-20261120-ENG-009）

- **新建**：
  - `notes/rules.py`：纯规则 `COLORS`、`KINDS`、`organized_note`、`geometry`、`note_content`、`tags`；只依赖 `math`、`unicodedata`，出错时抛 `NoteError(status, detail)`。
  - `notes/service.py`：用例 create/store/update/delete、history `record`/`snapshot`/`replay_history`、`history_note_source`、`completed_translation_chain`、`history_state`/`replay`/`reorder` 及附件。
    - 依赖通过 `ctx`（或调用方连接 `c`）显式传入。
    - `http_errors` 把 `NoteError` 还原为原来的 HTTP 状态与文案。
  - `notes/routes.py`：`router(ctx)`，含历史、撤销/重做、排序、5 个附件端点和 bilingual 导出。
  - `reading/selection_anchors.py`（`rects`、`segments`）、`reading/activity.py`（阅读时长、统计）。
  - `storage/schema.py`：`migrate`，在 `context.initialize()` 中的调用位置不变。
- **迁移**：
  - `save_translation` 与 `GET …/translations` 归 `translation`。
  - 文件夹更新、批量更新、引用格式归 `library`（`folders.update`、`records.bulk_update`、`exports.citation`）。
  - 阅读时长与统计归 `reading`。
  - 标注导出整体并入 `notes/exports.py`。
  - `notes/exports.C`、`install` 已删除。
- **调用方**：`reading/routes.py`、`library/exports.py`、`translation/routes.py`、`context.py`（SQLite 函数注册）、两个脚本和 8 个测试都已改用新模块。MCP `WriteTools` 改为持有 `ctx`（`app_context`）。`app.py` 不再调用 `features.install`、`reading_exports.install`。
- **删除**：`reader_features.py`，不留转发模块。
- **与建议不同之处**：
  - `rects`、`segments` 放在 `reading/selection_anchors.py`，不放在 notes 规则里。它们是选区坐标，翻译也要用，这样翻译不依赖 notes。
  - 纯规则不 import fastapi，所以改为抛 `NoteError`，在服务层转换。
  - `save_translation`、`save_result` 改为要求调用方传入连接；原来由模块级 `C` 自行打开。
- **验证**：
  - `reader_features` 全仓 0 处引用。
  - 写 `notes` 的 SQL 共 7 处，都在 `notes/service.py`。
  - 路由 105 条、MCP 工具 36 个，与基线逐字节一致（`archive/eng/ENG-20261120-016/stage-A.json`）。
  - `BEGIN IMMEDIATE` 的 6 个位置与原来一一对应。
  - 新增 `tests/test_notes_instances.py`：两个临时库实例，一个新建、修改、撤销笔记，另一个不受影响。
  - 全量 QA `20261120-140401-941862-full` PASS。第一次运行 `…140221…` 因 `segments` 名称被局部变量遮蔽而失败，修正后重跑通过。
- **发现但未修**（行为问题，不混入本批）：
  - `integrations/readpaper/annotations.py` 有 `INSERT OR IGNORE INTO notes`，交接的 grep 匹配不到；归阶段 D。
  - 批量加标签用笔记标签规则（去 `#`、不区分大小写、截到 30 个），单篇修改用另一套规则（区分大小写、超过 30 个拒绝），两者不一致。
  - 附件上传/删除与阅读时长写入未取 `ctx.lock`；删除不存在的附件仍返回 `{ok: true}`。
